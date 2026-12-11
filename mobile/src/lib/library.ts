import type { ApiLibraryItem } from '@aquejugamos/shared/api-types';
import type { LibraryStatus } from '@aquejugamos/shared/http';
import { useCallback, useSyncExternalStore } from 'react';
import { api } from './api';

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
 * para no pedirla de nuevo al entrar en una ficha.
 */
interface LibraryState {
  items: ApiLibraryItem[] | null;
  loading: boolean;
  error: string | null;
}

let state: LibraryState = { items: null, loading: false, error: null };
const listeners = new Set<() => void>();
let inFlight: Promise<void> | null = null;

function setState(patch: Partial<LibraryState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function loadLibrary(): Promise<void> {
  if (inFlight) return inFlight;
  setState({ loading: true });
  inFlight = api.library
    .list()
    .then((res) => setState({ items: res.items, error: null }))
    .catch((e: unknown) => setState({ error: e instanceof Error ? e.message : 'No se pudo cargar.' }))
    .finally(() => {
      setState({ loading: false });
      inFlight = null;
    });
  return inFlight;
}

/** Aplica un cambio local (después de que el backend lo confirmó). */
export function patchLibraryItem(gameId: string, patch: Partial<ApiLibraryItem>) {
  if (!state.items) return;
  setState({ items: state.items.map((i) => (i.gameId === gameId ? { ...i, ...patch } : i)) });
}

export function removeLibraryItem(gameId: string) {
  if (!state.items) return;
  setState({ items: state.items.filter((i) => i.gameId !== gameId) });
}

export function addLibraryItem(item: ApiLibraryItem) {
  const items = state.items ?? [];
  setState({ items: [item, ...items.filter((i) => i.gameId !== item.gameId)] });
}

/** Al cerrar sesión: que la próxima cuenta no vea la ludoteca anterior. */
export function clearLibrary() {
  setState({ items: null, error: null, loading: false });
}

export function useLibrary() {
  const subscribe = useCallback((l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  return useSyncExternalStore(subscribe, () => state);
}
