import * as WebBrowser from 'expo-web-browser';
import { Check, Clock, ExternalLink, Layers, Lock, Plus, Sparkles, Star, Trash2, X } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Game, UserGameStatus, UserSummary } from '@/core/types/domain';
import { GAME_LANGUAGES, GAME_LANGUAGE_META, type GameLanguage } from '@/core/utils/gameLanguage';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';
import { LanguageBadge } from '../ui/LanguageBadge';
import { OwnerAvatarStack } from '../ui/OwnerAvatarStack';
import { PlayerCountBadge } from '../ui/PlayerCountBadge';
import { Select } from '../ui/Select';
import { WeightIndicator } from '../ui/WeightIndicator';

interface GameDetailDrawerProps {
  game: Game | null;
  owners?: UserSummary[];
  status?: UserGameStatus;
  notes?: string;
  language?: string;
  onUpdateLanguage?: (gameId: string, language: GameLanguage | null) => void;
  onUpdateStatus?: (gameId: string, status: UserGameStatus) => void;
  onUpdateNotes?: (gameId: string, notes: string) => void;
  onRemove?: (gameId: string) => Promise<void> | void;
  onClose: () => void;
  onPropose?: (game: Game) => void;
  isProposed?: boolean;
  proposeDisabled?: boolean;
  proposeLabel?: string;
  /** Bloque extra de la ludoteca (ej. catálogo de venta). */
  saleSlot?: ReactNode;
}

const STATUS_OPTIONS: { id: UserGameStatus; label: string }[] = [
  { id: 'owned', label: 'Lo tengo' },
  { id: 'want_to_play', label: 'Quiero jugar' },
  { id: 'previously_owned', label: 'Lo tuve' },
];

const LANGUAGE_OPTIONS = [
  { value: '', label: 'Sin especificar' },
  ...GAME_LANGUAGES.map((code) => ({ value: code as string, label: GAME_LANGUAGE_META[code].label })),
];

function Label({ children }: { children: ReactNode }) {
  return <Text className="text-xs font-bold text-ink-subtle">{children}</Text>;
}

/** Ficha del juego (en la web, panel lateral; en el celu, hoja inferior). */
export function GameDetailDrawer({
  game,
  owners,
  status,
  notes,
  language,
  onUpdateLanguage,
  onUpdateStatus,
  onUpdateNotes,
  onRemove,
  onClose,
  onPropose,
  isProposed,
  proposeDisabled,
  proposeLabel,
  saleSlot,
}: GameDetailDrawerProps) {
  const insets = useSafeAreaInsets();
  const [draftNotes, setDraftNotes] = useState(notes ?? '');
  const [notesSaved, setNotesSaved] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    setDraftNotes(notes ?? '');
    setNotesSaved(false);
    setConfirmingRemove(false);
    setRemoving(false);
  }, [game?.id, notes]);

  const handleSaveNotes = () => {
    if (!onUpdateNotes || !game || draftNotes === (notes ?? '')) return;
    onUpdateNotes(game.id, draftNotes);
    setNotesSaved(true);
    setTimeout(() => setNotesSaved(false), 1800);
  };

  return (
    <Modal visible={Boolean(game)} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 justify-end">
        <Pressable accessibilityRole="button" accessibilityLabel="Cerrar detalle" onPress={onClose} className="absolute inset-0 bg-black/40" />
        {game ? (
          <View accessibilityViewIsModal className="max-h-[92%] w-full overflow-hidden rounded-t-3xl border-t border-border bg-surface">
            <View className="relative h-44 w-full shrink-0 overflow-hidden bg-canvas-subtle">
              <Image
                source={{ uri: game.imageUrl || game.thumbnailUrl }}
                placeholder={game.thumbnailUrl ? { uri: game.thumbnailUrl } : undefined}
                accessibilityLabel={`Portada de ${game.name}`}
                contentFit="cover"
                cachePolicy="disk"
                className="h-full w-full"
              />
              <Press
                onPress={onClose}
                accessibilityLabel="Cerrar panel"
                className="absolute right-3 top-3 h-10 w-10 items-center justify-center rounded-full bg-surface/90 shadow-sm"
              >
                <Icon icon={X} className="h-5 w-5 text-ink" />
              </Press>
              <View className="absolute bottom-3 left-4 flex-row items-center gap-2">
                <View className="flex-row items-center gap-1 rounded-full bg-surface/95 px-3 py-1">
                  <Icon icon={Star} className="h-3.5 w-3.5 text-ochre-500" fill="#C98223" />
                  <Text className="text-xs font-bold text-ink">{game.bggRating.toFixed(1)} BGG</Text>
                </View>
                {game.isExpansion ? (
                  <View className="flex-row items-center gap-1 rounded-full bg-fill-ink/85 px-2.5 py-1">
                    <Icon icon={Layers} className="h-3.5 w-3.5 text-white" />
                    <Text className="text-[11px] font-bold text-white">Expansión</Text>
                  </View>
                ) : null}
              </View>
            </View>

            <ScrollView className="shrink" contentContainerClassName="gap-5 p-5" keyboardShouldPersistTaps="handled">
              <View>
                <Text className="text-xs font-semibold text-ink-subtle">
                  Año {game.yearPublished} · BGG #{game.bggId}
                </Text>
                <View className="mt-1 flex-row flex-wrap items-center gap-2">
                  <Text accessibilityRole="header" className="shrink font-display text-2xl font-semibold text-ink">
                    {game.name}
                  </Text>
                  <LanguageBadge language={language} owners={owners} />
                </View>
              </View>

              {status && onUpdateStatus ? (
                <View className="gap-2">
                  <Label>Estado en tu ludoteca</Label>
                  <View className="flex-row gap-1.5 rounded-xl border border-border bg-canvas p-1">
                    {STATUS_OPTIONS.map((opt) => {
                      const active = status === opt.id;
                      return (
                        <Press
                          key={opt.id}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: active }}
                          haptic
                          onPress={() => onUpdateStatus(game.id, opt.id)}
                          className={cx('min-h-9 flex-1 items-center justify-center rounded-lg', active && 'bg-fill-forest shadow-xs')}
                        >
                          <Text className={cx('text-xs font-bold', active ? 'text-white' : 'text-ink-muted')}>{opt.label}</Text>
                        </Press>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {saleSlot}

              {status && onUpdateLanguage ? (
                <View className="gap-2">
                  <Label>Idioma de tu copia</Label>
                  <Select
                    title="Idioma de tu copia"
                    value={language ?? ''}
                    options={LANGUAGE_OPTIONS}
                    onChange={(value) => onUpdateLanguage(game.id, (value || null) as GameLanguage | null)}
                  />
                </View>
              ) : null}

              <View className="flex-row gap-2.5">
                <View className="flex-1 gap-1.5 rounded-xl border border-border bg-canvas/70 p-3">
                  <Label>Jugadores</Label>
                  <PlayerCountBadge minPlayers={game.minPlayers} maxPlayers={game.maxPlayers} bestPlayers={game.bestPlayers} showBestHint size="md" />
                </View>
                <View className="flex-1 gap-1.5 rounded-xl border border-border bg-canvas/70 p-3">
                  <Label>Duración</Label>
                  <View className="flex-row items-center gap-1.5">
                    <Icon icon={Clock} className="h-4 w-4 text-ink-muted" />
                    <Text className="text-sm font-bold text-ink">{game.playingTimeMinutes} minutos</Text>
                  </View>
                </View>
              </View>

              <View className="gap-2">
                <Label>Complejidad (Weight BGG)</Label>
                <WeightIndicator weight={game.weight} variant="detailed" />
              </View>

              {game.bestPlayers.length > 0 ? (
                <View className="flex-row items-center gap-2 rounded-xl border border-ochre-100 bg-ochre-50/70 px-3.5 py-2.5">
                  <Icon icon={Sparkles} className="h-4 w-4 text-ochre-500" />
                  <Text className="flex-1 text-xs text-ochre-700">
                    La comunidad de BGG recomienda especialmente jugarlo a{' '}
                    <Text className="text-xs font-bold text-ochre-700">{game.bestPlayers.join(' o ')} jugadores</Text>.
                  </Text>
                </View>
              ) : null}

              {game.mechanics.length > 0 ? (
                <View className="gap-2">
                  <Label>Mecánicas</Label>
                  <View className="flex-row flex-wrap gap-1.5">
                    {game.mechanics.map((mechanic) => (
                      <View key={mechanic} className="rounded-lg border border-border bg-canvas px-2.5 py-1">
                        <Text className="text-xs font-semibold text-ink-muted">{mechanic}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {owners && owners.length > 0 ? (
                <View className="gap-2 rounded-xl border border-border bg-canvas/60 p-3.5">
                  <Label>Disponible en el grupo</Label>
                  <OwnerAvatarStack owners={owners} size="md" />
                </View>
              ) : null}

              {onUpdateNotes ? (
                <View className="gap-2 rounded-xl border border-border bg-canvas/60 p-3.5">
                  <View className="flex-row items-center justify-between">
                    <Label>Notas personales</Label>
                    {notesSaved ? (
                      <View className="flex-row items-center gap-1">
                        <Icon icon={Check} className="h-3 w-3 text-forest-700" />
                        <Text className="text-[11px] font-bold text-forest-700">Guardado</Text>
                      </View>
                    ) : null}
                  </View>
                  <Input
                    multiline
                    numberOfLines={3}
                    value={draftNotes}
                    onChangeText={setDraftNotes}
                    onBlur={handleSaveNotes}
                    placeholder="Ej. Cartas enfundadas, tengo la expansión..."
                    className="min-h-20 rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  />
                </View>
              ) : notes ? (
                <View className="gap-1.5 rounded-xl border border-border bg-canvas/60 p-3.5">
                  <Label>Notas personales</Label>
                  <Text className="text-sm leading-relaxed text-ink-muted">{notes}</Text>
                </View>
              ) : null}

              {onRemove ? (
                <View className="border-t border-border/80 pt-2">
                  {confirmingRemove ? (
                    <View className="gap-3 rounded-xl border border-terracotta-200 bg-terracotta-50/90 p-3.5">
                      <View className="gap-1">
                        <Text className="text-xs font-bold text-terracotta-700">¿Quitar “{game.name}” de tu ludoteca?</Text>
                        <Text className="text-xs text-terracotta-700/85">
                          Se eliminará de tu colección personal (podés volver a agregarlo más adelante desde BGG).
                        </Text>
                      </View>
                      <View className="flex-row items-center justify-end gap-2">
                        <Press
                          disabled={removing}
                          onPress={() => setConfirmingRemove(false)}
                          className="min-h-9 items-center justify-center rounded-lg border border-border bg-surface px-3"
                        >
                          <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
                        </Press>
                        <Press
                          disabled={removing}
                          onPress={async () => {
                            setRemoving(true);
                            try {
                              await onRemove(game.id);
                            } finally {
                              setRemoving(false);
                            }
                          }}
                          className="min-h-9 flex-row items-center gap-1.5 rounded-lg bg-fill-terracotta px-3.5"
                        >
                          {removing ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={Trash2} className="h-3.5 w-3.5 text-white" />}
                          <Text className="text-xs font-bold text-white">Sí, quitar</Text>
                        </Press>
                      </View>
                    </View>
                  ) : (
                    <Press
                      onPress={() => setConfirmingRemove(true)}
                      className="min-h-10 w-full flex-row items-center justify-center gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50/60 px-3.5"
                    >
                      <Icon icon={Trash2} className="h-3.5 w-3.5 text-terracotta-700" />
                      <Text className="text-xs font-bold text-terracotta-700">Quitar de mi ludoteca</Text>
                    </Press>
                  )}
                </View>
              ) : null}
            </ScrollView>

            <View className="flex-row items-center gap-2.5 border-t border-border bg-surface px-4 pt-4" style={{ paddingBottom: Math.max(16, insets.bottom + 8) }}>
              {onPropose ? (
                <Press
                  onPress={() => onPropose(game)}
                  disabled={isProposed || proposeDisabled}
                  className={cx(
                    'min-h-11 flex-1 flex-row items-center justify-center gap-2 rounded-xl px-4',
                    isProposed ? 'border border-forest-200 bg-forest-50' : proposeDisabled ? 'border border-border bg-canvas-subtle' : 'bg-fill-forest shadow-xs',
                  )}
                >
                  <Icon
                    icon={isProposed ? Check : proposeDisabled ? Lock : Plus}
                    className={cx('h-4 w-4', isProposed ? 'text-forest-700' : proposeDisabled ? 'text-ink-muted' : 'text-white')}
                  />
                  <Text
                    className={cx('shrink text-sm font-bold', isProposed ? 'text-forest-700' : proposeDisabled ? 'text-ink-muted' : 'text-white')}
                    numberOfLines={1}
                  >
                    {isProposed ? 'Ya propuesto en la juntada' : (proposeLabel ?? 'Proponer en una juntada')}
                  </Text>
                </Press>
              ) : null}
              <Press
                accessibilityRole="link"
                accessibilityLabel="Ver ficha en BoardGameGeek"
                onPress={() => void WebBrowser.openBrowserAsync(`https://boardgamegeek.com/boardgame/${game.bggId}`)}
                className={cx('min-h-11 flex-row items-center justify-center gap-1.5 rounded-xl border border-border bg-canvas px-3.5', !onPropose && 'flex-1')}
              >
                <Text className="text-sm font-semibold text-ink">BGG</Text>
                <Icon icon={ExternalLink} className="h-3.5 w-3.5 text-ink" />
              </Press>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}
