import { Sparkles, Users } from 'lucide-react-native';
import { View } from 'react-native';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Text } from '@/ui/text';

interface PlayerCountBadgeProps {
  minPlayers: number;
  maxPlayers: number;
  bestPlayers?: number[];
  targetPlayers?: number;
  showBestHint?: boolean;
  size?: 'sm' | 'md';
}

export function PlayerCountBadge({
  minPlayers,
  maxPlayers,
  bestPlayers = [],
  targetPlayers,
  showBestHint = false,
  size = 'sm',
}: PlayerCountBadgeProps) {
  const rangeLabel = minPlayers === maxPlayers ? `${minPlayers} jug.` : `${minPlayers}–${maxPlayers} jug.`;
  const isTargetBest = targetPlayers !== undefined && bestPlayers.includes(targetPlayers);
  const isTargetCompatible = targetPlayers !== undefined && minPlayers <= targetPlayers && maxPlayers >= targetPlayers;
  const incompatible = targetPlayers !== undefined && !isTargetCompatible;
  const box = isTargetBest
    ? 'bg-ochre-50 border-ochre-100'
    : incompatible
      ? 'bg-canvas-subtle border-border'
      : 'bg-teal-50 border-teal-100';
  const tone = isTargetBest ? 'text-ochre-700' : incompatible ? 'text-ink-subtle line-through' : 'text-teal-700';
  const sizeBox = size === 'md' ? 'px-2.5 py-1 gap-1.5' : 'px-2 py-0.5 gap-1';
  const sizeText = size === 'md' ? 'text-xs' : 'text-[11px]';
  const bestLabel =
    bestPlayers.length > 0
      ? bestPlayers.length === 1
        ? `Ideal ${bestPlayers[0]}`
        : `Ideal ${bestPlayers.join('–')}`
      : null;

  return (
    <View
      className={cx('flex-row items-center self-start rounded-full border', box, sizeBox)}
      accessibilityLabel={isTargetBest ? `Óptimo para ${targetPlayers} jugadores según BGG` : bestLabel ? `${rangeLabel} (${bestLabel})` : rangeLabel}
    >
      {isTargetBest ? (
        <Icon icon={Sparkles} className="h-3 w-3 text-ochre-500" />
      ) : (
        <Icon icon={Users} className={cx('h-3 w-3 opacity-80', tone)} />
      )}
      <Text className={cx('font-semibold', sizeText, tone)}>{rangeLabel}</Text>
      {isTargetBest ? (
        <Text className={cx('font-bold text-ochre-700', sizeText)}>· Ideal {targetPlayers}</Text>
      ) : (
        showBestHint && bestLabel && <Text className={cx('font-medium opacity-75', sizeText, tone)}>· {bestLabel}</Text>
      )}
    </View>
  );
}
