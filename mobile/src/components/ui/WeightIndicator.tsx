import { View } from 'react-native';
import { getWeightLabel, getWeightTier } from '@/core/utils/filterGames';
import { cx } from '@/ui/cx';
import { Text } from '@/ui/text';

interface WeightIndicatorProps {
  weight: number;
  variant?: 'pill' | 'detailed';
}

const TIER_STYLES = {
  light: { box: 'bg-forest-50 border-forest-100', text: 'text-forest-700', pipFill: 'bg-forest-500', pipTrack: 'bg-forest-200/70' },
  medium: { box: 'bg-ochre-50 border-ochre-100', text: 'text-ochre-700', pipFill: 'bg-ochre-500', pipTrack: 'bg-ochre-100' },
  heavy: { box: 'bg-terracotta-50 border-terracotta-100', text: 'text-terracotta-700', pipFill: 'bg-terracotta-500', pipTrack: 'bg-terracotta-100' },
} as const;

export function WeightIndicator({ weight, variant = 'pill' }: WeightIndicatorProps) {
  if (!weight || weight <= 0) {
    return (
      <View className="self-start rounded-full border border-border bg-canvas-subtle px-2 py-0.5">
        <Text className="text-[11px] font-medium text-ink-subtle">Sin peso</Text>
      </View>
    );
  }
  const clamped = Math.max(1, Math.min(5, weight));
  const tier = getWeightTier(clamped);
  const label = getWeightLabel(tier);
  const style = TIER_STYLES[tier];
  const pips = [1, 2, 3, 4, 5].map((index) => {
    const fill = Math.max(0, Math.min(1, clamped - (index - 1)));
    return (
      <View key={index} className={cx('relative h-2 w-2 overflow-hidden rounded-[3px]', style.pipTrack)}>
        {fill > 0 && (
          <View className={cx('absolute inset-y-0 left-0 rounded-[2px]', style.pipFill)} style={{ width: `${Math.round(fill * 100)}%` }} />
        )}
      </View>
    );
  });

  if (variant === 'detailed') {
    return (
      <View
        className={cx('flex-row items-center gap-2.5 self-start rounded-xl border px-3 py-1.5', style.box)}
        accessibilityLabel={`Complejidad ${clamped.toFixed(2)} de 5 (${label})`}
      >
        <View className="flex-row items-center gap-1">{pips}</View>
        <View className="flex-row items-baseline gap-1.5">
          <Text className={cx('text-xs font-bold', style.text)}>{clamped.toFixed(1)} / 5</Text>
          <Text className={cx('text-xs font-medium opacity-80', style.text)}>{label}</Text>
        </View>
      </View>
    );
  }
  return (
    <View
      className={cx('flex-row items-center gap-1.5 self-start rounded-full border px-2 py-0.5', style.box)}
      accessibilityLabel={`Complejidad ${clamped.toFixed(1)} de 5, ${label}`}
    >
      <View className="flex-row items-center gap-0.5">{pips}</View>
      <Text className={cx('text-[11px] font-semibold', style.text)}>{clamped.toFixed(1)}</Text>
    </View>
  );
}
