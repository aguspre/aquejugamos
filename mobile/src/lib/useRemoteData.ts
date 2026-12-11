import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Carga datos del backend con estado de carga, error y recarga manual.
 * Recarga sola al volver a la pantalla y cuando la app vuelve a primer plano.
 * Si una recarga falla, conserva los datos anteriores y deja el error en `error`.
 */
export function useRemoteData<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  // Solo vale la respuesta del último pedido: descarta las que llegan tarde.
  const requestId = useRef(0);

  const run = useCallback(async (mode: 'initial' | 'refresh' | 'silent') => {
    const id = ++requestId.current;
    if (mode === 'refresh') setRefreshing(true);
    try {
      const result = await loadRef.current();
      if (id !== requestId.current) return;
      setData(result);
      setError(null);
    } catch (e) {
      if (id !== requestId.current) return;
      setError(e instanceof Error ? e.message : 'No se pudo cargar.');
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    setLoading(true);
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
    return () => sub.remove();
  }, [run]);

  const refresh = useCallback(() => run('refresh'), [run]);
  /** Recarga sin mostrar el spinner de "tirar para actualizar" (por ejemplo, después de una acción). */
  const reload = useCallback(() => run('silent'), [run]);
  return { data, error, loading, refreshing, refresh, reload };
}
