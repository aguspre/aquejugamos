import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

/**
 * Base local de la app (SQLite). Dos tablas:
 * - cache: últimas respuestas del backend, para mostrar datos sin conexión.
 * - outbox: cambios hechos en el celu que todavía no llegaron al backend.
 * Todo va separado por usuario (uid de Firebase).
 */
const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS cache (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  target TEXT,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS outbox_user_created ON outbox (user_id, created_at);
`;

let dbPromise: Promise<SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await openDatabaseAsync('aquejugamos.db');
      await db.execAsync(SCHEMA);
      return db;
    })().catch((error: unknown) => {
      // Si falla al abrir, el próximo intento vuelve a probar.
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

/** Borra todo lo guardado de un usuario (al cerrar sesión). */
export async function clearUserData(userId: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM cache WHERE user_id = ?', userId);
    await db.runAsync('DELETE FROM outbox WHERE user_id = ?', userId);
  });
}
