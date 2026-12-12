import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { setThemePreference, useThemePreference, type ThemePreference } from '@/lib/theme-preference';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';

const OPTIONS: { value: ThemePreference; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'system', label: 'Sistema', icon: Monitor },
  { value: 'dark', label: 'Oscuro', icon: Moon },
];

interface ThemeToggleProps {
  /** `compact`: un botón que rota claro → oscuro → sistema (header); `full`: selector de 3 opciones. */
  variant?: 'compact' | 'full';
  className?: string;
}

export function ThemeToggle({ variant = 'full', className }: ThemeToggleProps) {
  const preference = useThemePreference();

  if (variant === 'compact') {
    const order: ThemePreference[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(preference) + 1) % order.length]!;
    const current = OPTIONS.find((o) => o.value === preference)!;
    const nextLabel = OPTIONS.find((o) => o.value === next)!.label.toLowerCase();
    return (
      <Press
        onPress={() => setThemePreference(next)}
        accessibilityLabel={`Tema ${current.label.toLowerCase()}. Cambiar a ${nextLabel}`}
        hitSlop={6}
        className={cx('h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface', className)}
      >
        <Icon icon={current.icon} className="h-3.5 w-3.5 text-ink-muted" />
      </Press>
    );
  }

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Tema de la aplicación"
      className={cx('flex-row items-center gap-0.5 self-start rounded-full border border-border bg-canvas-subtle p-0.5', className)}
    >
      {OPTIONS.map(({ value, label, icon }) => {
        const active = preference === value;
        return (
          <Press
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => setThemePreference(value)}
            accessibilityLabel={`Tema ${label.toLowerCase()}`}
            className={cx(
              'h-8 flex-row items-center justify-center gap-1.5 rounded-full px-2.5',
              active ? 'border border-border-strong bg-surface shadow-xs' : 'border border-transparent',
            )}
          >
            <Icon icon={icon} className={cx('h-3.5 w-3.5', active ? 'text-ink' : 'text-ink-subtle')} />
            <Text className={cx('text-[11px] font-bold', active ? 'text-ink' : 'text-ink-subtle')}>{label}</Text>
          </Press>
        );
      })}
    </View>
  );
}
