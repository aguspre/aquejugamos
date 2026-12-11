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
