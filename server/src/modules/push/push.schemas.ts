import { z } from 'zod';

/** Tokens del servicio de push de Expo: ExponentPushToken[...] o ExpoPushToken[...]. */
export const expoPushTokenSchema = z
  .string()
  .trim()
  .max(200)
  .regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/, 'Token de push inválido');

export const registerPushDeviceSchema = z.object({
  token: expoPushTokenSchema,
  platform: z.enum(['android', 'ios']),
});

export const unregisterPushDeviceSchema = z.object({
  token: expoPushTokenSchema,
});

export type RegisterPushDeviceInput = z.infer<typeof registerPushDeviceSchema>;
