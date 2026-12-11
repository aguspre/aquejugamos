import { RsvpStatus, SessionStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { sendPushToUsers, type PushMessage } from './push.service.js';

/**
 * Avisos push de la app mobile. Cada función decide destinatarios y texto,
 * y nunca lanza: si algo falla, la operación principal sigue igual.
 */

const DATE_FORMAT = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Argentina/Buenos_Aires',
});

export function formatSessionDate(date: Date): string {
  return DATE_FORMAT.format(date);
}

/**
 * Tope total para armar y mandar un aviso. Se espera antes de responder
 * (en Vercel no se puede trabajar después), así que acota la latencia agregada.
 */
export const NOTIFY_BUDGET_MS = 3000;

async function safely(task: () => Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      console.warn('[push] El aviso superó el tiempo máximo; se sigue sin esperarlo');
      resolve();
    }, NOTIFY_BUDGET_MS);
  });
  const work = task().catch((error: unknown) => {
    console.warn('[push] No se pudo armar el aviso:', (error as Error).message);
  });
  try {
    await Promise.race([work, budget]);
  } finally {
    clearTimeout(timer);
  }
}

export function buildSessionCreatedMessage(input: {
  sessionId: string;
  title: string;
  groupName: string | null;
  scheduledAt: Date;
}): PushMessage {
  return {
    title: input.groupName ? `Nueva juntada en ${input.groupName}` : 'Nueva juntada',
    body: `${input.title} · ${formatSessionDate(input.scheduledAt)}`,
    data: { type: 'session', sessionId: input.sessionId },
  };
}

/** Juntada nueva: a los miembros del grupo (con cuenta), menos quien la creó. */
export async function notifySessionCreated(sessionId: string, actorId: string): Promise<void> {
  await safely(async () => {
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        title: true,
        scheduledAt: true,
        group: { select: { name: true } },
        participants: { select: { userId: true } },
      },
    });
    if (!session) return;
    const recipients = session.participants
      .map((p) => p.userId)
      .filter((id) => id !== actorId);
    await sendPushToUsers(
      recipients,
      buildSessionCreatedMessage({
        sessionId: session.id,
        title: session.title,
        groupName: session.group?.name ?? null,
        scheduledAt: session.scheduledAt,
      }),
    );
  });
}

export function buildSessionStatusMessage(input: {
  sessionId: string;
  title: string;
  status: SessionStatus;
  acceptedGames: string[];
}): PushMessage | null {
  const data = { type: 'session', sessionId: input.sessionId } as const;
  if (input.status === SessionStatus.cancelled) {
    return { title: 'Juntada cancelada', body: input.title, data };
  }
  if (input.status === SessionStatus.locked) {
    const games = input.acceptedGames;
    return {
      title: games.length > 0 ? `Se juega ${games.join(', ')}` : 'Juntada confirmada',
      body: games.length > 0 ? input.title : `${input.title}: se cerró la votación`,
      data,
    };
  }
  return null;
}

/**
 * Cambio de estado: solo se avisa al cerrar (juego elegido) o cancelar, a
 * quienes confirmaron o dijeron "tal vez", menos quien hizo el cambio.
 */
export async function notifySessionStatusChanged(
  sessionId: string,
  actorId: string,
  status: SessionStatus,
): Promise<void> {
  if (status !== SessionStatus.locked && status !== SessionStatus.cancelled) return;
  await safely(async () => {
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        title: true,
        participants: {
          where: { rsvp: { in: [RsvpStatus.going, RsvpStatus.maybe] } },
          select: { userId: true },
        },
        proposals: {
          where: { status: 'accepted' },
          select: { game: { select: { name: true } } },
        },
      },
    });
    if (!session) return;
    const message = buildSessionStatusMessage({
      sessionId: session.id,
      title: session.title,
      status,
      acceptedGames: session.proposals.map((p) => p.game.name),
    });
    if (!message) return;
    const recipients = session.participants
      .map((p) => p.userId)
      .filter((id) => id !== actorId);
    await sendPushToUsers(recipients, message);
  });
}

/**
 * Partida registrada: a los jugadores con cuenta, menos quien la registró.
 * Solo si la partida es de un grupo: ahí el backend ya validó que todos los
 * jugadores son miembros. Una partida sin grupo acepta cualquier usuario y
 * no debe servir para mandar avisos a desconocidos.
 */
export async function notifyPlayLogCreated(playLogId: string, actorId: string): Promise<void> {
  await safely(async () => {
    const playLog = await prisma.playLog.findUnique({
      where: { id: playLogId },
      select: {
        id: true,
        groupId: true,
        game: { select: { name: true } },
        creator: { select: { displayName: true } },
        players: {
          where: { user: { isManaged: false } },
          select: { userId: true },
        },
      },
    });
    if (!playLog?.groupId) return;
    const recipients = playLog.players
      .map((p) => p.userId)
      .filter((id) => id !== actorId);
    await sendPushToUsers(recipients, {
      title: `Partida de ${playLog.game.name}`,
      body: `${playLog.creator.displayName} registró una partida en la que jugaste`,
      data: { type: 'play_log', playLogId: playLog.id },
    });
  });
}
