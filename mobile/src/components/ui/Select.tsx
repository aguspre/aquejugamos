import { Check, ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';
import { Sheet } from './Sheet';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

interface SelectProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** Título de la hoja con las opciones. */
  title: string;
  accessibilityLabel?: string;
  className?: string;
  textClassName?: string;
  disabled?: boolean;
}

/** Reemplazo nativo del <select> de la web: muestra las opciones en una hoja inferior. */
export function Select<T extends string>({
  value,
  options,
  onChange,
  title,
  accessibilityLabel,
  className = 'min-h-10 rounded-xl border border-border bg-canvas px-3',
  textClassName = 'text-sm font-semibold text-ink',
  disabled,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <Press
        disabled={disabled}
        onPress={() => setOpen(true)}
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityValue={{ text: current?.label }}
        className={cx('flex-row items-center justify-between gap-2', className)}
      >
        <Text className={cx('shrink', textClassName)} numberOfLines={1}>
          {current?.label ?? 'Elegí una opción'}
        </Text>
        <Icon icon={ChevronDown} className="h-4 w-4 text-ink-subtle" />
      </Press>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <View className="gap-0.5">
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <Press
                key={opt.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={cx('min-h-12 flex-row items-center justify-between gap-2 rounded-xl px-3 py-2', selected && 'bg-forest-50')}
              >
                <Text className={cx('flex-1 text-sm', selected ? 'font-bold text-forest-900' : 'font-semibold text-ink')}>{opt.label}</Text>
                {selected ? <Icon icon={Check} className="h-4 w-4 text-forest-600" /> : null}
              </Press>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}
