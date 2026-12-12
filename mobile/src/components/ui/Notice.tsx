import { AlertCircle, Check, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';

/** Cartel de error de la web (borde y fondo terracota). */
export function ErrorNotice({ message, onDismiss, className }: { message: string; onDismiss?: () => void; className?: string }) {
  return (
    <View
      accessibilityRole="alert"
      className={cx('flex-row items-center justify-between gap-2 rounded-2xl border border-terracotta-200 bg-terracotta-50 px-4 py-3', className)}
    >
      <View className="flex-1 flex-row items-center gap-2">
        <Icon icon={AlertCircle} className="h-4 w-4 text-terracotta-700" />
        <Text className="flex-1 text-xs font-semibold text-terracotta-700">{message}</Text>
      </View>
      {onDismiss ? (
        <Press onPress={onDismiss} accessibilityLabel="Cerrar error" hitSlop={10}>
          <Icon icon={X} className="h-4 w-4 text-terracotta-700" />
        </Press>
      ) : null}
    </View>
  );
}

/** Confirmación verde de la web ("¡Listo!…"). */
export function SuccessNotice({ message, action, className }: { message: string; action?: ReactNode; className?: string }) {
  return (
    <View accessibilityRole="summary" className={cx('flex-row flex-wrap items-center justify-between gap-2 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-3', className)}>
      <View className="flex-1 flex-row items-center gap-2">
        <Icon icon={Check} className="h-4 w-4 text-forest-600" />
        <Text className="flex-1 text-sm font-semibold text-forest-900">{message}</Text>
      </View>
      {action}
    </View>
  );
}
