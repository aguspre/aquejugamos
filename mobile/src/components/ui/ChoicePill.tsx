import { cx } from '@/ui/cx';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';

interface ChoicePillProps {
  label: string;
  active: boolean;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  /** Cuadrado (h-8 w-8), como los botones de cantidad de votos de la web. */
  square?: boolean;
}

/** Botón chico de opción (activo verde lleno), como los de límites y frecuencia de la web. */
export function ChoicePill({ label, active, onPress, disabled, accessibilityLabel, square }: ChoicePillProps) {
  return (
    <Press
      haptic
      disabled={disabled}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active, disabled: Boolean(disabled) }}
      className={cx(
        'items-center justify-center rounded-lg',
        square ? 'h-9 w-9' : 'min-h-9 min-w-9 px-2.5',
        active ? 'bg-fill-forest' : 'border border-border bg-surface',
        disabled && 'opacity-45',
      )}
    >
      <Text className={cx('text-xs font-bold', active ? 'text-white' : 'text-ink-muted')}>{label}</Text>
    </Press>
  );
}

export const fieldInputClass = 'min-h-11 rounded-xl border border-border bg-canvas/60 px-3.5 text-sm';
