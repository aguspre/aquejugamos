import { ApiError } from '@aquejugamos/shared/http';
import { firebaseAuth } from '../firebase';
import { getDb } from './db';
import { isNetworkError } from './network';

function currentUserId(): string | null {
  return firebaseAuth.currentUser?.uid ?? null;
}

/** Lee una respuesta guardada del usuario actual; null si no hay o no se puede leer. */
export async function readCache<T>(key: string): Promise<T | null> {
  const userId = currentUserId();
  if (!userId) return null;
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM cache WHERE user_id = ? AND key = ?',
      userId,
      key,
    );
    return row ? (JSON.parse(row.value) as T) : null;
  } catch {
    return null;
  }
}

/** Guarda una respuesta para el usuario actual. Si falla, la app sigue igual. */
export async function writeCache(key: string, value: unknown, userId = currentUserId()): Promise<void> {
  if (!userId) return;
  try {
    const db = await getDb();
    // Si se cerró la sesión mientras tanto, no se vuelve a guardar nada de esa cuenta.
    if (currentUserId() !== userId) return;
    await db.runAsync(
      'INSERT OR REPLACE INTO cache (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)',
      userId,
      key,
      JSON.stringify(value),
      Date.now(),
    );
  } catch {
    // Sin caché solo se pierde el modo sin conexión.
  }
}

/** Borra una copia guardada (p. ej. una juntada que ya no existe). */
export async function deleteCache(key: string): Promise<void> {
  const userId = currentUserId();
  if (!userId) return;
  try {
    const db = await getDb();
    await db.runAsync('DELETE FROM cache WHERE user_id = ? AND key = ?', userId, key);
  } catch {
    // Si no se puede borrar, se pisa con la próxima respuesta.
  }
}

/**
 * Pide al backend y guarda la respuesta. Si no hay conexión, devuelve lo último
 * guardado; si tampoco hay nada guardado, lanza el error de red.
 */
export async function fetchWithCache<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const userId = currentUserId();
  try {
    const result = await fetcher();
    void writeCache(key, result, userId);
    return result;
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    const cached = await readCache<T>(key);
    if (cached === null) throw error;
    return cached;
  }
}

/**
 * Primero lo guardado y después lo del servidor: `apply` se llama con la copia del
 * celu (si hay) apenas se lee, y otra vez con la respuesta nueva cuando llega.
 * Si ya se mostró la copia, un error de red o del servidor al actualizar no se lanza:
 * queda lo guardado. Un "no existe", "no tenés acceso" o "sesión vencida" (404, 403, 401…) sí se lanza.
 * Sin copia, se comporta como un pedido normal (lanza el error).
 */
export async function cachedThenFresh<T>(
  key: string,
  fetcher: () => Promise<T>,
  apply: (data: T, fromCache: boolean) => void,
): Promise<void> {
  const userId = currentUserId();
  const cached = await readCache<T>(key);
  if (cached !== null && currentUserId() === userId) apply(cached, true);
  try {
    const fresh = await fetcher();
    if (currentUserId() !== userId) return;
    void writeCache(key, fresh, userId);
    apply(fresh, false);
  } catch (error) {
    if (cached !== null && !isDefinitiveError(error)) return;
    throw error;
  }
}

function isDefinitiveError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408 &&
    error.status !== 429
  );
}
