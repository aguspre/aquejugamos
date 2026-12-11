/** Datos que viajan en cada aviso push (ver server/src/modules/push). */
export type PushData =
  | { type: 'session'; sessionId: string }
  | { type: 'play_log'; playLogId: string };

export function parsePushData(raw: unknown): PushData | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (data.type === 'session' && typeof data.sessionId === 'string') {
    return { type: 'session', sessionId: data.sessionId };
  }
  if (data.type === 'play_log' && typeof data.playLogId === 'string') {
    return { type: 'play_log', playLogId: data.playLogId };
  }
  return null;
}
