import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import {
  AlertCircle,
  CalendarDays,
  Check,
  Clock,
  CloudUpload,
  Crown,
  Dices,
  Flame,
  Ghost,
  Pencil,
  Plus,
  RefreshCw,
  Trophy,
  Users,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Page } from '@/components/layout/Page';
import { ErrorNotice } from '@/components/ui/Notice';
import { OwnerAvatarStack } from '@/components/ui/OwnerAvatarStack';
import { PageLoadingSkeleton, SkeletonBlock } from '@/components/ui/PageLoadingSkeleton';
import { Select } from '@/components/ui/Select';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAuth } from '@/context/auth';
import { ApiError } from '@/core/api/client';
import { mapUserSummary } from '@/core/api/mappers';
import { useAppState } from '@/core/context/AppStateContext';
import type { Game } from '@/core/types/domain';
import { formatShortDate } from '@/core/utils/formatDate';
import { useOutbox, type OutboxItem } from '@/lib/offline/outbox';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

type FeedScope = 'group' | 'personal' | 'all';
type PendingPlay = OutboxItem & { op: Extract<OutboxItem['op'], { kind: 'playLog.create' }> };

const FEED_SCOPE_STORAGE_KEY = 'aquejugamos:history-feed-scope';

const FEED_SCOPE_OPTIONS: { value: FeedScope; label: string }[] = [
  { value: 'group', label: 'Este grupo' },
  { value: 'personal', label: 'Personales' },
  { value: 'all', label: 'Todas' },
];

function Cover({ uri, name }: { uri: string | null | undefined; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <View className="aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-xl bg-canvas-subtle">
      {uri && !failed ? (
        <Image
          source={{ uri }}
          accessibilityLabel={`Portada de ${name}`}
          contentFit="cover"
          cachePolicy="disk"
          onError={() => setFailed(true)}
          className="h-full w-full"
        />
      ) : (
        <Icon icon={Dices} className="h-8 w-8 text-ink-subtle/70" />
      )}
    </View>
  );
}

function CardTitle({ icon, iconClass, children }: { icon: typeof Flame; iconClass: string; children: string }) {
  return (
    <View className="flex-row items-center gap-2">
      <Icon icon={icon} className={cx('h-4 w-4', iconClass)} />
      <Text className="text-xs font-bold text-ink-subtle">{children}</Text>
    </View>
  );
}

/** Partida registrada sin conexión que todavía no llegó al servidor. */
function PendingPlayCard({ item }: { item: PendingPlay }) {
  const { preview, input } = item.op;
  const failed = item.status === 'failed';
  return (
    <View className="gap-3 rounded-2xl border border-dashed border-ochre-500/50 bg-ochre-50/60 p-4">
      <View className="flex-row items-center gap-3">
        <View className="h-12 w-16 overflow-hidden rounded-lg bg-canvas-subtle">
          {preview.thumbnailUrl ? (
            <Image source={{ uri: preview.thumbnailUrl }} contentFit="cover" className="h-full w-full" />
          ) : null}
        </View>
        <View className="flex-1">
          <View className="flex-row items-center gap-1.5">
            <Icon icon={CloudUpload} className={cx('h-3.5 w-3.5', failed ? 'text-terracotta-700' : 'text-ochre-700')} />
            <Text className={cx('text-xs font-bold', failed ? 'text-terracotta-700' : 'text-ochre-700')}>
              {failed ? 'No se pudo enviar (revisalo en tu perfil)' : 'Pendiente de envío'}
            </Text>
          </View>
          <Text className="font-display text-lg font-semibold text-ink">{preview.gameName}</Text>
        </View>
      </View>
      <Text className="text-xs text-ink-subtle">
        {formatShortDate(input.playedAt)}
        {preview.groupName ? ` · ${preview.groupName}` : ''}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {preview.players.map((p, i) => (
          <View
            key={`${p.displayName}-${i}`}
            className={cx(
              'flex-row items-center gap-2 rounded-xl border px-2.5 py-1.5',
              p.isWinner ? 'border-ochre-500/40 bg-ochre-50/70' : 'border-border bg-canvas/60',
            )}
          >
            <Text className={cx('text-xs', p.isWinner ? 'font-bold text-ink' : 'text-ink-muted')}>{p.displayName}</Text>
            {p.score !== null ? (
              <View className="rounded-md border border-border/70 bg-surface px-1.5 py-0.5">
                <Text className="text-[11px] font-extrabold text-ink">{p.score}</Text>
              </View>
            ) : null}
            {p.isWinner ? <Icon icon={Crown} className="h-3.5 w-3.5 text-ochre-500" /> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

export function HistoryScreen() {
  const { isAuthenticated, backendUser } = useAuth();
  const {
    isBootstrapping,
    isPlayLogsLoaded,
    isPlayLogsLoading,
    playLogsError,
    isGroupStatsLoading,
    groupStatsError,
    activeGroup,
    groupStats,
    groupStatsGroupId,
    groups,
    playLogs,
    sessions,
    ensurePlayLogsLoaded,
    ensureGroupStatsLoaded,
    openLogPlayModal,
    canManagePlayLog,
    proposeGame,
  } = useAppState();
  const { items: outboxItems } = useOutbox();
  const pendingPlays = outboxItems.filter((i): i is PendingPlay => i.op.kind === 'playLog.create');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !backendUser) return;
    void ensurePlayLogsLoaded();
  }, [isAuthenticated, backendUser, ensurePlayLogsLoaded]);

  const [viewSelection, setViewSelection] = useState<{ activeGroupId: string | null; groupId: string } | null>(null);
  if (viewSelection && viewSelection.activeGroupId !== (activeGroup?.id ?? null)) {
    setViewSelection(null);
  }
  const viewedGroup =
    (viewSelection && viewSelection.activeGroupId === (activeGroup?.id ?? null)
      ? groups.find((g) => g.id === viewSelection.groupId)
      : undefined) ?? activeGroup;
  const isViewingOtherGroup = !!viewedGroup && !!activeGroup && viewedGroup.id !== activeGroup.id;

  useEffect(() => {
    if (!isAuthenticated || !backendUser) return;
    void ensureGroupStatsLoaded(viewedGroup?.id ?? null);
  }, [isAuthenticated, backendUser, viewedGroup?.id, ensureGroupStatsLoaded]);

  const statsMatchView = !!viewedGroup && groupStatsGroupId === viewedGroup.id;
  const viewedGroupStats = statsMatchView ? groupStats : null;
  const viewedGroupStatsError = statsMatchView ? groupStatsError : null;

  const [proposedFeedbackId, setProposedFeedbackId] = useState<string | null>(null);
  const [proposingShameGameId, setProposingShameGameId] = useState<string | null>(null);
  const [shameActionError, setShameActionError] = useState<string | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
  }, []);

  const [storedFeedScope, setStoredFeedScope] = useState<FeedScope | null>(null);
  useEffect(() => {
    void AsyncStorage.getItem(FEED_SCOPE_STORAGE_KEY)
      .then((raw) => {
        if (raw === 'group' || raw === 'personal' || raw === 'all') setStoredFeedScope(raw);
      })
      .catch(() => undefined);
  }, []);
  const feedScope: FeedScope = viewedGroup ? (storedFeedScope ?? 'group') : 'all';
  const changeFeedScope = (next: FeedScope) => {
    setStoredFeedScope(next);
    void AsyncStorage.setItem(FEED_SCOPE_STORAGE_KEY, next).catch(() => undefined);
  };

  const visiblePlayLogs = useMemo(() => {
    if (feedScope === 'group' && viewedGroup) return playLogs.filter((l) => l.groupId === viewedGroup.id);
    if (feedScope === 'personal') return playLogs.filter((l) => l.groupId === null);
    return playLogs;
  }, [playLogs, viewedGroup, feedScope]);

  const groupNameById = useMemo(() => new Map(groups.map((g) => [g.id, g.name])), [groups]);

  const activeVotingSession = viewedGroup
    ? (sessions.find((s) => s.groupId === viewedGroup.id && s.status === 'voting') ?? sessions.find((s) => s.groupId === viewedGroup.id))
    : sessions[0];

  const totalHours = viewedGroupStats
    ? Math.round((viewedGroupStats.totalDurationMinutes / 60) * 10) / 10
    : Math.round((visiblePlayLogs.reduce((acc, l) => acc + l.durationMinutes, 0) / 60) * 10) / 10;

  const handleProposeShameGame = async (gameId: string, gameName: string) => {
    if (!activeVotingSession || proposingShameGameId) return;
    setProposingShameGameId(gameId);
    setShameActionError(null);
    const minimalGame: Game = {
      id: gameId,
      bggId: 0,
      name: gameName,
      yearPublished: 0,
      imageUrl: '',
      thumbnailUrl: '',
      minPlayers: 1,
      maxPlayers: 4,
      bestPlayers: [],
      playingTimeMinutes: 45,
      weight: 0,
      bggRating: 0,
      isExpansion: false,
      mechanics: [],
    };
    try {
      await proposeGame(activeVotingSession.id, minimalGame, '¡Salgamos de la pila de la vergüenza!');
      setProposedFeedbackId(gameId);
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      feedbackTimer.current = setTimeout(() => setProposedFeedbackId(null), 2500);
    } catch (err) {
      setShameActionError(err instanceof ApiError ? err.message : 'No se pudo proponer el juego en la juntada.');
    } finally {
      setProposingShameGameId(null);
    }
  };

  return (
    <View className="flex-1 bg-canvas">
      <Page
        className="gap-8"
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void Promise.all([ensurePlayLogsLoaded(true), ensureGroupStatsLoaded(viewedGroup?.id ?? null, true)]).finally(() =>
            setRefreshing(false),
          );
        }}
      >
        <View className="gap-4">
          <View className="gap-2">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="text-xs font-bold text-ink-subtle">Mostrando</Text>
              {viewedGroup && groups.length > 1 ? (
                <Select
                  title="Grupo a mostrar"
                  accessibilityLabel="Grupo a mostrar"
                  value={viewedGroup.id}
                  onChange={(groupId) => setViewSelection({ activeGroupId: activeGroup?.id ?? null, groupId })}
                  options={groups.map((g) => ({ value: g.id, label: `${g.name}${g.id === activeGroup?.id ? ' · activo' : ''}` }))}
                  className="min-h-9 rounded-xl border border-border bg-surface px-2.5"
                  textClassName="text-xs font-bold text-ink"
                />
              ) : viewedGroup ? (
                <View className="rounded-full border border-border bg-surface px-2.5 py-1">
                  <Text className="text-xs font-bold text-ink">{viewedGroup.name}</Text>
                </View>
              ) : (
                <View className="rounded-full border border-border bg-surface px-2.5 py-1">
                  <Text className="text-xs font-bold text-ink-muted">Historial personal</Text>
                </View>
              )}
              {viewedGroup ? (
                <OwnerAvatarStack
                  owners={viewedGroup.members.filter((m) => !m.archived).map((m) => m.user)}
                  maxVisible={5}
                  size="sm"
                  showNames={false}
                />
              ) : null}
            </View>
            {isViewingOtherGroup && activeGroup ? (
              <Text className="text-xs text-ink-muted">
                Tu grupo activo sigue siendo <Text className="text-xs font-bold text-ink">{activeGroup.name}</Text>.{' '}
                <Text onPress={() => setViewSelection(null)} accessibilityRole="button" className="text-xs font-bold text-forest-600">
                  Volver a verlo
                </Text>
              </Text>
            ) : null}
            <Text accessibilityRole="header" className="font-display text-3xl font-semibold tracking-tight text-ink">
              Historial & Estadísticas
            </Text>
            <Text className="text-sm text-ink-muted">
              {viewedGroup ? (
                <>
                  Partidas, victorias y juegos sin estrenar de <Text className="text-sm font-bold text-ink">{viewedGroup.name}</Text>.
                </>
              ) : (
                'Registro de tus partidas, tabla de victorias y juegos que todavía esperan su estreno en mesa.'
              )}
            </Text>
          </View>
          <Press
            onPress={() => openLogPlayModal(viewedGroup ? { defaultGroupId: viewedGroup.id } : undefined)}
            className="min-h-11 flex-row items-center gap-2 self-start rounded-xl bg-fill-terracotta px-4 shadow-xs"
          >
            <Icon icon={Plus} className="h-4.5 w-4.5 text-white" />
            <Text className="text-sm font-bold text-white">Registrar partida</Text>
          </Press>
        </View>

        {isBootstrapping || (isPlayLogsLoading && playLogs.length === 0 && pendingPlays.length === 0) ? (
          <PageLoadingSkeleton variant="history" />
        ) : (
          <>
            {shameActionError ? <ErrorNotice message={shameActionError} onDismiss={() => setShameActionError(null)} /> : null}

            {!viewedGroup ? (
              <View className="gap-3 rounded-2xl border border-border bg-surface p-5">
                <View className="flex-row items-center gap-3">
                  <View className="h-10 w-10 items-center justify-center rounded-xl bg-forest-50">
                    <Icon icon={Users} className="h-5 w-5 text-forest-700" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-bold text-ink">Creá o unite a un grupo para ver estadísticas grupales</Text>
                    <Text className="text-xs text-ink-muted">Tabla de victorias, juegos más jugados y pila de la vergüenza del grupo.</Text>
                  </View>
                </View>
                <Press onPress={() => router.navigate('/grupos')} className="min-h-10 justify-center self-start rounded-xl bg-fill-forest px-4">
                  <Text className="text-xs font-bold text-white">Ir a Mis Grupos</Text>
                </Press>
              </View>
            ) : viewedGroupStatsError && !viewedGroupStats ? (
              <View accessibilityRole="alert" className="gap-3 rounded-2xl border border-terracotta-200 bg-terracotta-50 px-4 py-3.5">
                <View className="flex-row items-center gap-2">
                  <Icon icon={AlertCircle} className="h-4 w-4 text-terracotta-700" />
                  <Text className="flex-1 text-xs font-semibold text-terracotta-700">{viewedGroupStatsError}</Text>
                </View>
                <Press
                  onPress={() => void ensureGroupStatsLoaded(viewedGroup.id, true)}
                  className="min-h-8 flex-row items-center gap-1.5 self-start rounded-lg bg-fill-terracotta px-3"
                >
                  <Icon icon={RefreshCw} className="h-3.5 w-3.5 text-white" />
                  <Text className="text-xs font-bold text-white">Reintentar</Text>
                </Press>
              </View>
            ) : (statsMatchView && isGroupStatsLoading) || !viewedGroupStats ? (
              <View className="gap-4" accessibilityState={{ busy: true }}>
                {[0, 1, 2].map((idx) => (
                  <View key={idx} className="h-52 gap-3 rounded-2xl border border-border bg-surface p-5">
                    <SkeletonBlock className="h-4 w-28" />
                    <SkeletonBlock className="h-8 w-full" />
                    <SkeletonBlock className="h-8 w-5/6" />
                  </View>
                ))}
              </View>
            ) : (
              <View className="gap-4">
                <View className="gap-4 rounded-2xl border border-border bg-surface p-5 shadow-sm">
                  <View className="flex-row items-center justify-between">
                    <CardTitle icon={Flame} iconClass="text-terracotta-500">
                      Más jugados
                    </CardTitle>
                    <View className="rounded-full bg-canvas-subtle px-2.5 py-0.5">
                      <Text className="text-[11px] font-bold text-ink-muted">
                        {viewedGroupStats.totalPlays} partidas · {totalHours} h
                      </Text>
                    </View>
                  </View>
                  {viewedGroupStats.mostPlayedGames.length === 0 ? (
                    <Text className="py-4 text-xs text-ink-subtle">Registrá la primera partida del grupo para ver el ranking.</Text>
                  ) : (
                    <View className="gap-2.5">
                      {viewedGroupStats.mostPlayedGames.slice(0, 4).map((entry) => {
                        const maxCount = viewedGroupStats.mostPlayedGames[0]?.playCount ?? 1;
                        const pct = Math.round((entry.playCount / maxCount) * 100);
                        return (
                          <View key={entry.game.id} className="gap-1">
                            <View className="flex-row items-center justify-between gap-2">
                              <Text numberOfLines={1} className="flex-1 text-xs font-bold text-ink">
                                {entry.game.name}
                              </Text>
                              <Text className="text-xs font-extrabold text-forest-700">
                                {entry.playCount} {entry.playCount === 1 ? 'vez' : 'veces'}
                              </Text>
                            </View>
                            <View className="h-1.5 w-full overflow-hidden rounded-full bg-canvas-subtle">
                              <View className="h-full rounded-full bg-forest-500" style={{ width: `${pct}%` }} />
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>

                <View className="gap-4 rounded-2xl border border-border bg-surface p-5 shadow-sm">
                  <View className="flex-row items-center justify-between">
                    <CardTitle icon={Trophy} iconClass="text-ochre-500">
                      Tabla de victorias
                    </CardTitle>
                    <Text className="text-[11px] font-medium text-ink-subtle">
                      {viewedGroup.members.filter((m) => !m.archived).length} miembros
                    </Text>
                  </View>
                  <View className="gap-2">
                    {viewedGroupStats.winLeaderboard.map((row, idx) => {
                      const mappedUser = mapUserSummary(row.user);
                      return (
                        <View key={mappedUser.id} className="flex-row items-center justify-between gap-2 rounded-xl bg-canvas/60 px-2.5 py-2">
                          <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
                            <Text className="w-4 text-center text-xs font-bold text-ink-subtle">{idx + 1}</Text>
                            <UserAvatar user={mappedUser} className="h-7 w-7" textClassName="text-[11px]" />
                            <View className="min-w-0 flex-1">
                              <Text numberOfLines={1} className="text-xs font-bold text-ink">
                                {mappedUser.displayName}
                              </Text>
                              <Text className="text-[10px] text-ink-subtle">
                                {row.playedCount} jugadas · {row.winRate}% win rate
                              </Text>
                            </View>
                          </View>
                          <View className="flex-row items-center gap-1 rounded-full border border-ochre-100 bg-ochre-50 px-2.5 py-0.5">
                            <Icon icon={Crown} className="h-3 w-3 text-ochre-500" />
                            <Text className="text-xs font-bold text-ochre-700">{row.winsCount}</Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>

                <View className="gap-4 rounded-2xl border border-border bg-surface p-5 shadow-sm">
                  <View className="flex-row items-center justify-between">
                    <CardTitle icon={Ghost} iconClass="text-forest-600">
                      Pila de la vergüenza
                    </CardTitle>
                    <View className="rounded-full bg-terracotta-50 px-2.5 py-0.5">
                      <Text className="text-[11px] font-bold text-terracotta-700">
                        {viewedGroupStats.shelfOfShameTotalCount ?? viewedGroupStats.shelfOfShame.length} sin estrenar
                      </Text>
                    </View>
                  </View>
                  {viewedGroupStats.shelfOfShame.length === 0 ? (
                    <Text className="py-4 text-xs text-ink-subtle">
                      ¡No hay juegos pendientes sin estrenar en este grupo (o falta sincronizar ludotecas)!
                    </Text>
                  ) : (
                    <View className="gap-2">
                      {viewedGroupStats.shelfOfShame.slice(0, 8).map((entry) => {
                        const owners = entry.owners.map(mapUserSummary);
                        const alreadyProposed = activeVotingSession?.proposals.some((p) => p.game.id === entry.game.id) ?? false;
                        const justProposed = proposedFeedbackId === entry.game.id;
                        const busy = proposingShameGameId === entry.game.id;
                        const done = alreadyProposed || justProposed;
                        return (
                          <View key={entry.game.id} className="flex-row items-center justify-between gap-2 rounded-xl border border-border/70 bg-canvas/50 p-2">
                            <View className="min-w-0 flex-1">
                              <Text numberOfLines={1} className="text-xs font-bold text-ink">
                                {entry.game.name}
                              </Text>
                              <View className="mt-1">
                                <OwnerAvatarStack owners={owners} size="sm" maxVisible={2} prefix="" />
                              </View>
                            </View>
                            {activeVotingSession ? (
                              <Press
                                disabled={alreadyProposed || busy}
                                onPress={() => void handleProposeShameGame(entry.game.id, entry.game.name)}
                                className={cx(
                                  'min-h-8 flex-row items-center gap-1 rounded-lg px-2.5',
                                  done ? 'border border-forest-200 bg-forest-50' : 'bg-fill-forest',
                                )}
                              >
                                {busy ? (
                                  <Spinner className="h-3 w-3 text-white" />
                                ) : (
                                  <Icon icon={done ? Check : Plus} className={cx('h-3 w-3', done ? 'text-forest-700' : 'text-white')} />
                                )}
                                <Text className={cx('text-[11px] font-bold', done ? 'text-forest-700' : 'text-white')}>
                                  {busy ? 'Proponiendo' : done ? 'Propuesto' : 'Proponer'}
                                </Text>
                              </Press>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              </View>
            )}

            {playLogsError && visiblePlayLogs.length === 0 ? (
              <View accessibilityRole="alert" className="gap-3 rounded-2xl border border-terracotta-200 bg-terracotta-50 px-4 py-3.5">
                <View className="flex-row items-center gap-2">
                  <Icon icon={AlertCircle} className="h-4 w-4 text-terracotta-700" />
                  <Text className="flex-1 text-xs font-semibold text-terracotta-700">{playLogsError}</Text>
                </View>
                <Press
                  onPress={() => void ensurePlayLogsLoaded(true)}
                  className="min-h-8 flex-row items-center gap-1.5 self-start rounded-lg bg-fill-terracotta px-3"
                >
                  <Icon icon={RefreshCw} className="h-3.5 w-3.5 text-white" />
                  <Text className="text-xs font-bold text-white">Reintentar</Text>
                </Press>
              </View>
            ) : null}

            <View className="gap-4">
              <View className="gap-2">
                <View className="flex-row flex-wrap items-center justify-between gap-2">
                  <Text className="text-xs font-bold text-ink-subtle">Feed de partidas jugadas ({visiblePlayLogs.length})</Text>
                  {activeVotingSession ? (
                    <Press
                      onPress={() => router.push({ pathname: '/juntada/[id]', params: { id: activeVotingSession.id } })}
                      hitSlop={8}
                    >
                      <Text className="text-xs font-bold text-forest-600">Ver próxima juntada →</Text>
                    </Press>
                  ) : null}
                </View>
                {viewedGroup ? (
                  <View accessibilityLabel="Filtrar partidas" className="w-full flex-row rounded-xl border border-border bg-surface p-0.5">
                    {FEED_SCOPE_OPTIONS.map((option) => {
                      const selected = feedScope === option.value;
                      return (
                        <Press
                          key={option.value}
                          haptic
                          onPress={() => changeFeedScope(option.value)}
                          accessibilityState={{ selected }}
                          className={cx('min-h-9 flex-1 items-center justify-center rounded-lg px-3', selected && 'bg-fill-forest')}
                        >
                          <Text className={cx('text-xs font-bold', selected ? 'text-white' : 'text-ink-muted')}>{option.label}</Text>
                        </Press>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              <View className="gap-3.5">
                {pendingPlays.map((item) => (
                  <PendingPlayCard key={item.id} item={item} />
                ))}
                {visiblePlayLogs.map((log) => {
                  const winners = log.players.filter((p) => p.isWinner);
                  return (
                    <View key={log.id} className="gap-4 rounded-2xl border border-border bg-surface p-4 shadow-sm">
                      <Cover uri={log.game.imageUrl || log.game.thumbnailUrl} name={log.game.name} />
                      <View className="gap-3">
                        <View className="gap-2">
                          <View className="flex-row flex-wrap items-center gap-2">
                            <View className="flex-row items-center gap-1">
                              <Icon icon={CalendarDays} className="h-3.5 w-3.5 text-ink-subtle" />
                              <Text className="text-xs font-semibold text-ink-subtle">{formatShortDate(log.playedAt)}</Text>
                            </View>
                            <View className="flex-row items-center gap-1">
                              <Icon icon={Clock} className="h-3.5 w-3.5 text-ink-subtle" />
                              <Text className="text-xs text-ink-subtle">{log.durationMinutes} min</Text>
                            </View>
                            {log.sessionTitle ? (
                              <View className="rounded-full border border-forest-100 bg-forest-50 px-2 py-0.5">
                                <Text className="text-[11px] font-bold text-forest-700">{log.sessionTitle}</Text>
                              </View>
                            ) : null}
                            {feedScope === 'all' ? (
                              <View className="rounded-full border border-border bg-canvas-subtle px-2 py-0.5">
                                <Text className="text-[11px] font-bold text-ink-muted">
                                  {log.groupId ? (groupNameById.get(log.groupId) ?? 'Otro grupo') : 'Personal'}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <View className="flex-row flex-wrap items-start justify-between gap-2">
                            <Text className="mt-1 flex-1 font-display text-xl font-semibold text-ink">{log.game.name}</Text>
                            {canManagePlayLog(log) ? (
                              <Press
                                onPress={() => openLogPlayModal({ editLog: log })}
                                accessibilityLabel={`Editar partida de ${log.game.name}`}
                                className="min-h-9 flex-row items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5"
                              >
                                <Icon icon={Pencil} className="h-3.5 w-3.5 text-ink-muted" />
                                <Text className="text-xs font-bold text-ink-muted">Editar</Text>
                              </Press>
                            ) : null}
                          </View>
                          {winners.length > 0 ? (
                            <View className="flex-row items-center gap-1.5 self-start rounded-full border border-ochre-100 bg-ochre-50 px-3 py-1">
                              <Icon icon={Crown} className="h-3.5 w-3.5 text-ochre-500" />
                              <Text className="text-xs font-bold text-ochre-700">{winners.map((w) => w.user.displayName).join(' & ')}</Text>
                            </View>
                          ) : null}
                        </View>

                        <View className="flex-row flex-wrap gap-2">
                          {log.players.map((entry) => (
                            <View
                              key={entry.user.id}
                              className={cx(
                                'flex-row items-center gap-2 rounded-xl border px-2.5 py-1.5',
                                entry.isWinner ? 'border-ochre-500/40 bg-ochre-50/70' : 'border-border bg-canvas/60',
                              )}
                            >
                              <UserAvatar user={entry.user} className="h-5 w-5" textClassName="text-[9px]" />
                              <Text className={cx('text-xs', entry.isWinner ? 'font-bold text-ink' : 'text-ink-muted')}>
                                {entry.user.displayName}
                              </Text>
                              {entry.score !== undefined ? (
                                <View className="rounded-md border border-border/70 bg-surface px-1.5 py-0.5">
                                  <Text className="text-[11px] font-extrabold text-ink">{entry.score}</Text>
                                </View>
                              ) : null}
                              {entry.isWinner ? <Icon icon={Crown} className="h-3.5 w-3.5 text-ochre-500" /> : null}
                            </View>
                          ))}
                        </View>

                        {log.notes ? (
                          <View className="border-l-2 border-forest-200 pl-3">
                            <Text className="text-xs italic text-ink-muted">“{log.notes}”</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>

              {(isPlayLogsLoading || (!isPlayLogsLoaded && !playLogsError)) && visiblePlayLogs.length === 0 ? (
                <View className="rounded-2xl border border-border bg-surface/70 p-8">
                  <Text className="text-center text-sm font-medium text-ink-muted">Cargando historial de partidas…</Text>
                </View>
              ) : null}

              {!playLogsError && !isPlayLogsLoading && isPlayLogsLoaded && visiblePlayLogs.length === 0 && pendingPlays.length === 0 ? (
                <View className="items-center gap-2 rounded-2xl border border-dashed border-border-strong bg-surface/70 p-10">
                  <Icon icon={Dices} className="h-8 w-8 text-ink-subtle" />
                  <Text className="text-center font-display text-lg font-semibold text-ink">
                    {feedScope === 'personal' ? 'Todavía no registraste partidas personales' : 'Aún no hay partidas registradas'}
                  </Text>
                  <Text className="text-center text-sm text-ink-muted">
                    Tocá <Text className="text-sm font-bold text-ink-muted">Registrar partida</Text> cuando terminen su próxima mesa.
                  </Text>
                </View>
              ) : null}
            </View>
          </>
        )}
      </Page>
    </View>
  );
}
