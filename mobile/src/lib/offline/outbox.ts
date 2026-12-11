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
  | { kind: 'library.update'; gameId: string; status: LibraryStatus }
  | { kind: 'library.remove'; gameId: string }
  | { kind: 'playLog.create'; input: CreatePlayLogInput & { id: string; playedAt: string }; preview: PendingPlayPreview };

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

/** Los cambios de un mismo juego de la ludoteca se pisan: gana el último. */
function targetOf(op: OutboxOp): string | null {
  return op.kind === 'playLog.create' ? null : `library:${op.gameId}`;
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
    emit();
  } catch {
    // Si no se puede leer la base, la cola queda como estaba en memoria.
  }
}

async function enqueue(op: OutboxOp): Promise<void> {
  const userId = currentUserId();
  if (!userId) throw new Error('No hay sesión iniciada.');
  const db = await getDb();
  const target = targetOf(op);
  await db.withTransactionAsync(async () => {
    if (target) {
      await db.runAsync(
        "DELETE FROM outbox WHERE user_id = ? AND target = ? AND status = 'pending'",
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
      await api.library.updateItem(op.gameId, { status: op.status });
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
  }
}

function describeFailure(op: OutboxOp, error: unknown): string {
  if (op.kind === 'library.update' && error instanceof ApiError && error.status === 404) {
    return 'El juego ya no estaba en tu ludoteca (lo sacaron desde otro dispositivo).';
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
        try {
          await execute(item.op);
          await db.runAsync('DELETE FROM outbox WHERE id = ?', item.id);
          sent.push(item.op);
        } catch (error) {
          const message = describeFailure(item.op, error);
          const serverError = error instanceof ApiError && error.status >= 500;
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
  });
  return flushing;
}

/**
 * Manda el cambio ya si hay conexión y no hay otros pendientes (para respetar el orden).
 * Si no hay red, lo guarda en la cola. Los errores que no son de red se lanzan.
 */
export async function runOrQueue(op: OutboxOp): Promise<'sent' | 'queued'> {
  const hasPending = items.some((i) => i.status === 'pending');
  if (!hasPending && isOnline()) {
    try {
      await execute(op);
      return 'sent';
    } catch (error) {
      if (!isNetworkError(error)) throw error;
    }
  }
  await enqueue(op);
  void flushOutbox();
  return 'queued';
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
  emit();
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
