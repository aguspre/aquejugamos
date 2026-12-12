import { ApiError, type CreatePlayLogInput, type LibraryStatus } from '@aquejugamos/shared/http';
import { randomUUID } from 'expo-crypto';
import { useSyncExternalStore } from 'react';
import { api } from '../api';
import { firebaseAuth } from '../firebase';
import { getDb } from './db';
import { isNetworkError, isOnline } from './network';

/** Lo que se muestra de una partida que todavía no se mandó. */
export interface PendingPlayPreview {
  gameName: string;
  thumbnailUrl: string | null;
  groupName: string | null;
  players: { displayName: string; score: number | null; isWinner: boolean }[];
}

export type OutboxOp =
  /**
   * `patch` lleva todos los campos que cambian (estado, nota, venta…). Los cambios
   * guardados por versiones anteriores solo traen `status`.
   */
  | { kind: 'library.update'; gameId: string; status?: LibraryStatus; patch?: Record<string, unknown> }
  | { kind: 'library.remove'; gameId: string }
  | { kind: 'playLog.create'; input: CreatePlayLogInput & { id: string; playedAt: string }; preview: PendingPlayPreview }
  | { kind: 'playLog.update'; playLogId: string; input: CreatePlayLogInput; preview: PendingPlayPreview }
  | { kind: 'playLog.remove'; playLogId: string; preview: { gameName: string } }
  /** Asistencia a una juntada. Gana la última. */
  | { kind: 'session.rsvp'; sessionId: string; rsvp: 'going' | 'maybe' | 'not_going'; preview: { sessionTitle: string } }
  /** Voto (o sacar el voto) a una propuesta. Se mandan todos, en orden. */
  | {
      kind: 'session.vote';
      sessionId: string;
      proposalId: string;
      remove: boolean;
      rank: number;
      preview: { sessionTitle: string; gameName: string };
    }
  | { kind: 'wishlist.update'; itemId: string; payload: Record<string, unknown>; preview: { gameName: string } }
  | { kind: 'wishlist.remove'; itemId: string; preview: { gameName: string } };

export interface OutboxItem {
  id: string;
  op: OutboxOp;
  createdAt: number;
  attempts: number;
  status: 'pending' | 'failed';
  lastError: string | null;
}

interface OutboxRow {
  id: string;
  payload: string;
  created_at: number;
  attempts: number;
  status: 'pending' | 'failed';
  last_error: string | null;
}

/** Tras tantos errores del servidor (5xx) seguidos, el cambio pasa a "fallido". */
const MAX_SERVER_ERRORS = 5;

let items: OutboxItem[] = [];
// Usuario cuya cola está cargada en `items` (null: todavía no se leyó de SQLite).
let loadedFor: string | null = null;
let syncing = false;
let snapshot = { items, syncing };
const listeners = new Set<() => void>();
const syncedListeners = new Set<(ops: OutboxOp[]) => void>();

function emit() {
  snapshot = { items, syncing };
  listeners.forEach((l) => l());
}

function currentUserId(): string | null {
  return firebaseAuth.currentUser?.uid ?? null;
}

/**
 * Cambios que se pisan entre sí (gana el último): los de un mismo juego de la
 * ludoteca, la asistencia a una juntada y un mismo ítem de la wishlist.
 * Los votos y las partidas no se pisan: se mandan todos, en orden.
 */
function targetOf(op: OutboxOp): string | null {
  switch (op.kind) {
    case 'library.update':
    case 'library.remove':
      return `library:${op.gameId}`;
    case 'session.rsvp':
      return `rsvp:${op.sessionId}`;
    case 'wishlist.update':
    case 'wishlist.remove':
      return `wishlist:${op.itemId}`;
    default:
      return null;
  }
}

/** Un 404 al borrar significa que ya no estaba: el resultado es el mismo. */
async function ignoreNotFound(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return;
    throw error;
  }
}

function toItem(row: OutboxRow): OutboxItem {
  return {
    id: row.id,
    op: JSON.parse(row.payload) as OutboxOp,
    createdAt: row.created_at,
    attempts: row.attempts,
    status: row.status,
    lastError: row.last_error,
  };
}

/** Relee la cola del usuario actual desde SQLite. */
export async function refreshOutbox(): Promise<void> {
  const userId = currentUserId();
  if (!userId) {
    items = [];
    loadedFor = null;
    emit();
    return;
  }
  try {
    const db = await getDb();
    const rows = await db.getAllAsync<OutboxRow>(
      'SELECT id, payload, created_at, attempts, status, last_error FROM outbox WHERE user_id = ? ORDER BY created_at, rowid',
      userId,
    );
    if (currentUserId() !== userId) return;
    items = rows.map(toItem);
    loadedFor = userId;
    emit();
  } catch {
    // Si no se puede leer la base, la cola queda como estaba en memoria.
  }
}

/** Lee la cola de SQLite si todavía no se cargó para el usuario actual (p. ej. recién abierta la app). */
export async function ensureOutboxLoaded(): Promise<void> {
  const userId = currentUserId();
  if (userId && loadedFor !== userId) await refreshOutbox();
}

/** Después de mandar un cambio directo, los viejos del mismo juego ya no valen. */
async function dropSuperseded(op: OutboxOp): Promise<void> {
  const userId = currentUserId();
  const target = targetOf(op);
  if (!userId || !target) return;
  if (!items.some((i) => targetOf(i.op) === target)) return;
  const db = await getDb();
  await db.runAsync('DELETE FROM outbox WHERE user_id = ? AND target = ?', userId, target);
  await refreshOutbox();
}

async function enqueue(op: OutboxOp): Promise<void> {
  await ensureOutboxLoaded();
  const userId = currentUserId();
  if (!userId) throw new Error('No hay sesión iniciada.');
  const db = await getDb();
  // Dos ediciones seguidas del mismo ítem de la wishlist se juntan: si no, la segunda
  // (que solo trae lo que cambió esa vez) borraría lo de la primera.
  if (op.kind === 'wishlist.update') {
    const { itemId } = op;
    const previous = items.find(
      (i) => i.status === 'pending' && i.op.kind === 'wishlist.update' && i.op.itemId === itemId,
    );
    if (previous && previous.op.kind === 'wishlist.update') {
      op = { ...op, payload: { ...previous.op.payload, ...op.payload } };
    }
  }
  const target = targetOf(op);
  await db.withTransactionAsync(async () => {
    if (target) {
      await db.runAsync(
        'DELETE FROM outbox WHERE user_id = ? AND target = ?',
        userId,
        target,
      );
    }
    await db.runAsync(
      'INSERT INTO outbox (id, user_id, kind, target, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      randomUUID(),
      userId,
      op.kind,
      target,
      JSON.stringify(op),
      Date.now(),
    );
  });
  await refreshOutbox();
}

async function execute(op: OutboxOp): Promise<void> {
  switch (op.kind) {
    case 'library.update':
      await api.request(`/api/library/${encodeURIComponent(op.gameId)}`, {
        method: 'PATCH',
        body: op.patch ?? { status: op.status },
      });
      return;
    case 'library.remove':
      try {
        await api.library.removeItem(op.gameId);
      } catch (error) {
        // Ya no estaba: el resultado es el mismo.
        if (error instanceof ApiError && error.status === 404) return;
        throw error;
      }
      return;
    case 'playLog.create':
      await api.playLogs.create(op.input);
      return;
    case 'playLog.update':
      await api.request(`/api/play-logs/${encodeURIComponent(op.playLogId)}`, { method: 'PATCH', body: op.input });
      return;
    case 'playLog.remove':
      await ignoreNotFound(() =>
        api.request(`/api/play-logs/${encodeURIComponent(op.playLogId)}`, { method: 'DELETE' }),
      );
      return;
    case 'session.rsvp':
      await api.request(`/api/sessions/${encodeURIComponent(op.sessionId)}/rsvp`, {
        method: 'PATCH',
        body: { rsvp: op.rsvp },
      });
      return;
    case 'session.vote': {
      const path = `/api/sessions/${encodeURIComponent(op.sessionId)}/proposals/${encodeURIComponent(op.proposalId)}/vote`;
      if (op.remove) await ignoreNotFound(() => api.request(path, { method: 'DELETE' }));
      else await api.request(path, { method: 'POST', body: { rank: op.rank } });
      return;
    }
    case 'wishlist.update':
      await api.request(`/api/wishlist/${encodeURIComponent(op.itemId)}`, { method: 'PATCH', body: op.payload });
      return;
    case 'wishlist.remove':
      await ignoreNotFound(() =>
        api.request(`/api/wishlist/${encodeURIComponent(op.itemId)}`, { method: 'DELETE' }),
      );
      return;
  }
}

function describeFailure(op: OutboxOp, error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return 'Tu sesión venció: volvé a iniciar sesión para mandarlo.';
  }
  if (op.kind === 'library.update' && error instanceof ApiError && error.status === 404) {
    return 'El juego ya no estaba en tu ludoteca (lo sacaron desde otro dispositivo).';
  }
  if ((op.kind === 'session.rsvp' || op.kind === 'session.vote') && error instanceof ApiError && error.status === 404) {
    return 'La juntada ya no existe o la propuesta se quitó.';
  }
  if (op.kind === 'playLog.update' && error instanceof ApiError && error.status === 404) {
    return 'La partida ya no existe (la borraron desde otro dispositivo).';
  }
  if (op.kind === 'wishlist.update' && error instanceof ApiError && error.status === 404) {
    return 'El juego ya no estaba en tu wishlist.';
  }
  return error instanceof Error ? error.message : 'No se pudo enviar.';
}

/** Errores que se reintentan más tarde sin marcar el cambio como fallido. */
function isTransient(error: unknown): boolean {
  if (isNetworkError(error)) return true;
  return error instanceof ApiError && (error.status === 401 || error.status === 429 || error.status >= 500);
}

let flushing: Promise<void> | null = null;

/** Manda en orden los cambios pendientes. Se corta al primer error de red. */
export function flushOutbox(): Promise<void> {
  if (flushing) return flushing;
  const userId = currentUserId();
  if (!userId) return Promise.resolve();
  flushing = (async () => {
    const sent: OutboxOp[] = [];
    syncing = true;
    emit();
    try {
      const db = await getDb();
      while (currentUserId() === userId) {
        const row = await db.getFirstAsync<OutboxRow>(
          "SELECT id, payload, created_at, attempts, status, last_error FROM outbox WHERE user_id = ? AND status = 'pending' ORDER BY created_at, rowid LIMIT 1",
          userId,
        );
        if (!row) break;
        const item = toItem(row);
        // Si cambió la sesión mientras tanto, no se manda con el token de otra cuenta.
        if (currentUserId() !== userId) break;
        try {
          await execute(item.op);
          await db.runAsync('DELETE FROM outbox WHERE id = ?', item.id);
          sent.push(item.op);
        } catch (error) {
          const message = describeFailure(item.op, error);
          // Los 5xx y los 401 (sesión vencida) se reintentan, pero con tope: si no, un
          // cambio trabado haría que todo lo nuevo se encole detrás de él para siempre.
          const serverError = error instanceof ApiError && (error.status >= 500 || error.status === 401);
          if (isTransient(error) && !(serverError && item.attempts + 1 >= MAX_SERVER_ERRORS)) {
            await db.runAsync(
              'UPDATE outbox SET attempts = attempts + 1, last_error = ? WHERE id = ?',
              message,
              item.id,
            );
            break;
          }
          await db.runAsync(
            "UPDATE outbox SET status = 'failed', attempts = attempts + 1, last_error = ? WHERE id = ?",
            message,
            item.id,
          );
        }
      }
    } catch {
      // Base local no disponible: se reintenta en la próxima ocasión.
    } finally {
      syncing = false;
      await refreshOutbox();
      if (sent.length > 0) syncedListeners.forEach((l) => l(sent));
    }
  })().finally(() => {
    flushing = null;
    // Si entró otra cuenta durante el envío, se manda su cola.
    if (currentUserId() && currentUserId() !== userId) void flushOutbox();
  });
  return flushing;
}

/**
 * Manda el cambio ya si hay conexión y no hay otros pendientes (para respetar el orden).
 * Si no hay red, lo guarda en la cola. Los errores que no son de red se lanzan.
 */
export async function runOrQueue(op: OutboxOp): Promise<'sent' | 'queued'> {
  // Recién abierta la app la cola puede no estar en memoria: sin esto, un cambio
  // nuevo saldría antes que uno viejo guardado y el viejo lo pisaría después.
  await ensureOutboxLoaded();
  const hasPending = items.some((i) => i.status === 'pending');
  if (!hasPending && isOnline()) {
    try {
      await execute(op);
      await dropSuperseded(op).catch(() => undefined);
      return 'sent';
    } catch (error) {
      if (!isNetworkError(error)) throw error;
    }
  }
  await enqueue(op);
  void flushOutbox();
  return 'queued';
}

/**
 * Guarda el cambio en la cola sin intentar mandarlo (ya se sabe que no hay red o que
 * el pedido falló por la red) y la manda en cuanto se pueda.
 */
export async function queueOffline(op: OutboxOp): Promise<void> {
  await ensureOutboxLoaded();
  await enqueue(op);
  void flushOutbox();
}

/** ¿Hay que encolar en lugar de mandar? Sin red, o con cambios anteriores sin mandar (por el orden). */
export async function shouldQueue(): Promise<boolean> {
  await ensureOutboxLoaded();
  return !isOnline() || items.some((i) => i.status === 'pending');
}

/** Vuelve a poner en la cola un cambio fallido. */
export async function retryOutboxItem(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync("UPDATE outbox SET status = 'pending', attempts = 0 WHERE id = ?", id);
  await refreshOutbox();
  void flushOutbox();
}

export async function discardOutboxItem(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM outbox WHERE id = ?', id);
  await refreshOutbox();
}

/** Avisa cuando se mandaron cambios, para recargar lo que corresponda. */
export function onOutboxSynced(listener: (ops: OutboxOp[]) => void): () => void {
  syncedListeners.add(listener);
  return () => syncedListeners.delete(listener);
}

export function getOutboxItems(): OutboxItem[] {
  return items;
}

/** Al cerrar sesión. */
export function resetOutboxMemory() {
  items = [];
  loadedFor = null;
  emit();
}

/** Avisa cada vez que cambia la cola en memoria (alta, envío, descarte, fallo). */
export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOutbox() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}
