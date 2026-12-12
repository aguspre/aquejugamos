import { router, usePathname } from 'expo-router';
import { ChevronRight, CloudOff, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '@/context/auth';
import { useOutbox } from '@/lib/offline/outbox';
import { useIsOnline } from '@/lib/offline/network';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

/**
 * Cartel ocre de la web cuando no se pudo actualizar con el servidor. En la app
 * también avisa que se está viendo lo guardado y cuántos cambios esperan red.
 */
export function OfflineNotice() {
  const { backendSyncStatus, backendSyncError, refreshBackendSync } = useAuth();
  const online = useIsOnline();
  const { items } = useOutbox();
  const [retrying, setRetrying] = useState(false);
  const pathname = usePathname();
  const pending = items.filter((i) => i.status === 'pending').length;
  if (backendSyncStatus !== 'offline' && online && pending === 0) return null;

  const message = !online
    ? 'Sin conexión: estás viendo lo último que se guardó en el celu.'
    : backendSyncStatus === 'offline'
      ? (backendSyncError ?? 'No pudimos actualizar tus datos con el servidor. Verificá tu conexión e intentá de nuevo.')
      : null;

  return (
    <View accessibilityRole="summary" className="gap-3 rounded-2xl border border-ochre-200 bg-ochre-50 px-4 py-3">
      <View className="flex-row items-center gap-2">
        <Icon icon={CloudOff} className="h-4 w-4 text-ochre-700" />
        <Text className="flex-1 text-xs font-medium text-ochre-700">
          {message ?? ''}
          {pending > 0 ? `${message ? ' ' : ''}${pending} ${pending === 1 ? 'cambio espera' : 'cambios esperan'} conexión para mandarse.` : ''}
        </Text>
      </View>
      {pending > 0 && pathname !== '/perfil' ? (
        <Press onPress={() => router.push('/perfil')} hitSlop={6} className="flex-row items-center gap-0.5 self-start">
          <Text className="text-xs font-bold text-ochre-700">Ver cambios sin enviar</Text>
          <Icon icon={ChevronRight} className="h-3.5 w-3.5 text-ochre-700" />
        </Press>
      ) : null}
      {online && backendSyncStatus === 'offline' ? (
        <Press
          disabled={retrying}
          onPress={async () => {
            setRetrying(true);
            try {
              await refreshBackendSync();
            } finally {
              setRetrying(false);
            }
          }}
          className="min-h-8 flex-row items-center gap-1.5 self-start rounded-lg bg-fill-ochre px-3 py-1"
        >
          {retrying ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={RefreshCw} className="h-3.5 w-3.5 text-white" />}
          <Text className="text-xs font-bold text-white">Reintentar conexión</Text>
        </Press>
      ) : null}
    </View>
  );
}
