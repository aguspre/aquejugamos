import type { ApiLibraryItem } from '@aquejugamos/shared/api-types';
import type { LibraryStatus } from '@aquejugamos/shared/http';
import { useCallback, useSyncExternalStore } from 'react';
import { api } from './api';
import { readCache, writeCache } from './offline/cache';
import { isNetworkError } from './offline/network';
import { getOutboxItems } from './offline/outbox';

const CACHE_KEY = 'library';
const NO_CONNECTION = 'No hay conexión y todavía no hay una copia de tu ludoteca en el celu.';

export const LIBRARY_STATUSES: LibraryStatus[] = ['owned', 'want_to_play', 'previously_owned'];

export const STATUS_LABEL: Record<string, string> = {
  owned: 'Lo tengo',
  want_to_play: 'Quiero jugar',
  previously_owned: 'Lo tuve',
  wishlist: 'Wishlist',
};

/** Nombre a mostrar: el nombre en español de la copia si lo cargaron. */
export function displayName(item: ApiLibraryItem): string {
  return item.nameEs?.trim() || item.game.name;
}

export function playersLabel(min: number | null, max: number | null): string | null {
  if (!min && !max) return null;
  if (min && max && min !== max) return `${min}–${max} jugadores`;
  const n = min ?? max;
  return `${n} ${n === 1 ? 'jugador' : 'jugadores'}`;
}

/**
 * Ludoteca en memoria, compartida entre la lista y la ficha de cada juego,
 * para no pedirla de nuevo al entrar en una ficha. Se guarda en el celu para
 * verla sin conexión, con los cambios pendientes de enviar ya aplicados.
 */
interface LibraryState {
  items: ApiLibraryItem[] | null;
  loading: boolean;
  error: string | null;
  /** Se muestra lo guardado porque no hay conexión. */
  offline: boolean;
}

let state: LibraryState = { items: null, loading: false, error: null, offline: false };
const listeners = new Set<() => void>();
let inFlight: Promise<void> | null = null;
// Cambia al cerrar sesión: las respuestas de pedidos anteriores se descartan.
let generation = 0;

function setState(patch: Partial<LibraryState>) {
  state = { ...state, ...patch };
  if ('items' in patch && patch.items) void writeCache(CACHE_KEY, patch.items);
  listeners.forEach((l) => l());
}

/** Aplica sobre la lista del backend los cambios de la ludoteca que todavía no se mandaron. */
function withPendingChanges(items: ApiLibraryItem[]): ApiLibraryItem[] {
  let result = items;
  for (const { op, status } of getOutboxItems()) {
    if (status !== 'pending') continue;
    if (op.kind === 'library.update') {
      result = result.map((i) => (i.gameId === op.gameId ? { ...i, status: op.status } : i));
    } else if (op.kind === 'library.remove') {
      result = result.filter((i) => i.gameId !== op.gameId);
    }
  }
  return result;
}

export function loadLibrary(): Promise<void> {
  if (inFlight) return inFlight;
  const gen = generation;
  setState({ loading: true });
  if (!state.items) {
    void readCache<ApiLibraryItem[]>(CACHE_KEY).then((cached) => {
      // Lo guardado solo se usa mientras no llegue la respuesta del backend.
      if (!cached || gen !== generation || state.items) return;
      // Si el backend ya falló por falta de red, lo guardado reemplaza al error.
      const offline = state.error === NO_CONNECTION;
      setState({ items: withPendingChanges(cached), ...(offline ? { error: null, offline: true } : {}) });
    });
  }
  const request: Promise<void> = api.library
    .list()
    .then((res) => {
      if (gen === generation) setState({ items: withPendingChanges(res.items), error: null, offline: false });
    })
    .catch((e: unknown) => {
      if (gen !== generation) return;
      if (isNetworkError(e)) {
        setState(state.items ? { offline: true, error: null } : { error: NO_CONNECTION });
      } else setState({ error: e instanceof Error ? e.message : 'No se pudo cargar.' });
    })
    .finally(() => {
      if (gen === generation) setState({ loading: false });
      if (inFlight === request) inFlight = null;
    });
  inFlight = request;
  return request;
}

/** Aplica un cambio local (ya enviado o en la cola de pendientes). */
export function patchLibraryItem(gameId: string, patch: Partial<ApiLibraryItem>) {
  if (!state.items) return;
  setState({ items: state.items.map((i) => (i.gameId === gameId ? { ...i, ...patch } : i)) });
}

export function removeLibraryItem(gameId: string) {
  if (!state.items) return;
  setState({ items: state.items.filter((i) => i.gameId !== gameId) });
}

export function addLibraryItem(item: ApiLibraryItem) {
  // Si la ludoteca no se pudo cargar, no se arma una lista parcial: se recarga.
  if (!state.items) {
    void loadLibrary();
    return;
  }
  setState({ items: [item, ...state.items.filter((i) => i.gameId !== item.gameId)] });
}

/** Al cerrar sesión: que la próxima cuenta no vea la ludoteca anterior. */
export function clearLibrary() {
  generation += 1;
  inFlight = null;
  setState({ items: null, error: null, loading: false, offline: false });
}

export function useLibrary() {
  const subscribe = useCallback((l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  return useSyncExternalStore(subscribe, () => state);
}
