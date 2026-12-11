import { useCallback, useMemo, useSyncExternalStore } from 'react';

/**
 * Carrito del link público de venta. Vive en el navegador del visitante (no
 * tiene cuenta): un carrito por catálogo, persistido en localStorage para que
 * sobreviva a recargas. Solo se guardan IDs de juego; precio y título salen
 * siempre del catálogo recién cargado, así nunca se muestran datos viejos.
 */

const STORAGE_PREFIX = 'aquejugamos_sale_cart:v1:';
/** Cada copia es única (una por juego), y el mensaje de wa.me no puede ser infinito. */
export const SALE_CART_MAX_ITEMS = 50;

type CartIds = readonly string[];
const EMPTY: CartIds = Object.freeze([]);

/** Última lectura por clave: getSnapshot tiene que devolver la misma referencia si nada cambió. */
const snapshots = new Map<string, { raw: string | null; ids: CartIds }>();
/** Respaldo si localStorage no está disponible (modo privado estricto, cuota llena…). */
const memoryFallback = new Map<string, CartIds>();
const listeners = new Set<() => void>();

function parseCart(raw: string | null): CartIds {
  if (!raw) return EMPTY;
  try {
    const data: unknown = JSON.parse(raw);
    const ids = (data as { gameIds?: unknown } | null)?.gameIds;
    if (!Array.isArray(ids)) return EMPTY;
    const valid = ids.filter(
      (id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 64,
    );
    return Object.freeze([...new Set(valid)].slice(0, SALE_CART_MAX_ITEMS));
  } catch {
    return EMPTY;
  }
}

function readCart(key: string): CartIds {
  // Si la última escritura falló (cuota llena, etc.) lo vigente está en memoria.
  const fallback = memoryFallback.get(key);
  if (fallback) return fallback;
  let raw: string | null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return EMPTY;
  }
  const cached = snapshots.get(key);
  if (cached && cached.raw === raw) return cached.ids;
  const ids = parseCart(raw);
  snapshots.set(key, { raw, ids });
  return ids;
}

function writeCart(key: string, ids: CartIds) {
  const next = Object.freeze([...ids]);
  try {
    if (next.length === 0) {
      localStorage.removeItem(key);
      snapshots.set(key, { raw: null, ids: EMPTY });
    } else {
      const raw = JSON.stringify({ gameIds: next });
      localStorage.setItem(key, raw);
      snapshots.set(key, { raw, ids: next });
    }
    memoryFallback.delete(key);
  } catch {
    memoryFallback.set(key, next.length ? next : EMPTY);
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  // Otra pestaña con el mismo catálogo abierto modificó el carrito.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(STORAGE_PREFIX)) notify();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('storage', onStorage);
  };
}

const getServerSnapshot = () => EMPTY;

export function useSaleCart(token: string) {
  const key = `${STORAGE_PREFIX}${token}`;
  const ids = useSyncExternalStore(subscribe, () => readCart(key), getServerSnapshot);

  /** Devuelve la cantidad de juegos resultante, o null si el carrito está lleno. */
  const add = useCallback(
    (gameId: string): number | null => {
      const current = readCart(key);
      if (current.includes(gameId)) return current.length;
      if (current.length >= SALE_CART_MAX_ITEMS) return null;
      writeCart(key, [...current, gameId]);
      return readCart(key).length;
    },
    [key],
  );

  /** Devuelve la cantidad de juegos resultante. */
  const remove = useCallback(
    (gameId: string): number => {
      const current = readCart(key);
      if (current.includes(gameId)) writeCart(key, current.filter((id) => id !== gameId));
      return readCart(key).length;
    },
    [key],
  );

  const clear = useCallback(() => writeCart(key, EMPTY), [key]);

  /** Quita los juegos que ya no están en venta. Devuelve cuántos se quitaron. */
  const prune = useCallback(
    (availableIds: ReadonlySet<string>) => {
      const current = readCart(key);
      const kept = current.filter((id) => availableIds.has(id));
      if (kept.length !== current.length) writeCart(key, kept);
      return current.length - kept.length;
    },
    [key],
  );

  const idSet = useMemo(() => new Set(ids), [ids]);
  const has = useCallback((gameId: string) => idSet.has(gameId), [idSet]);

  return { ids, has, add, remove, clear, prune, isFull: ids.length >= SALE_CART_MAX_ITEMS };
}
