import * as Haptics from 'expo-haptics';
import { Pressable, type PressableProps } from 'react-native';
import { cx } from './cx';

type PressProps = Omit<PressableProps, 'className'> & {
  className?: string;
  /** Vibración corta al tocar (para acciones como votar o elegir). */
  haptic?: boolean;
};

/**
 * Equivale a <button> de la web. Al tocar baja un poco la opacidad (en lugar del hover).
 */
export function Press({ className, haptic, onPress, disabled, accessibilityState, ...props }: PressProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ ...accessibilityState, disabled: Boolean(disabled) || Boolean(accessibilityState?.disabled) }}
      disabled={disabled}
      onPress={(event) => {
        if (haptic) void Haptics.selectionAsync().catch(() => undefined);
        onPress?.(event);
      }}
      className={cx(className, 'active:opacity-70', disabled && 'opacity-60')}
      {...props}
    />
  );
}
