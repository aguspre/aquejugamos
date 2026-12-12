import { LinearGradient } from '@/ui/gradient';
import { Clock, Layers, Star } from 'lucide-react-native';
import { memo, type ReactNode } from 'react';
import { View } from 'react-native';
import type { Game, UserGameStatus, UserSummary } from '@/core/types/domain';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';
import { LanguageBadge } from '../ui/LanguageBadge';
import { OwnerAvatarStack } from '../ui/OwnerAvatarStack';
import { PlayerCountBadge } from '../ui/PlayerCountBadge';
import { WeightIndicator } from '../ui/WeightIndicator';

interface GameCardProps {
  game: Game;
  status?: UserGameStatus;
  personalRating?: number;
  owners?: UserSummary[];
  language?: string;
  targetPlayers?: number;
  onSelect?: (game: Game) => void;
  headerAction?: ReactNode;
  actionSlot?: ReactNode;
}

export const STATUS_BADGE: Record<UserGameStatus, { label: string; className: string }> = {
  owned: { label: 'Lo tengo', className: 'bg-fill-forest/90 border-forest-700/30' },
  want_to_play: { label: 'Quiero jugar', className: 'bg-fill-teal/90 border-teal-700/30' },
  wishlist: { label: 'Wishlist', className: 'bg-fill-ochre/95 border-ochre-700/20' },
  previously_owned: { label: 'Lo tuve', className: 'bg-fill-ink/75 border-ink/20' },
};

function GameCardBase({ game, status, personalRating, owners, language, targetPlayers, onSelect, headerAction, actionSlot }: GameCardProps) {
  const statusMeta = status ? STATUS_BADGE[status] : null;
  const visibleMechanics = game.mechanics.slice(0, 2);
  const extraMechanics = game.mechanics.length - visibleMechanics.length;

  // Con botones adentro, la tarjeta entera no puede ser un botón: el lector de pantalla
  // agruparía todo y no llegaría a ellos. Ahí solo la portada y el título abren el detalle.
  const split = Boolean(onSelect && (headerAction || actionSlot));
  const tap = (children: ReactNode, className?: string) =>
    split && onSelect ? (
      <Press onPress={() => onSelect(game)} accessibilityLabel={`Ver detalle de ${game.name}`} className={className}>
        {children}
      </Press>
    ) : (
      <View className={className}>{children}</View>
    );

  const cover = (
      <View className="relative aspect-[16/10] w-full overflow-hidden bg-canvas-subtle">
        <Image
          source={{ uri: game.imageUrl || game.thumbnailUrl }}
          placeholder={game.thumbnailUrl ? { uri: game.thumbnailUrl } : undefined}
          accessibilityLabel={`Portada de ${game.name}`}
          contentFit="cover"
          cachePolicy="disk"
          transition={150}
          className="h-full w-full"
        />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.35)']} className="absolute inset-x-0 bottom-0 h-14" pointerEvents="none" />
        <View className="absolute left-2.5 top-2.5 flex-row items-center gap-1.5">
          {statusMeta ? (
            <View className={cx('rounded-full border px-2.5 py-0.5', statusMeta.className)}>
              <Text className="text-xs font-bold text-white">{statusMeta.label}</Text>
            </View>
          ) : null}
          {game.isExpansion ? (
            <View className="flex-row items-center gap-1 rounded-full bg-fill-ink/80 px-2 py-0.5">
              <Icon icon={Layers} className="h-3 w-3 text-white" />
              <Text className="text-xs font-bold text-white">Expansión</Text>
            </View>
          ) : null}
        </View>
        {game.bggRating > 0 ? (
          <View
            className="absolute right-2.5 top-2.5 flex-row items-center gap-1 rounded-full bg-surface/95 px-2.5 py-0.5"
            accessibilityLabel={`Rating en BoardGameGeek: ${game.bggRating.toFixed(1)}`}
          >
            <Icon icon={Star} className="h-3.5 w-3.5 text-ochre-500" fill="#C98223" />
            <Text className="text-xs font-bold text-ink">{game.bggRating.toFixed(1)}</Text>
          </View>
        ) : null}
      </View>
  );

  const body = (
    <>
      {tap(cover)}
      <View className="flex-1 gap-3 p-4">
        <View className="flex-row items-start justify-between gap-2">
          {tap(
            <>
            <View className="flex-row flex-wrap items-center gap-1.5">
              <Text className="shrink text-[15px] font-bold leading-snug text-ink">{game.name}</Text>
              <LanguageBadge language={language} owners={owners} />
            </View>
            <Text className="mt-0.5 text-xs text-ink-subtle">
              {game.yearPublished > 0 ? game.yearPublished : 'Sin año'}
              {personalRating !== undefined ? (
                <Text className="text-xs font-semibold text-forest-600">{`  · Tu nota ${personalRating.toFixed(1)}`}</Text>
              ) : null}
            </Text>
            </>,
            'min-w-0 flex-1',
          )}
          {headerAction ? <View className="shrink-0">{headerAction}</View> : null}
        </View>

        <View className="flex-row flex-wrap items-center gap-1.5">
          <PlayerCountBadge minPlayers={game.minPlayers} maxPlayers={game.maxPlayers} bestPlayers={game.bestPlayers} targetPlayers={targetPlayers} />
          <View className="flex-row items-center gap-1 rounded-full border border-border bg-canvas-subtle px-2 py-0.5">
            <Icon icon={Clock} className="h-3 w-3 text-ink-muted opacity-75" />
            <Text className="text-[11px] font-semibold text-ink-muted">{game.playingTimeMinutes} min</Text>
          </View>
          <WeightIndicator weight={game.weight} />
        </View>

        {visibleMechanics.length > 0 ? (
          <View className="flex-row flex-wrap items-center gap-1">
            {visibleMechanics.map((mechanic) => (
              <View key={mechanic} className="rounded-md border border-border/70 bg-canvas px-2 py-0.5">
                <Text className="text-[11px] font-medium text-ink-muted">{mechanic}</Text>
              </View>
            ))}
            {extraMechanics > 0 ? (
              <View className="rounded-md bg-canvas px-1.5 py-0.5">
                <Text className="text-[11px] font-semibold text-ink-subtle">+{extraMechanics}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {(owners && owners.length > 0) || actionSlot ? (
          <View className="mt-auto gap-2.5 border-t border-border/80 pt-3">
            {owners && owners.length > 0 ? <OwnerAvatarStack owners={owners} size="sm" /> : null}
            {actionSlot ? <View>{actionSlot}</View> : null}
          </View>
        ) : null}
      </View>
    </>
  );

  const cardClass = 'overflow-hidden rounded-card border border-border bg-surface shadow-sm';
  if (onSelect && !split) {
    return (
      <Press onPress={() => onSelect(game)} accessibilityLabel={game.name} className={cardClass}>
        {body}
      </Press>
    );
  }
  return <View className={cardClass}>{body}</View>;
}

/** Tarjeta de juego de la web (portada, estado, rating BGG, jugadores, duración, peso, mecánicas, dueños). */
export const GameCard = memo(GameCardBase);
