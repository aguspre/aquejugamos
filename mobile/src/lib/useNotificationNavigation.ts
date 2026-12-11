import { parsePushData } from '@aquejugamos/shared/push';
import * as Notifications from 'expo-notifications';
import { router, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';

/** Al tocar un aviso, abre la juntada o el historial. */
export function useNotificationNavigation(enabled: boolean) {
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  // Con la app cerrada, hay que esperar a que el navegador raíz esté montado.
  const navigationReady = Boolean(useRootNavigationState()?.key);

  useEffect(() => {
    if (!enabled || !navigationReady || !response) return;
    const id = response.notification.request.identifier;
    if (handled.current === id) return;
    handled.current = id;

    const data = parsePushData(response.notification.request.content.data);
    if (data?.type === 'session') {
      router.push({ pathname: '/juntada/[id]', params: { id: data.sessionId } });
    } else if (data?.type === 'play_log') {
      router.push('/historial');
    }
  }, [enabled, navigationReady, response]);
}
