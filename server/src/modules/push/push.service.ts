import { getEnv } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import type { RegisterPushDeviceInput } from './push.schemas.js';

/** Máximo de dispositivos por usuario; al pasarse se descartan los menos usados. */
export const MAX_DEVICES_PER_USER = 10;

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** La API de Expo acepta hasta 100 mensajes por pedido. */
const EXPO_BATCH_SIZE = 100;
/**
 * Tiempo máximo para enviar. Los avisos se mandan antes de responder (en Vercel
 * no se puede trabajar después de la respuesta), así que tienen que ser rápidos.
 */
const SEND_TIMEOUT_MS = 3000;

export type PushData =
  | { type: 'session'; sessionId: string }
  | { type: 'play_log'; playLogId: string };

export interface PushMessage {
  title: string;
  body: string;
  data: PushData;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

export async function registerPushDevice(
  userId: string,
  input: RegisterPushDeviceInput,
): Promise<void> {
  const now = new Date();
  // Un token identifica un dispositivo: si otro usuario inicia sesión en el
  // mismo celular, el token pasa a ser suyo.
  await prisma.pushDevice.upsert({
    where: { token: input.token },
    create: { userId, token: input.token, platform: input.platform, lastSeenAt: now },
    update: { userId, platform: input.platform, lastSeenAt: now },
  });

  const devices = await prisma.pushDevice.findMany({
    where: { userId },
    orderBy: { lastSeenAt: 'desc' },
    select: { id: true },
  });
  const stale = devices.slice(MAX_DEVICES_PER_USER).map((d) => d.id);
  if (stale.length > 0) {
    await prisma.pushDevice.deleteMany({ where: { id: { in: stale } } });
  }
}

export async function unregisterPushDevice(userId: string, token: string): Promise<void> {
  // Solo el dueño actual del token puede darlo de baja.
  await prisma.pushDevice.deleteMany({ where: { token, userId } });
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Envía un aviso a todos los dispositivos de los usuarios indicados.
 * Nunca lanza: un fallo de push no debe romper la operación que lo disparó.
 */
export async function sendPushToUsers(
  userIds: string[],
  message: PushMessage,
): Promise<{ sent: number; failed: number }> {
  const uniqueIds = [...new Set(userIds)];
  if (uniqueIds.length === 0) return { sent: 0, failed: 0 };

  try {
    const devices = await prisma.pushDevice.findMany({
      where: { userId: { in: uniqueIds } },
      select: { token: true },
    });
    if (devices.length === 0) return { sent: 0, failed: 0 };

    const accessToken = getEnv().EXPO_ACCESS_TOKEN.trim();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    };

    let sent = 0;
    let failed = 0;
    const invalidTokens: string[] = [];
    const signal = AbortSignal.timeout(SEND_TIMEOUT_MS);

    await Promise.all(
      chunk(devices, EXPO_BATCH_SIZE).map(async (batch) => {
        const payload = batch.map((d) => ({
          to: d.token,
          title: message.title,
          body: message.body,
          data: message.data,
          sound: 'default',
          channelId: 'default',
          priority: 'high',
        }));
        try {
          const res = await fetch(EXPO_PUSH_URL, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
            signal,
          });
          if (!res.ok) {
            failed += batch.length;
            console.warn(`[push] Expo respondió ${res.status}`);
            return;
          }
          const json = (await res.json()) as { data?: ExpoTicket[] };
          const tickets = Array.isArray(json.data) ? json.data : [];
          batch.forEach((device, i) => {
            const ticket = tickets[i];
            if (ticket?.status === 'ok') {
              sent += 1;
              return;
            }
            failed += 1;
            if (ticket?.details?.error === 'DeviceNotRegistered') {
              invalidTokens.push(device.token);
            }
          });
        } catch (error) {
          failed += batch.length;
          console.warn('[push] No se pudo enviar a Expo:', (error as Error).message);
        }
      }),
    );

    if (invalidTokens.length > 0) {
      try {
        await prisma.pushDevice.deleteMany({ where: { token: { in: invalidTokens } } });
      } catch (error) {
        console.warn('[push] No se pudieron borrar tokens inválidos:', (error as Error).message);
      }
    }

    return { sent, failed };
  } catch (error) {
    console.warn('[push] Error al preparar el envío:', (error as Error).message);
    return { sent: 0, failed: 0 };
  }
}
