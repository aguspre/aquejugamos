import { CloudOff, RefreshCw } from 'lucide-react-native';
import { View } from 'react-native';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

export type SkeletonVariant = 'generic' | 'sessions' | 'library' | 'history' | 'groups' | 'session-room';

const DEFAULT_COPY: Record<SkeletonVariant, { title: string; subtitle: string }> = {
  generic: { title: 'Preparando tu mesa…', subtitle: 'Cargando tus grupos, ludoteca y juntadas.' },
  sessions: { title: 'Cargando juntadas…', subtitle: 'Buscando tus próximas mesas y votaciones activas.' },
  library: { title: 'Cargando tu ludoteca…', subtitle: 'Reuniendo tu colección de juegos de mesa.' },
  history: { title: 'Cargando historial…', subtitle: 'Calculando partidas jugadas y estadísticas del grupo.' },
  groups: { title: 'Cargando tus grupos…', subtitle: 'Sincronizando miembros y colecciones compartidas.' },
  'session-room': { title: 'Abriendo sala de juntada…', subtitle: 'Cargando asistentes, propuestas y pool de juegos.' },
};

export function SkeletonBlock({ className }: { className?: string }) {
  return <View className={cx('rounded-xl bg-canvas-deep/70', className)} />;
}

function CardSkeleton() {
  return (
    <View className="gap-3.5 rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <SkeletonBlock className="aspect-[16/10] w-full" />
      <View className="gap-2">
        <SkeletonBlock className="h-5 w-3/4" />
        <SkeletonBlock className="h-3.5 w-1/2" />
      </View>
      <View className="flex-row items-center gap-2 pt-1">
        <SkeletonBlock className="h-6 w-16 rounded-full" />
        <SkeletonBlock className="h-6 w-16 rounded-full" />
        <SkeletonBlock className="h-6 w-14 rounded-full" />
      </View>
    </View>
  );
}

function RowSkeleton() {
  return (
    <View className="flex-row gap-4 rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <SkeletonBlock className="h-16 w-20" />
      <View className="flex-1 gap-2">
        <SkeletonBlock className="h-5 w-2/3" />
        <SkeletonBlock className="h-3.5 w-1/2" />
        <SkeletonBlock className="h-3.5 w-1/3" />
      </View>
    </View>
  );
}

/** Estado de carga de la web: cartel con spinner y bloques con la forma de la pantalla. */
export function PageLoadingSkeleton({ variant = 'generic', slow = false }: { variant?: SkeletonVariant; slow?: boolean }) {
  const defaults = DEFAULT_COPY[variant];
  const title = slow ? 'Despertando el servidor…' : defaults.title;
  const subtitle = slow ? 'La primera conexión puede demorar unos segundos. Ya casi estamos.' : defaults.subtitle;
  return (
    <View className="gap-6" accessibilityRole="progressbar" accessibilityLabel={title}>
      <View className="flex-row items-center gap-3.5 rounded-2xl border border-forest-200/80 bg-surface/90 px-4 py-3.5 shadow-sm">
        <Spinner className="h-7 w-7 text-forest-600" />
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-bold text-ink">{title}</Text>
          <Text className="text-xs text-ink-muted">{subtitle}</Text>
        </View>
      </View>
      {variant === 'library' ? (
        <View className="gap-5">
          <View className="flex-row flex-wrap items-center gap-2">
            <SkeletonBlock className="h-9 w-24 rounded-full" />
            <SkeletonBlock className="h-9 w-28 rounded-full" />
            <SkeletonBlock className="h-9 w-32 rounded-full" />
          </View>
          <SkeletonBlock className="h-12 w-full rounded-2xl" />
          <CardSkeleton />
          <CardSkeleton />
        </View>
      ) : (
        <View className="gap-3">
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
        </View>
      )}
    </View>
  );
}

export function ConnectionRetryState({ message, onRetry }: { message?: string | null; onRetry: () => void }) {
  return (
    <View accessibilityRole="summary" className="items-center gap-4 rounded-3xl border border-ochre-100 bg-surface px-6 py-12 shadow-sm">
      <View className="h-12 w-12 items-center justify-center rounded-2xl border border-ochre-100 bg-ochre-50">
        <Icon icon={CloudOff} className="h-6 w-6 text-ochre-700" />
      </View>
      <View className="gap-1.5">
        <Text className="text-center font-display text-2xl font-semibold text-ink">No pudimos conectar con el servidor</Text>
        <Text className="text-center text-sm leading-relaxed text-ink-muted">
          {message ?? 'El servidor puede estar iniciándose o hubo un problema temporal de conexión. Probá reintentar en unos segundos.'}
        </Text>
      </View>
      <Press onPress={onRetry} className="min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-5 shadow-xs">
        <Icon icon={RefreshCw} className="h-4 w-4 text-white" />
        <Text className="text-sm font-bold text-white">Reintentar conexión</Text>
      </Press>
    </View>
  );
}
