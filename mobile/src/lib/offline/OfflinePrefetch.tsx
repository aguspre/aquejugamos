import { useEffect, useRef } from 'react';
import { useAuth } from '@/context/auth';
import { firebaseAuth } from '@/lib/firebase';
import { groupsApi, sessionsApi, wishlistApi } from '@/core/api/endpoints';
import { useAppState } from '@/core/context/AppStateContext';
import { writeCache } from './cache';
import { isOnline } from './network';

/** Cuántas juntadas próximas se guardan completas en el celu. */
const MAX_SESSIONS = 12;
/** No se repite más seguido que esto (reconexiones, pull-to-refresh…). */
const MIN_INTERVAL_MS = 30 * 60 * 1000;
const lastRunByUser = new Map<string, number>();

/**
 * Con conexión, deja guardado en el celu lo que se quiere ver sin red aunque todavía
 * no se haya abierto: ludoteca, historial, wishlist, juegos de cada grupo (para
 * registrar partidas) y el detalle y el pool de las próximas juntadas.
 * Corre con cada bootstrap nuevo, como mucho cada 30 minutos, de a un pedido por vez
 * y sin mostrar errores.
 */
export function OfflinePrefetch() {
  const { backendSyncStatus, initialBootstrap, firebaseUser } = useAuth();
  const { ensureLibraryLoaded, ensurePlayLogsLoaded, sessions, groups } = useAppState();
  const doneFor = useRef<string | null>(null);
  const latest = useRef({ sessions, groups });
  latest.current = { sessions, groups };

  const runKey = firebaseUser && initialBootstrap ? `${firebaseUser.uid}:${initialBootstrap.version}` : null;

  useEffect(() => {
    if (!runKey || backendSyncStatus !== 'synced' || doneFor.current === runKey) return;
    doneFor.current = runKey;
    const uid = firebaseUser?.uid;
    if (!uid) return;
    const last = lastRunByUser.get(uid);
    if (last && Date.now() - last < MIN_INTERVAL_MS) return;
    lastRunByUser.set(uid, Date.now());
    let cancelled = false;
    const stillValid = () => !cancelled && isOnline() && firebaseAuth.currentUser?.uid === uid;

    const save = async (key: string, fetcher: () => Promise<unknown>) => {
      if (!stillValid()) return;
      try {
        await writeCache(key, await fetcher(), uid);
      } catch {
        // Lo que no se pudo guardar se va a pedir al abrir la pantalla.
      }
    };

    void (async () => {
      await ensureLibraryLoaded().catch(() => undefined);
      await ensurePlayLogsLoaded().catch(() => undefined);
      await save('wishlist', () => wishlistApi.list());
      for (const group of latest.current.groups) {
        await save(`groupGames:${group.id}`, () => groupsApi.listGames(group.id));
      }
      const now = Date.now() - 12 * 60 * 60 * 1000;
      const upcoming = latest.current.sessions
        .filter((s) => s.status !== 'completed' && s.status !== 'cancelled' && new Date(s.scheduledAt).getTime() >= now)
        .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
        .slice(0, MAX_SESSIONS);
      for (const session of upcoming) {
        await save(`session:${session.id}`, () => sessionsApi.getDetail(session.id));
        if (session.status !== 'locked') {
          await save(`pool:${session.id}`, () =>
            sessionsApi.getPool(session.id, { onlyCompatible: false, includeExpansions: true }),
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Se dispara por bootstrap nuevo; los datos se leen de `latest`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runKey, backendSyncStatus]);

  return null;
}
