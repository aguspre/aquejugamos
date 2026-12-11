import { ApiError } from '@aquejugamos/shared/http';
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from 'expo-network';
import { useSyncExternalStore } from 'react';

/** true si el error es de red (sin conexión o el servidor no respondió a tiempo). */
export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status === 408);
}

function toOnline(state: Pick<NetworkState, 'isConnected' | 'isInternetReachable'>): boolean {
  // isInternetReachable puede venir null mientras se averigua: se toma como conectado.
  return Boolean(state.isConnected) && state.isInternetReachable !== false;
}

let online = true;
const listeners = new Set<() => void>();
const reconnectListeners = new Set<() => void>();

function setOnline(next: boolean) {
  if (next === online) return;
  online = next;
  listeners.forEach((l) => l());
  if (next) reconnectListeners.forEach((l) => l());
}

void getNetworkStateAsync()
  .then((state) => setOnline(toOnline(state)))
  .catch(() => undefined);
addNetworkStateListener((state) => setOnline(toOnline(state)));

export function isOnline(): boolean {
  return online;
}

/** Avisa cada vez que vuelve la conexión. Devuelve la función para dejar de escuchar. */
export function onReconnect(listener: () => void): () => void {
  reconnectListeners.add(listener);
  return () => reconnectListeners.delete(listener);
}

export function useIsOnline(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => online,
  );
}
