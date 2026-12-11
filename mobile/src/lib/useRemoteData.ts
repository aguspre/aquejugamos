import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { readCache, writeCache } from './offline/cache';
import { isNetworkError, onReconnect } from './offline/network';

interface Options {
  /**
   * Clave para guardar la última respuesta en el celu. Con clave, la pantalla
   * muestra lo guardado al toque y, sin conexión, sigue con eso sin mostrar error.
   */
  cacheKey?: string;
}

/**
 * Carga datos del backend con estado de carga, error y recarga manual.
 * Recarga sola al volver a la pantalla, cuando la app vuelve a primer plano y al recuperar la conexión.
 * Si una recarga falla, conserva los datos anteriores y deja el error en `error`
 * (salvo que sea por falta de conexión y haya datos para mostrar: ahí `offline` queda en true).
 */
export function useRemoteData<T>(load: () => Promise<T>, deps: unknown[] = [], options: Options = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  const cacheKeyRef = useRef(options.cacheKey);
  cacheKeyRef.current = options.cacheKey;
  const hasDataRef = useRef(false);
  // Solo vale la respuesta del último pedido: descarta las que llegan tarde.
  const requestId = useRef(0);
  // Cambia con las dependencias: lo guardado de otra clave no se mezcla.
  const generation = useRef(0);
  const freshLoaded = useRef(false);
  // La última carga falló por falta de red (para cuando llega lo guardado después).
  const networkFailed = useRef(false);

  const run = useCallback(async (mode: 'initial' | 'refresh' | 'silent') => {
    const id = ++requestId.current;
    const cacheKey = cacheKeyRef.current;
    if (mode === 'refresh') setRefreshing(true);
    try {
      const result = await loadRef.current();
      if (id !== requestId.current) return;
      freshLoaded.current = true;
      networkFailed.current = false;
      hasDataRef.current = true;
      setData(result);
      setError(null);
      setOffline(false);
      if (cacheKey) void writeCache(cacheKey, result);
    } catch (e) {
      if (id !== requestId.current) return;
      networkFailed.current = isNetworkError(e);
      if (networkFailed.current && hasDataRef.current) {
        setOffline(true);
        setError(null);
      } else {
        setError(e instanceof Error ? e.message : 'No se pudo cargar.');
      }
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const gen = ++generation.current;
    freshLoaded.current = false;
    networkFailed.current = false;
    // Con caché, los datos de otra clave no se muestran como si fueran de esta.
    if (cacheKeyRef.current) {
      hasDataRef.current = false;
      setData(null);
    }
    setOffline(false);
    setLoading(true);
    const cacheKey = cacheKeyRef.current;
    if (cacheKey) {
      void readCache<T>(cacheKey).then((cached) => {
        // Lo guardado solo se usa si todavía no llegó la respuesta del backend.
        if (cached === null || gen !== generation.current || freshLoaded.current) return;
        hasDataRef.current = true;
        setData(cached);
        setLoading(false);
        if (networkFailed.current) {
          setError(null);
          setOffline(true);
        }
      });
    }
    void run('initial');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  // Al volver a la pantalla (no en el primer foco, que ya cubre la carga inicial).
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) void run('silent');
      focusedOnce.current = true;
    }, [run]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run('silent');
    });
    const stopReconnect = onReconnect(() => void run('silent'));
    return () => {
      sub.remove();
      stopReconnect();
    };
  }, [run]);

  const refresh = useCallback(() => run('refresh'), [run]);
  /** Recarga sin mostrar el spinner de "tirar para actualizar" (por ejemplo, después de una acción). */
  const reload = useCallback(() => run('silent'), [run]);
  return { data, error, offline, loading, refreshing, refresh, reload };
}
