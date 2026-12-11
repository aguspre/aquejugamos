/** Datos que viajan en cada aviso push (ver server/src/modules/push). */
export type PushData =
  | { type: 'session'; sessionId: string }
  | { type: 'play_log'; playLogId: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parsePushData(raw: unknown): PushData | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (data.type === 'session' && typeof data.sessionId === 'string' && UUID_RE.test(data.sessionId)) {
    return { type: 'session', sessionId: data.sessionId };
  }
  if (data.type === 'play_log' && typeof data.playLogId === 'string' && UUID_RE.test(data.playLogId)) {
    return { type: 'play_log', playLogId: data.playLogId };
  }
  return null;
}
