import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { setFlashNotice, useFlashNotice } from '@/lib/flashNotice';
import {
  ArrowLeft,
  RefreshCw,
  Ban,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Dices,
  FastForward,
  History,
  Library,
  Link2,
  Lock,
  MapPin,
  MessageSquareQuote,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  ThumbsUp,
  Trash2,
  Trophy,
  Unlock,
  Users,
  Vote,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { GameCard } from '@/components/game/GameCard';
import { GameDetailDrawer } from '@/components/game/GameDetailDrawer';
import { Page } from '@/components/layout/Page';
import { CancelOrDeleteSessionSheet } from '@/components/sessions/CancelOrDeleteSessionSheet';
import { EditSessionSheet } from '@/components/sessions/EditSessionSheet';
import { FilterChipBar } from '@/components/ui/FilterChipBar';
import { LanguageBadge } from '@/components/ui/LanguageBadge';
import { ErrorNotice } from '@/components/ui/Notice';
import { OwnerAvatarStack } from '@/components/ui/OwnerAvatarStack';
import { PageLoadingSkeleton } from '@/components/ui/PageLoadingSkeleton';
import { PlayerCountBadge } from '@/components/ui/PlayerCountBadge';
import { Sheet } from '@/components/ui/Sheet';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { WeightIndicator } from '@/components/ui/WeightIndicator';
import { useAuth } from '@/context/auth';
import { ApiError } from '@/core/api/client';
import { applyOptimisticRsvp, applyOptimisticVote } from '@/core/api/mappers';
import { useAppState } from '@/core/context/AppStateContext';
import type { Game, GameFilterState, GameSession, RsvpStatus, SessionGameItem, SessionProposal } from '@/core/types/domain';
import { DEFAULT_GAME_FILTERS, filterGames } from '@/core/utils/filterGames';
import { formatSessionDate } from '@/core/utils/formatDate';
import { getSessionShareUrl, RECURRENCE_LABEL } from '@/core/utils/recurrence';
import { cx, splitTextClasses } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';
import { SESSION_STATUS_META } from './SessionsHubScreen';

type ActiveTab = 'proposals' | 'pool';

const RSVP_OPTIONS: { id: RsvpStatus; label: string; activeBox: string }[] = [
  { id: 'going', label: 'Voy', activeBox: 'bg-fill-forest border-forest-600' },
  { id: 'maybe', label: 'Tal vez', activeBox: 'bg-fill-ochre border-ochre-500' },
  { id: 'not_going', label: 'No voy', activeBox: 'bg-fill-ink border-ink' },
];

/** En la web es un ring de color alrededor del avatar; acá un borde. */
const RSVP_RING: Record<RsvpStatus, string> = {
  going: 'border-2 border-forest-500',
  maybe: 'border-2 border-ochre-500',
  not_going: 'border-2 border-border-strong opacity-45',
};

/** El pool puede traer cientos de juegos: se muestran de a tandas. */
const POOL_PAGE = 30;

function Pill({ className, icon, children, textClass = 'text-[11px] font-semibold' }: { className: string; icon?: typeof Vote; children: string; textClass?: string }) {
  const { box, text } = splitTextClasses(className);
  return (
    <View className={cx('flex-row items-center gap-1 rounded-full border px-2 py-0.5', box)}>
      {icon ? <Icon icon={icon} className={cx('h-3 w-3', text)} /> : null}
      <Text className={cx(textClass, text)}>{children}</Text>
    </View>
  );
}

function SmallButton({
  icon,
  label,
  onPress,
  disabled,
  className = 'border border-border bg-surface',
  textClass = 'text-xs font-semibold text-ink',
  iconClass,
  accessibilityLabel,
  busy,
}: {
  icon?: typeof Vote;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  className?: string;
  textClass?: string;
  iconClass?: string;
  accessibilityLabel?: string;
  busy?: boolean;
}) {
  const color = textClass.split(/\s+/).find((c) => /^text-(ink|forest|terracotta|ochre|teal|white)/.test(c)) ?? 'text-ink';
  return (
    <Press
      disabled={disabled}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      className={cx('min-h-9 flex-row items-center gap-1.5 rounded-xl px-3', className)}
    >
      {busy ? <Spinner className={cx('h-3.5 w-3.5', color)} /> : icon ? <Icon icon={icon} className={cx('h-3.5 w-3.5', iconClass ?? color)} /> : null}
      <Text className={textClass}>{label}</Text>
    </Press>
  );
}

function ScoreChip({ score, unit, large }: { score: number; unit: string; large?: boolean }) {
  return (
    <View className={cx('flex-row items-baseline gap-1 rounded-xl', large ? 'bg-canvas-subtle px-3 py-1' : 'border border-forest-200/80 bg-forest-50 px-2.5 py-0.5')}>
      <Text className={large ? 'text-lg font-extrabold text-ink' : 'text-sm font-extrabold text-forest-800'}>{score}</Text>
      <Text className={large ? 'text-xs font-semibold text-ink-muted' : 'text-[11px] font-semibold text-forest-700'}>{unit}</Text>
    </View>
  );
}

function GameMeta({ game, targetPlayers }: { game: Game; targetPlayers: number }) {
  return (
    <View className="flex-row flex-wrap items-center gap-1.5">
      <PlayerCountBadge minPlayers={game.minPlayers} maxPlayers={game.maxPlayers} bestPlayers={game.bestPlayers} targetPlayers={targetPlayers} />
      <View className="flex-row items-center gap-1 rounded-full border border-border bg-canvas-subtle px-2 py-0.5">
        <Icon icon={Clock} className="h-3 w-3 text-ink-muted opacity-75" />
        <Text className="text-[11px] font-semibold text-ink-muted">{game.playingTimeMinutes} min</Text>
      </View>
      <WeightIndicator weight={game.weight} />
    </View>
  );
}

function ProposalNote({ note }: { note: string }) {
  return (
    <View className="flex-row items-start gap-2 rounded-xl border border-border/70 bg-canvas px-3 py-2">
      <Icon icon={MessageSquareQuote} className="mt-0.5 h-3.5 w-3.5 text-terracotta-500" />
      <Text className="flex-1 text-xs italic text-ink-muted">“{note}”</Text>
    </View>
  );
}

export function SessionRoomScreen() {
  const params = useLocalSearchParams<{ id: string; invite?: string }>();
  const id = params.id;
  const { isAuthenticated, backendUser, backendSyncStatus } = useAuth();
  const {
    currentUser,
    sessions,
    loadSessionDetail,
    loadSessionPool,
    joinSessionByToken,
    advanceSeries,
    updateSeries,
    updateSession,
    cancelSession,
    reopenSession,
    deleteSession,
    updateRsvp,
    proposeGame,
    removeProposal,
    updateProposalStatus,
    toggleVote,
    toggleSessionLock,
    openLogPlayModal,
  } = useAppState();

  const [session, setSession] = useState<GameSession | null>(() => sessions.find((s) => s.id === id) ?? null);
  const [sessionPool, setSessionPool] = useState<SessionGameItem[]>([]);
  const [poolLoading, setPoolLoading] = useState(false);
  const [poolError, setPoolError] = useState<string | null>(null);
  const [poolRetryToken, setPoolRetryToken] = useState(0);
  const [poolLoadedForSignature, setPoolLoadedForSignature] = useState<string | null>(null);
  const [poolVisible, setPoolVisible] = useState(POOL_PAGE);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('proposals');
  const [smartPlayerFilter, setSmartPlayerFilter] = useState(true);
  const [poolFilters, setPoolFilters] = useState<GameFilterState>(DEFAULT_GAME_FILTERS);
  const [selectedGame, setSelectedGame] = useState<Game | null>(null);
  const [proposingGame, setProposingGame] = useState<Game | null>(null);
  const [proposalNote, setProposalNote] = useState('');
  const [proposeError, setProposeError] = useState<string | null>(null);
  const [proposalToRemoveId, setProposalToRemoveId] = useState<string | null>(null);
  const [removingProposal, setRemovingProposal] = useState(false);
  const [removeProposalError, setRemoveProposalError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [editSessionOpen, setEditSessionOpen] = useState(false);
  const [deleteSessionOpen, setDeleteSessionOpen] = useState(false);
  const [advanceConfirmOpen, setAdvanceConfirmOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const voteSeqRef = useRef(0);
  const roomLoadSeqRef = useRef(0);
  const currentRoomIdRef = useRef<string | undefined>(id);
  const voteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const rsvpSeqRef = useRef(0);
  const rsvpQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastConfirmedSessionRef = useRef<GameSession | null>(session);
  const sessionsListRef = useRef<GameSession[]>(sessions);
  sessionsListRef.current = sessions;
  const poolLoadSeqRef = useRef(0);
  const inviteTokenRef = useRef<string | undefined>(params.invite);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  // Con la cuenta guardada en el celu no se espera al servidor: se muestra lo guardado y se actualiza.
  const isAwaitingBackendSync = Boolean(
    isAuthenticated && !backendUser && (backendSyncStatus === 'idle' || backendSyncStatus === 'syncing'),
  );
  const canLoadRoom = Boolean(!isAwaitingBackendSync && backendUser !== null && isAuthenticated);

  const fetchRoomData = useCallback(
    async (force = false) => {
      if (!id || !canLoadRoom) return;
      const loadSeq = ++roomLoadSeqRef.current;
      const isStale = () => loadSeq !== roomLoadSeqRef.current;
      // Si votó o cambió la asistencia mientras cargaba, lo de la pantalla es más nuevo.
      const voteSeqAtStart = voteSeqRef.current;
      const rsvpSeqAtStart = rsvpSeqRef.current;
      const actedMeanwhile = () => voteSeqRef.current !== voteSeqAtStart || rsvpSeqRef.current !== rsvpSeqAtStart;
      setErrorMsg(null);
      try {
        const inviteToken = inviteTokenRef.current;
        let loadedSession: GameSession;
        if (inviteToken) {
          loadedSession = await joinSessionByToken(inviteToken, 'going');
          if (isStale()) return;
          inviteTokenRef.current = undefined;
          router.setParams({ invite: undefined });
        } else {
          const cached = sessionsListRef.current.find((s) => s.id === id);
          const isFreshDetail = Boolean(cached?.isDetailLoaded && cached.detailLoadedAt && Date.now() - cached.detailLoadedAt < 15_000);
          loadedSession =
            cached && isFreshDetail && !force
              ? cached
              : await loadSessionDetail(id, (stored) => {
                  // Lo guardado en el celu aparece al instante; la respuesta nueva lo reemplaza.
                  if (isStale() || lastConfirmedSessionRef.current) return;
                  // Base para deshacer un voto o una asistencia si el servidor los rechaza.
                  lastConfirmedSessionRef.current = stored;
                  setSession(stored);
                  setLoading(false);
                });
        }
        if (isStale()) return;
        if (actedMeanwhile() && !inviteToken) return;
        lastConfirmedSessionRef.current = loadedSession;
        setSession(loadedSession);
      } catch (err) {
        if (isStale()) return;
        // Ya no existe o no hay acceso: "Juntada no encontrada" en lugar de la copia vieja.
        if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
          lastConfirmedSessionRef.current = null;
          setSession(null);
        }
        setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo cargar la sala de la juntada.');
      } finally {
        if (!isStale()) setLoading(false);
      }
    },
    [id, canLoadRoom, joinSessionByToken, loadSessionDetail],
  );

  useFlashNotice(`session:${id}`, setActionNotice);

  useEffect(() => {
    currentRoomIdRef.current = id;
    setSession((prev) => (prev?.id === id ? prev : (sessionsListRef.current.find((s) => s.id === id) ?? null)));
    if (lastConfirmedSessionRef.current?.id !== id) lastConfirmedSessionRef.current = null;
    setSessionPool([]);
    setPoolLoadedForSignature(null);
    setPoolLoading(false);
    setPoolError(null);
    setActiveTab('proposals');
    setErrorMsg(null);
    setCopiedInvite(false);
    setAdvanceConfirmOpen(false);
    setEditSessionOpen(false);
    setDeleteSessionOpen(false);
    setSelectedGame(null);
    setProposingGame(null);
    setProposalToRemoveId(null);
    voteSeqRef.current += 1;
    rsvpSeqRef.current += 1;
    poolLoadSeqRef.current += 1;
  }, [id]);

  useEffect(() => {
    if (!canLoadRoom) return;
    setLoading(true);
    void fetchRoomData();
  }, [canLoadRoom, fetchRoomData]);

  const proposalToRemove = useMemo(
    () => (proposalToRemoveId && session ? (session.proposals.find((p) => p.id === proposalToRemoveId) ?? null) : null),
    [proposalToRemoveId, session],
  );

  const poolMechanics = useMemo(
    () => Array.from(new Set(sessionPool.flatMap((g) => g.mechanics))).sort((a, b) => a.localeCompare(b, 'es')),
    [sessionPool],
  );

  const goingParticipants = useMemo(() => session?.participants.filter((p) => p.rsvp === 'going') ?? [], [session]);
  const confirmedCount = goingParticipants.length;
  const sessionId = session?.id ?? null;

  const goingPoolSignature = useMemo(() => {
    if (!sessionId) return null;
    return `${sessionId}:${goingParticipants
      .map((p) => p.user.id)
      .sort()
      .join(',')}`;
  }, [sessionId, goingParticipants]);

  const isPoolReadyForCurrentAttendees = goingPoolSignature !== null && poolLoadedForSignature === goingPoolSignature;

  useEffect(() => {
    if (activeTab !== 'pool' || !canLoadRoom || !sessionId || !goingPoolSignature || poolLoadedForSignature === goingPoolSignature) return;
    const seq = ++poolLoadSeqRef.current;
    setPoolLoading(true);
    setPoolError(null);
    void (async () => {
      try {
        await rsvpQueueRef.current.catch(() => undefined);
        if (seq !== poolLoadSeqRef.current) return;
        const pool = await loadSessionPool(sessionId, (stored) => {
          // El pool guardado se ve al instante mientras llega el nuevo.
          if (seq !== poolLoadSeqRef.current) return;
          setSessionPool(stored);
          setPoolLoading(false);
        });
        if (seq !== poolLoadSeqRef.current) return;
        setSessionPool(pool);
        setPoolLoadedForSignature(goingPoolSignature);
        setPoolError(null);
      } catch (err) {
        if (seq !== poolLoadSeqRef.current) return;
        setPoolError(err instanceof ApiError ? err.message : 'No se pudo cargar el pool combinado de asistentes.');
      } finally {
        if (seq === poolLoadSeqRef.current) setPoolLoading(false);
      }
    })();
  }, [activeTab, canLoadRoom, sessionId, goingPoolSignature, poolLoadedForSignature, poolRetryToken, loadSessionPool]);

  const filteredPool = useMemo(() => {
    const baseFiltered = filterGames(sessionPool, poolFilters);
    if (!smartPlayerFilter || confirmedCount === 0) return baseFiltered;
    return baseFiltered.filter((game) => game.minPlayers <= confirmedCount && game.maxPlayers >= confirmedCount);
  }, [sessionPool, poolFilters, smartPlayerFilter, confirmedCount]);

  useEffect(() => {
    setPoolVisible(POOL_PAGE);
  }, [poolFilters, smartPlayerFilter, sessionPool]);

  if ((isAwaitingBackendSync || loading) && (!session?.isDetailLoaded || Boolean(inviteTokenRef.current))) {
    return (
      <View className="flex-1 bg-canvas px-4 pt-5">
        <PageLoadingSkeleton variant="session-room" />
      </View>
    );
  }

  if (!session) {
    return (
      <Page>
        <View className="items-center gap-3 rounded-2xl border border-border bg-surface p-8">
          <Text className="text-center font-display text-2xl font-semibold text-ink">{errorMsg ?? 'Juntada no encontrada'}</Text>
          {errorMsg ? (
            <Press
              onPress={() => void fetchRoomData(true)}
              className="min-h-11 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-4"
            >
              <Icon icon={RefreshCw} className="h-4 w-4 text-white" />
              <Text className="text-sm font-bold text-white">Reintentar</Text>
            </Press>
          ) : null}
          <Press onPress={() => router.navigate('/')} className="flex-row items-center gap-1.5">
            <Icon icon={ArrowLeft} className="h-4 w-4 text-forest-600" />
            <Text className="text-sm font-bold text-forest-600">Volver a Juntadas</Text>
          </Press>
        </View>
      </Page>
    );
  }

  const myParticipation = session.participants.find((p) => p.user.id === currentUser.id);
  const myRsvp = myParticipation?.rsvp ?? 'going';
  const isLocked = session.status === 'locked';
  const isClosed = session.status === 'completed' || session.status === 'cancelled';
  const isHost = session.host.id === currentUser.id;
  const canManage = Boolean(isAuthenticated && (session.canManageSession ?? isHost));
  const canAcceptOrRevert = canManage && !isClosed;

  const acceptedProposals = session.proposals.filter((p) => p.status === 'accepted');
  const openProposals = [...session.proposals.filter((p) => p.status !== 'accepted')].sort(
    (a, b) => b.score - a.score || b.voteCount - a.voteCount,
  );
  const totalAcceptedMinutes = acceptedProposals.reduce((sum, p) => sum + (p.game.playingTimeMinutes || 0), 0);
  const maxOpenScore = Math.max(1, ...openProposals.map((p) => p.score));
  const topOpenScore = openProposals[0]?.score ?? 0;
  const openWinners = topOpenScore > 0 ? openProposals.filter((p) => p.score === topOpenScore) : [];
  const finalLineup = acceptedProposals.length > 0 ? acceptedProposals : openWinners;

  const userVotesUsed = session.proposals.filter((p) => p.userVoted).length;
  const votesRemaining = Math.max(0, session.maxVotesPerUser - userVotesUsed);
  const lockedVotesCount = session.lockedVotesCount ?? acceptedProposals.filter((p) => p.userVoted).length;
  const lockedRanks = new Set<number>(
    session.lockedRanks ?? acceptedProposals.filter((p) => p.userVoted && p.userRank !== undefined).map((p) => p.userRank!),
  );
  const hasLockedSingleVote = session.votingMode === 'single_choice' && lockedVotesCount > 0;

  const maxProposalsPerUser = session.maxProposalsPerUser ?? null;
  const hasProposalQuotaDetail = session.userProposalsCount !== undefined;
  const userProposalsCount = hasProposalQuotaDetail ? session.userProposalsCount! : 0;
  const proposalsRemaining =
    maxProposalsPerUser !== null && hasProposalQuotaDetail
      ? (session.proposalsRemaining ?? Math.max(0, maxProposalsPerUser - userProposalsCount))
      : null;
  const reachedProposalLimit = proposalsRemaining === 0;
  const myOpenProposalsCount = hasProposalQuotaDetail
    ? session.proposals.filter((p) => p.status !== 'accepted' && p.proposedBy.id === currentUser.id).length
    : 0;
  const proposalStatusByGameId = new Map(session.proposals.map((p) => [p.game.id, p.status]));
  const voteUnit = (p: SessionProposal) => (session.votingMode === 'ranked_top3' ? 'pts' : p.voteCount === 1 ? 'voto' : 'votos');

  const drainOptimisticQueues = async () => {
    await Promise.all([voteQueueRef.current.catch(() => undefined), rsvpQueueRef.current.catch(() => undefined)]);
    voteSeqRef.current += 1;
    rsvpSeqRef.current += 1;
  };

  const runSessionAction = async (action: () => Promise<GameSession>) => {
    setBusyAction(true);
    setErrorMsg(null);
    setActionNotice(null);
    try {
      await drainOptimisticQueues();
      const updated = await action();
      lastConfirmedSessionRef.current = updated;
      setSession(updated);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo completar la acción.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRsvpChange = (nextRsvp: RsvpStatus) => {
    if (!session || myRsvp === nextRsvp) return;
    const seq = ++rsvpSeqRef.current;
    const baseSnapshot = session;
    setErrorMsg(null);
    setSession(applyOptimisticRsvp(baseSnapshot, currentUser, nextRsvp));
    rsvpQueueRef.current = rsvpQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          const updated = await updateRsvp(baseSnapshot.id, currentUser.id, nextRsvp, baseSnapshot);
          if (baseSnapshot.id === currentRoomIdRef.current) lastConfirmedSessionRef.current = updated;
          if (seq === rsvpSeqRef.current) setSession(updated);
        } catch (err) {
          if (baseSnapshot.id !== currentRoomIdRef.current) return;
          if (seq === rsvpSeqRef.current && lastConfirmedSessionRef.current) setSession(lastConfirmedSessionRef.current);
          setErrorMsg(
            err instanceof ApiError ? err.message : 'No se pudo actualizar tu estado de asistencia. Se restauró el estado anterior.',
          );
        }
      });
  };

  const handleVote = (proposalId: string, requestedRank?: number) => {
    if (!session || busyAction || removingProposal) return;
    const seq = ++voteSeqRef.current;
    const baseSnapshot = session;
    const targetProposal = baseSnapshot.proposals.find((p) => p.id === proposalId);
    const isRanked = baseSnapshot.votingMode === 'ranked_top3';
    const rank = requestedRank ?? 1;
    const shouldRemove = isRanked
      ? Boolean(targetProposal?.userVoted && targetProposal?.userRank === rank)
      : Boolean(targetProposal?.userVoted);
    setErrorMsg(null);
    setSession(applyOptimisticVote(baseSnapshot, proposalId, shouldRemove, rank));
    voteQueueRef.current = voteQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          const updated = await toggleVote(baseSnapshot.id, proposalId, requestedRank, baseSnapshot);
          if (baseSnapshot.id === currentRoomIdRef.current) lastConfirmedSessionRef.current = updated;
          if (seq === voteSeqRef.current) setSession(updated);
        } catch (err) {
          if (baseSnapshot.id !== currentRoomIdRef.current) return;
          if (seq === voteSeqRef.current && lastConfirmedSessionRef.current) setSession(lastConfirmedSessionRef.current);
          setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo registrar tu voto.');
        }
      });
  };

  const handleCopyInvite = () => {
    void Clipboard.setStringAsync(getSessionShareUrl(session)).catch(() => undefined);
    setCopiedInvite(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopiedInvite(false), 2000);
  };

  const goToSession = (nextId: string, notice?: string) => {
    if (notice) setFlashNotice(`session:${nextId}`, notice);
    router.replace({ pathname: '/juntada/[id]', params: { id: nextId } });
  };

  const handleConfirmAdvanceSeries = async () => {
    if (!session?.series) return;
    setBusyAction(true);
    setErrorMsg(null);
    setActionNotice(null);
    try {
      await drainOptimisticQueues();
      const nextSession = await advanceSeries(session.series.id);
      setAdvanceConfirmOpen(false);
      goToSession(nextSession.id, 'Se archivó la fecha anterior y se abrió la próxima juntada de la serie.');
    } catch (err) {
      setAdvanceConfirmOpen(false);
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo avanzar a la próxima fecha de la serie.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleSeriesActive = async () => {
    if (!session?.series) return;
    const nextIsActive = !session.series.isActive;
    setBusyAction(true);
    setErrorMsg(null);
    setActionNotice(null);
    try {
      await drainOptimisticQueues();
      const result = await updateSeries(session.series.id, { isActive: nextIsActive });
      if (nextIsActive && result.activeSessionId && result.activeSessionId !== session.id) {
        goToSession(result.activeSessionId, 'Se reactivó la serie recurrente y se abrió la próxima juntada.');
        return;
      }
      const updated: GameSession = { ...session, series: result.series };
      lastConfirmedSessionRef.current = updated;
      setSession(updated);
      setActionNotice(
        nextIsActive
          ? 'La recurrencia volvió a estar activa.'
          : 'La recurrencia quedó pausada. No se abrirán fechas nuevas hasta reactivarla.',
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo actualizar el estado de la serie recurrente.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmProposal = async (game: Game, note?: string) => {
    setBusyAction(true);
    setErrorMsg(null);
    setProposeError(null);
    setActionNotice(null);
    try {
      const updated = await proposeGame(session.id, game, note);
      lastConfirmedSessionRef.current = updated;
      setSession(updated);
      setProposingGame(null);
      setProposalNote('');
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'No se pudo proponer el juego.';
      const isTerminal =
        err instanceof ApiError &&
        (err.code === 'MAX_PROPOSALS_REACHED' || err.code === 'DUPLICATE_PROPOSAL' || err.code === 'SESSION_VOTING_CLOSED');
      if (isTerminal) {
        setProposingGame(null);
        setProposalNote('');
        setProposeError(null);
        setErrorMsg(message);
        try {
          const fresh = await loadSessionDetail(session.id);
          lastConfirmedSessionRef.current = fresh;
          setSession(fresh);
        } catch {
          // El mensaje de error queda aunque falle la resincronización.
        }
      } else {
        setProposeError(message);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const closeRemoveProposalModal = () => {
    if (removingProposal) return;
    setProposalToRemoveId(null);
    setRemoveProposalError(null);
  };

  const handleConfirmRemoveProposal = async (proposal: SessionProposal) => {
    setRemovingProposal(true);
    setBusyAction(true);
    setRemoveProposalError(null);
    setActionNotice(null);
    try {
      await drainOptimisticQueues();
      const { session: updated, refundedVotesCount } = await removeProposal(session.id, proposal.id);
      lastConfirmedSessionRef.current = updated;
      setSession(updated);
      setErrorMsg(null);
      setProposalToRemoveId(null);
      setRemoveProposalError(null);
      const votesMsg =
        refundedVotesCount > 0
          ? ` y se ${refundedVotesCount === 1 ? 'devolvió 1 voto disponible' : `devolvieron ${refundedVotesCount} votos disponibles`}`
          : '';
      setActionNotice(`Se quitó “${proposal.game.name}” de la votación${votesMsg}.`);
    } catch (err) {
      setRemoveProposalError(err instanceof ApiError ? err.message : 'No se pudo quitar el juego de la votación.');
      if (
        err instanceof ApiError &&
        (err.code === 'PROPOSAL_NOT_FOUND' || err.code === 'PROPOSAL_ALREADY_ACCEPTED' || err.code === 'SESSION_VOTING_CLOSED')
      ) {
        void loadSessionDetail(session.id)
          .then((fresh) => {
            lastConfirmedSessionRef.current = fresh;
            setSession(fresh);
          })
          .catch(() => undefined);
      }
    } finally {
      setRemovingProposal(false);
      setBusyAction(false);
    }
  };

  const handleLogWinnerPlay = (gameId?: string) => {
    openLogPlayModal({
      gameId: gameId ?? finalLineup[0]?.game.id,
      sessionId: session.id,
      sessionTitle: session.title,
      groupId: session.groupId,
      playerIds: goingParticipants.map((p) => p.user.id),
    });
  };

  const selectedGameOwners = selectedGame
    ? (sessionPool.find((g) => g.id === selectedGame.id)?.owners ?? session.proposals.find((p) => p.game.id === selectedGame.id)?.owners)
    : undefined;

  const heroStatus =
    session.status === 'cancelled'
      ? { cls: 'border-terracotta-200 bg-terracotta-50 text-terracotta-700', icon: Ban, label: 'Cancelada' }
      : session.status === 'completed'
        ? { cls: 'border-border bg-canvas-subtle text-ink-muted', icon: CheckCircle2, label: 'Finalizada' }
        : isLocked
          ? { cls: 'border-forest-200 bg-forest-50 text-forest-700', icon: Lock, label: 'Votación cerrada' }
          : { cls: 'border-terracotta-100 bg-terracotta-50 text-terracotta-700', icon: Vote, label: 'Votación abierta' };
  const heroCls = splitTextClasses(heroStatus.cls);

  const activeSibling = isClosed
    ? (session.seriesHistory ?? []).find((occ) => occ.status === 'planning' || occ.status === 'voting' || occ.status === 'locked')
    : null;

  const poolCount = sessionPool.filter((g) => !g.isExpansion).length;

  return (
    <View className="flex-1 bg-canvas">
      <Page
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          setPoolLoadedForSignature(null);
          void fetchRoomData(true).finally(() => setRefreshing(false));
        }}
      >
        {/* "Volver a Juntadas" lo hace la flecha del header nativo. */}
        <View className="flex-row flex-wrap items-center justify-end gap-2">
          <View className="flex-row flex-wrap items-center gap-2">
            {isAuthenticated && (!isClosed || Boolean(session.series)) ? (
              <Press
                onPress={handleCopyInvite}
                accessibilityLabel={session.series ? 'Copiar link fijo de la serie recurrente' : 'Copiar link de invitación'}
                className="min-h-9 flex-row items-center gap-1.5 rounded-xl border border-border bg-surface px-3"
              >
                {copiedInvite ? (
                  <>
                    <Icon icon={Check} className="h-3.5 w-3.5 text-forest-600" />
                    <Text className="text-xs font-semibold text-forest-700">¡Link copiado!</Text>
                  </>
                ) : (
                  <>
                    <Icon icon={Link2} className="h-3.5 w-3.5 text-ink-muted" />
                    <Text className="text-xs font-semibold text-ink">{session.series ? 'Copiar link fijo' : 'Copiar link'}</Text>
                  </>
                )}
              </Press>
            ) : null}
            {canManage && !isClosed ? (
              <>
                <SmallButton icon={Pencil} iconClass="text-ink-muted" label="Editar" disabled={busyAction} onPress={() => setEditSessionOpen(true)} />
                <SmallButton
                  icon={isLocked ? Unlock : Lock}
                  label={isLocked ? 'Reabrir votación' : 'Cerrar votación'}
                  disabled={busyAction}
                  onPress={() => void runSessionAction(() => toggleSessionLock(session.id))}
                  className={isLocked ? 'border border-border bg-surface' : 'bg-fill-ink'}
                  textClass={isLocked ? 'text-xs font-bold text-ink' : 'text-xs font-bold text-white'}
                />
              </>
            ) : null}
            {canManage && session.status === 'cancelled' ? (
              <SmallButton
                icon={RotateCcw}
                label="Reabrir juntada"
                disabled={busyAction}
                onPress={() =>
                  void runSessionAction(async () => {
                    const updated = await reopenSession(session.id);
                    setActionNotice('La juntada volvió a estar abierta.');
                    return updated;
                  })
                }
                className="border border-forest-200 bg-forest-50"
                textClass="text-xs font-bold text-forest-700"
              />
            ) : null}
            {canManage ? (
              <SmallButton
                icon={Trash2}
                label={isClosed ? 'Eliminar' : 'Cancelar / Eliminar'}
                accessibilityLabel={isClosed ? 'Eliminar juntada' : 'Cancelar o eliminar juntada'}
                disabled={busyAction}
                onPress={() => setDeleteSessionOpen(true)}
                className="border border-terracotta-200 bg-terracotta-50/70"
                textClass="text-xs font-semibold text-terracotta-700"
              />
            ) : null}
          </View>
        </View>

        {errorMsg ? <ErrorNotice message={errorMsg} onDismiss={() => setErrorMsg(null)} /> : null}

        {actionNotice ? (
          <View accessibilityRole="summary" className="flex-row items-center justify-between gap-2 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-3">
            <View className="flex-1 flex-row items-center gap-2">
              <Icon icon={Check} className="h-4 w-4 text-forest-600" />
              <Text className="flex-1 text-xs font-semibold text-forest-800">{actionNotice}</Text>
            </View>
            <Press onPress={() => setActionNotice(null)} accessibilityLabel="Cerrar aviso" hitSlop={8} className="h-8 w-8 items-center justify-center rounded-lg">
              <Icon icon={X} className="h-4 w-4 text-forest-700" />
            </Press>
          </View>
        ) : null}

        {session.status === 'cancelled' ? (
          <View className="flex-row items-center gap-2 rounded-2xl border border-terracotta-200 bg-terracotta-50/80 px-4 py-3">
            <Icon icon={Ban} className="h-4 w-4 text-terracotta-700" />
            <Text className="flex-1 text-xs font-semibold text-terracotta-700">
              Esta juntada fue cancelada. Ya no se pueden proponer ni votar juegos.
            </Text>
          </View>
        ) : null}

        {/* Tarjeta principal */}
        <View className="gap-5 rounded-3xl border border-border bg-surface p-5 shadow-sm">
          <View className="gap-3">
            <View className="gap-1.5">
              <View className="flex-row flex-wrap items-center gap-2">
                <View className={cx('flex-row items-center gap-1.5 rounded-full border px-3 py-0.5', heroCls.box)}>
                  <Icon icon={heroStatus.icon} className={cx('h-3.5 w-3.5', heroCls.text)} />
                  <Text className={cx('text-xs font-bold', heroCls.text)}>{heroStatus.label}</Text>
                </View>
                <Text className="text-xs font-semibold text-ink-subtle">{session.groupName}</Text>
                {session.series ? (
                  <Pill
                    icon={Repeat}
                    textClass="text-xs font-bold"
                    className={session.series.isActive ? 'border-teal-100 bg-teal-50 text-teal-700' : 'border-border bg-canvas-subtle text-ink-muted'}
                  >
                    {`Recurrente · ${RECURRENCE_LABEL[session.series.frequency]}${!session.series.isActive ? ' · Pausada' : ''}`}
                  </Pill>
                ) : null}
              </View>
              <Text accessibilityRole="header" className="font-display text-2xl font-semibold tracking-tight text-ink">
                {session.title}
              </Text>
              <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
                <View className="flex-row items-center gap-1.5">
                  <Icon icon={CalendarDays} className="h-4 w-4 text-forest-600" />
                  <Text className="text-sm font-medium text-ink-muted">{formatSessionDate(session.scheduledAt)}</Text>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <Icon icon={MapPin} className="h-4 w-4 text-terracotta-500" />
                  <Text className="text-sm text-ink-muted">{session.location}</Text>
                </View>
              </View>
            </View>

            <View className="flex-row items-center gap-3 self-start rounded-2xl border border-forest-200 bg-forest-50/80 px-4 py-2.5">
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-fill-forest">
                <Text className="text-lg font-extrabold text-white">{confirmedCount}</Text>
              </View>
              <View>
                <Text className="text-xs font-bold text-forest-900">{confirmedCount === 1 ? 'confirmado' : 'confirmados'}</Text>
                <Text className="text-[11px] font-medium text-forest-700">
                  {isPoolReadyForCurrentAttendees
                    ? `${poolCount} juegos en el pool`
                    : `${session.proposals.length} ${session.proposals.length === 1 ? 'propuesta' : 'propuestas'}`}
                </Text>
              </View>
            </View>
          </View>

          <View className="gap-3.5 border-t border-border/80 pt-4">
            <View className="flex-row flex-wrap items-center gap-2">
              {session.participants.map(({ user, rsvp }) => {
                const rsvpText = rsvp === 'going' ? 'Voy' : rsvp === 'maybe' ? 'Tal vez' : 'No voy';
                return (
                  <View
                    key={user.id}
                    accessibilityLabel={`${user.displayName}: ${rsvpText}`}
                    className="flex-row items-center gap-2 rounded-full border border-border bg-canvas/70 py-1 pl-1 pr-2.5"
                  >
                    <UserAvatar user={user} className={cx('h-6 w-6', RSVP_RING[rsvp])} />
                    <Text className="text-xs font-semibold text-ink">{user.displayName}</Text>
                    <Text
                      className={cx(
                        'text-[10px] font-bold',
                        rsvp === 'going' ? 'text-forest-700' : rsvp === 'maybe' ? 'text-ochre-700' : 'text-ink-subtle',
                      )}
                    >
                      {rsvpText}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View className="flex-row items-center gap-2">
              <Text className="text-xs font-bold text-ink-subtle">Tu RSVP:</Text>
              <View className="flex-row rounded-xl border border-border bg-canvas p-0.5">
                {RSVP_OPTIONS.map((opt) => {
                  const active = myRsvp === opt.id;
                  return (
                    <Press
                      key={opt.id}
                      haptic
                      disabled={isClosed}
                      onPress={() => handleRsvpChange(opt.id)}
                      accessibilityState={{ selected: active, disabled: isClosed }}
                      className={cx('min-h-9 justify-center rounded-lg border px-3', active ? opt.activeBox : 'border-transparent')}
                    >
                      <Text className={cx('text-xs font-bold', active ? 'text-white' : 'text-ink-muted')}>{opt.label}</Text>
                    </Press>
                  );
                })}
              </View>
            </View>
          </View>

          {session.series ? (
            <View className="gap-3 rounded-2xl border border-teal-100 bg-teal-50/55 px-4 py-3">
              <View className="gap-0.5">
                <View className="flex-row items-center gap-1.5">
                  <Icon icon={Repeat} className="h-3.5 w-3.5 text-teal-800" />
                  <Text className="text-xs font-bold text-teal-800">
                    {session.series.isActive
                      ? `Serie ${RECURRENCE_LABEL[session.series.frequency].toLowerCase()} con link fijo`
                      : 'Serie recurrente pausada'}
                  </Text>
                </View>
                <Text className="text-[11px] text-ink-muted">
                  {session.series.isActive
                    ? 'Compartí el link fijo una sola vez: siempre abre la próxima juntada activa y archiva las pasadas en el historial.'
                    : 'Mientras esté pausada no se generarán nuevas fechas automáticamente.'}
                </Text>
              </View>
              <View className="flex-row flex-wrap items-center gap-2">
                {activeSibling ? (
                  <SmallButton
                    label="Ir a la juntada activa"
                    onPress={() => goToSession(activeSibling.id)}
                    className="bg-fill-forest"
                    textClass="text-xs font-bold text-white"
                  />
                ) : null}
                {canManage && session.series.isActive && !isClosed ? (
                  <SmallButton
                    icon={FastForward}
                    label="Finalizar y abrir próxima"
                    disabled={busyAction}
                    onPress={() => setAdvanceConfirmOpen(true)}
                    className="bg-fill-teal"
                    textClass="text-xs font-bold text-white"
                  />
                ) : null}
                {canManage ? (
                  <SmallButton
                    icon={session.series.isActive ? Pause : Play}
                    iconClass={session.series.isActive ? 'text-ink-muted' : 'text-forest-600'}
                    label={session.series.isActive ? 'Pausar recurrencia' : 'Reactivar recurrencia'}
                    disabled={busyAction}
                    onPress={() => void handleToggleSeriesActive()}
                    className="border border-border-strong bg-surface"
                  />
                ) : null}
              </View>
            </View>
          ) : null}
        </View>

        {/* Pestañas */}
        <View accessibilityRole="tablist" className="flex-row gap-2 rounded-2xl border border-border bg-surface p-1.5 shadow-xs">
          {(
            [
              { id: 'proposals', icon: Vote, label: 'Propuestas y Votación', count: session.proposals.length as number | null },
              { id: 'pool', icon: Library, label: 'Pool de Asistentes', count: isPoolReadyForCurrentAttendees ? poolCount : null },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <Press
                key={tab.id}
                haptic
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setActiveTab(tab.id)}
                className={cx('min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl px-2', active && 'bg-fill-forest shadow-xs')}
              >
                <Icon icon={tab.icon} className={cx('h-4 w-4', active ? 'text-white' : 'text-ink-muted')} />
                <Text numberOfLines={1} className={cx('shrink text-xs font-bold', active ? 'text-white' : 'text-ink-muted')}>
                  {tab.label}
                </Text>
                {tab.count !== null ? (
                  <View className={cx('h-5 min-w-5 items-center justify-center rounded-full px-1.5', active ? 'bg-white/20' : 'bg-canvas-deep')}>
                    <Text className={cx('text-[11px] font-extrabold', active ? 'text-white' : 'text-ink-muted')}>{tab.count}</Text>
                  </View>
                ) : null}
              </Press>
            );
          })}
        </View>

        {activeTab === 'proposals' ? (
          <View className="gap-5">
            {isLocked && finalLineup.length > 0 ? (
              <View className="gap-4 rounded-2xl border border-ochre-500/40 bg-ochre-50 p-4 shadow-xs">
                <View className="flex-row items-start gap-3">
                  <View className="h-11 w-11 items-center justify-center rounded-2xl bg-fill-ochre">
                    <Icon icon={Trophy} className="h-5 w-5 text-white" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-xs font-bold text-ochre-700">
                      {acceptedProposals.length > 0 ? '¡Mesa definida!' : '¡Mesa definida por votación!'}
                    </Text>
                    <Text className="font-display text-lg font-semibold text-ink">{finalLineup.map((w) => w.game.name).join(' · ')}</Text>
                    <Text className="mt-0.5 text-xs text-ink-muted">
                      Cuando terminen la partida, registrala para sumar al historial y tabla de victorias del grupo.
                    </Text>
                  </View>
                </View>
                <Press
                  onPress={() => handleLogWinnerPlay(finalLineup[0]?.game.id)}
                  className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-fill-terracotta px-4 shadow-xs"
                >
                  <Icon icon={Dices} className="h-4 w-4 text-white" />
                  <Text className="text-sm font-bold text-white">Registrar partida jugada</Text>
                </Press>
              </View>
            ) : !isLocked && !isClosed ? (
              <View className="gap-3 rounded-2xl border border-border bg-surface px-4 py-3 shadow-xs">
                <View className="flex-row items-center gap-2.5">
                  <View className="h-8 w-8 items-center justify-center rounded-xl bg-forest-50">
                    <Icon icon={Sparkles} className="h-4 w-4 text-forest-700" />
                  </View>
                  <View className="flex-1">
                    {session.votingMode === 'ranked_top3' ? (
                      <Text className="text-sm font-semibold text-ink">
                        Modo Top 3 Rankeado · <Text className="text-sm font-bold text-forest-700">1° = 3 pts · 2° = 2 pts · 3° = 1 pt</Text>
                        {lockedRanks.size > 0 ? (
                          <Text className="text-xs font-semibold text-ink-subtle">
                            {' '}
                            (ya usado en confirmados:{' '}
                            {Array.from(lockedRanks)
                              .sort((a, b) => a - b)
                              .map((r) => `${r}°`)
                              .join(', ')}
                            )
                          </Text>
                        ) : null}
                      </Text>
                    ) : session.votingMode === 'single_choice' ? (
                      <Text className="text-sm font-semibold text-ink">
                        Voto simple ·{' '}
                        <Text className="text-sm font-bold text-forest-700">
                          {hasLockedSingleVote
                            ? 'Tu voto ya se usó en un juego confirmado'
                            : votesRemaining === 1
                              ? 'Tenés 1 voto disponible'
                              : 'Ya elegiste tu favorito (podés cambiarlo)'}
                        </Text>
                      </Text>
                    ) : (
                      <Text className="text-sm font-semibold text-ink">
                        Multi-voto ·{' '}
                        <Text className="text-sm font-bold text-forest-700">
                          Te quedan {votesRemaining} de {session.maxVotesPerUser} votos
                        </Text>
                        {lockedVotesCount > 0 ? (
                          <Text className="text-xs font-semibold text-ink-subtle">
                            {' '}
                            ({lockedVotesCount} {lockedVotesCount === 1 ? 'usado en confirmados' : 'usados en confirmados'})
                          </Text>
                        ) : null}
                      </Text>
                    )}
                  </View>
                </View>
                <View className="flex-row flex-wrap items-center gap-2">
                  {maxProposalsPerUser !== null && hasProposalQuotaDetail ? (
                    <View
                      className={cx(
                        'min-h-9 justify-center rounded-xl border px-3',
                        reachedProposalLimit ? 'border-ochre-500/40 bg-ochre-50' : 'border-border bg-canvas-subtle',
                      )}
                    >
                      <Text className={cx('text-xs font-bold', reachedProposalLimit ? 'text-ochre-700' : 'text-ink-muted')}>
                        Tus propuestas: {userProposalsCount}/{maxProposalsPerUser}
                      </Text>
                    </View>
                  ) : null}
                  <SmallButton
                    icon={reachedProposalLimit ? Library : Plus}
                    label={reachedProposalLimit ? 'Ver pool de juegos' : 'Proponer otro juego'}
                    onPress={() => setActiveTab('pool')}
                    className="border border-forest-200 bg-forest-50"
                    textClass="text-xs font-bold text-forest-700"
                  />
                </View>
              </View>
            ) : null}

            {acceptedProposals.length > 0 ? (
              <View className="gap-3.5 rounded-3xl border border-forest-200 bg-forest-50/55 p-4">
                <View className="flex-row items-center gap-2.5">
                  <View className="h-9 w-9 items-center justify-center rounded-xl bg-fill-forest shadow-xs">
                    <Icon icon={CheckCircle2} className="h-4.5 w-4.5 text-white" />
                  </View>
                  <View className="flex-1">
                    <Text className="font-display text-base font-semibold leading-tight text-forest-900">
                      Confirmados para la mesa ({acceptedProposals.length})
                    </Text>
                    <Text className="text-xs text-forest-700">
                      {totalAcceptedMinutes > 0 ? `~${totalAcceptedMinutes} min estimados en total` : 'Juegos ya confirmados para esta juntada'}
                      {!isLocked && !isClosed && openProposals.length > 0 ? ' · La votación sigue abierta para el resto' : ''}
                    </Text>
                  </View>
                </View>
                <View className="gap-2.5">
                  {acceptedProposals.map((proposal) => (
                    <View key={proposal.id} className="gap-3.5 rounded-2xl border border-forest-200/90 bg-surface p-3.5 shadow-xs">
                      <View className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-canvas-subtle">
                        <Image
                          source={{ uri: proposal.game.imageUrl }}
                          accessibilityLabel={`Portada de ${proposal.game.name}`}
                          contentFit="cover"
                          cachePolicy="disk"
                          className="h-full w-full"
                        />
                        <View className="absolute left-2 top-2 flex-row items-center gap-1 rounded-full bg-fill-forest px-2 py-0.5 shadow-xs">
                          <Icon icon={CheckCircle2} className="h-3 w-3 text-white" />
                          <Text className="text-[11px] font-bold text-white">Confirmado</Text>
                        </View>
                      </View>
                      <View className="gap-2">
                        <View className="flex-row flex-wrap items-start justify-between gap-2">
                          <View className="min-w-0 flex-1">
                            <View className="flex-row flex-wrap items-center gap-2">
                              <Press onPress={() => setSelectedGame(proposal.game)}>
                                <Text className="font-display text-base font-semibold text-ink">{proposal.game.name}</Text>
                              </Press>
                              <LanguageBadge owners={proposal.owners} />
                            </View>
                            <Text className="text-xs text-ink-subtle">
                              Propuesto por <Text className="text-xs font-bold text-ink-muted">{proposal.proposedBy.displayName}</Text>
                              {proposal.acceptedBy ? (
                                <>
                                  {' '}
                                  · Confirmado por <Text className="text-xs font-bold text-forest-700">{proposal.acceptedBy.displayName}</Text>
                                </>
                              ) : null}
                            </Text>
                          </View>
                          <View className="flex-row items-center gap-1.5">
                            {proposal.userVoted ? (
                              <View className="flex-row items-center gap-1 rounded-full border border-terracotta-200 bg-terracotta-50 px-2.5 py-0.5">
                                <Icon icon={ThumbsUp} className="h-3 w-3 text-terracotta-500" fill="currentColor" />
                                <Text className="text-[11px] font-bold text-terracotta-700">
                                  {session.votingMode === 'ranked_top3' && proposal.userRank ? `Tu ${proposal.userRank}°` : 'Tu voto'}
                                </Text>
                              </View>
                            ) : null}
                            {proposal.score > 0 ? <ScoreChip score={proposal.score} unit={voteUnit(proposal)} /> : null}
                          </View>
                        </View>
                        <GameMeta game={proposal.game} targetPlayers={confirmedCount} />
                        {proposal.note ? <ProposalNote note={proposal.note} /> : null}
                        <View className="gap-2 pt-1">
                          <OwnerAvatarStack owners={proposal.owners} size="sm" />
                          <View className="flex-row flex-wrap items-center gap-2">
                            {canAcceptOrRevert ? (
                              <SmallButton
                                icon={RotateCcw}
                                label="Volver a votación"
                                disabled={busyAction}
                                onPress={() => void runSessionAction(() => updateProposalStatus(session.id, proposal.id, 'open'))}
                                className="border border-border bg-canvas"
                                textClass="text-xs font-semibold text-ink-muted"
                              />
                            ) : null}
                            {session.status !== 'cancelled' ? (
                              <SmallButton
                                icon={Dices}
                                label="Registrar partida"
                                onPress={() => handleLogWinnerPlay(proposal.game.id)}
                                className="border border-forest-200 bg-forest-50"
                                textClass="text-xs font-bold text-forest-800"
                              />
                            ) : null}
                          </View>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {session.proposals.length === 0 ? (
              <View className="items-center gap-3 rounded-2xl border border-dashed border-border-strong bg-surface/70 px-6 py-12">
                <Text className="text-center font-display text-xl font-semibold text-ink">Todavía no hay juegos propuestos</Text>
                <Text className="text-center text-sm text-ink-muted">
                  Entrá al <Text className="text-sm font-bold text-ink-muted">Pool de Asistentes</Text> para ver todos los juegos que llevan los{' '}
                  {confirmedCount} confirmados y postular tus favoritos.
                </Text>
                <Press onPress={() => setActiveTab('pool')} className="min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-5">
                  <Icon icon={Library} className="h-4 w-4 text-white" />
                  <Text className="text-sm font-bold text-white">Explorar Pool de Asistentes</Text>
                </Press>
              </View>
            ) : openProposals.length === 0 ? (
              <View className="items-center gap-2.5 rounded-2xl border border-dashed border-border-strong bg-surface/70 px-6 py-8">
                <Text className="text-center font-display text-lg font-semibold text-ink">Todos los juegos propuestos ya están confirmados</Text>
                {!isLocked && !isClosed && !reachedProposalLimit ? (
                  <>
                    <Text className="text-center text-xs text-ink-muted">
                      Si quieren sumar otro juego (un filler o segunda partida), podés proponerlo desde el Pool de Asistentes.
                    </Text>
                    <Press onPress={() => setActiveTab('pool')} className="min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-4">
                      <Icon icon={Plus} className="h-3.5 w-3.5 text-white" />
                      <Text className="text-xs font-bold text-white">Proponer otro juego</Text>
                    </Press>
                  </>
                ) : null}
              </View>
            ) : (
              <View className="gap-3">
                {acceptedProposals.length > 0 ? (
                  <Text className="pt-1 text-xs font-bold text-ink-subtle">En votación ({openProposals.length})</Text>
                ) : null}
                {openProposals.map((proposal, index) => {
                  const isWinner = topOpenScore > 0 && proposal.score === topOpenScore;
                  const progressPct = Math.round((proposal.score / maxOpenScore) * 100);
                  const cannotAddVote =
                    (!proposal.userVoted && session.votingMode === 'multi_vote' && votesRemaining === 0) || hasLockedSingleVote;
                  const canRemoveProposal = !isLocked && !isClosed && (proposal.proposedBy.id === currentUser.id || canManage);
                  const leading = index === 0 && proposal.score > 0;
                  return (
                    <View
                      key={proposal.id}
                      className={cx(
                        'gap-4 rounded-2xl border bg-surface p-4 shadow-sm',
                        isLocked && acceptedProposals.length === 0 && isWinner
                          ? 'border-2 border-ochre-500'
                          : proposal.userVoted
                            ? 'border-forest-500/60'
                            : 'border-border',
                      )}
                    >
                      <View className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-canvas-subtle">
                        <Image
                          source={{ uri: proposal.game.imageUrl }}
                          accessibilityLabel={`Portada de ${proposal.game.name}`}
                          contentFit="cover"
                          cachePolicy="disk"
                          className="h-full w-full"
                        />
                        <View
                          className={cx(
                            'absolute left-2 top-2 flex-row items-center gap-1 rounded-full px-2.5 py-0.5 shadow-xs',
                            leading ? 'bg-fill-ochre' : 'bg-surface/90',
                          )}
                        >
                          {leading ? <Icon icon={Crown} className="h-3 w-3 text-white" /> : null}
                          <Text className={cx('text-xs font-bold', leading ? 'text-white' : 'text-ink')}>#{index + 1}</Text>
                        </View>
                      </View>

                      <View className="gap-2.5">
                        <View className="flex-row items-start justify-between gap-2">
                          <View className="min-w-0 flex-1">
                            <View className="flex-row flex-wrap items-center gap-2">
                              <Press onPress={() => setSelectedGame(proposal.game)}>
                                <Text className="font-display text-lg font-semibold text-ink">{proposal.game.name}</Text>
                              </Press>
                              <LanguageBadge owners={proposal.owners} />
                            </View>
                            <Text className="text-xs text-ink-subtle">
                              Propuesto por <Text className="text-xs font-bold text-ink-muted">{proposal.proposedBy.displayName}</Text>
                            </Text>
                          </View>
                          <ScoreChip large score={proposal.score} unit={voteUnit(proposal)} />
                        </View>

                        <GameMeta game={proposal.game} targetPlayers={confirmedCount} />
                        {proposal.note ? <ProposalNote note={proposal.note} /> : null}

                        <View className="h-2 w-full overflow-hidden rounded-full bg-canvas-subtle">
                          <View
                            className={cx('h-full rounded-full', isWinner ? 'bg-terracotta-500' : 'bg-forest-500')}
                            style={{ width: `${proposal.score > 0 ? Math.max(8, progressPct) : 0}%` }}
                          />
                        </View>

                        <View className="gap-3 pt-1">
                          <OwnerAvatarStack owners={proposal.owners} size="sm" />
                          <View className="flex-row flex-wrap items-center gap-2">
                            {canRemoveProposal ? (
                              <SmallButton
                                icon={Trash2}
                                label="Quitar"
                                accessibilityLabel={`Quitar ${proposal.game.name} de la votación`}
                                disabled={busyAction}
                                onPress={() => {
                                  setRemoveProposalError(null);
                                  setProposalToRemoveId(proposal.id);
                                }}
                                className="min-h-10 border border-border bg-canvas"
                                textClass="text-xs font-semibold text-ink-muted"
                              />
                            ) : null}
                            {canAcceptOrRevert ? (
                              <SmallButton
                                icon={CheckCircle2}
                                label="Aceptar juego"
                                disabled={busyAction}
                                onPress={() => void runSessionAction(() => updateProposalStatus(session.id, proposal.id, 'accepted'))}
                                className="min-h-10 border border-forest-200 bg-forest-50"
                                textClass="text-xs font-bold text-forest-800"
                              />
                            ) : null}
                            {session.status === 'cancelled' ? null : isLocked || isClosed ? (
                              <SmallButton
                                icon={Dices}
                                label="Registrar partida"
                                onPress={() => handleLogWinnerPlay(proposal.game.id)}
                                className="min-h-10 border border-border bg-canvas"
                                textClass="text-xs font-bold text-ink"
                              />
                            ) : session.votingMode === 'ranked_top3' ? (
                              <View className="flex-row items-center gap-1.5">
                                <Text className="mr-1 text-[11px] font-bold text-ink-subtle">Tu puesto:</Text>
                                {[1, 2, 3].map((rank) => {
                                  const isSelected = proposal.userVoted && proposal.userRank === rank;
                                  const isRankLocked = lockedRanks.has(rank);
                                  return (
                                    <Press
                                      key={rank}
                                      haptic
                                      disabled={busyAction || isRankLocked}
                                      accessibilityLabel={
                                        isRankLocked ? `Tu puesto ${rank}° ya se usó en un juego confirmado` : `Votar en el puesto ${rank}°`
                                      }
                                      accessibilityState={{ selected: isSelected, disabled: busyAction || isRankLocked }}
                                      onPress={() => handleVote(proposal.id, rank)}
                                      className={cx(
                                        'min-h-9 min-w-11 items-center justify-center rounded-xl border px-2.5',
                                        isSelected
                                          ? 'border-terracotta-500 bg-fill-terracotta shadow-xs'
                                          : isRankLocked
                                            ? 'border-border bg-canvas-subtle opacity-55'
                                            : 'border-border bg-canvas',
                                      )}
                                    >
                                      <Text
                                        className={cx(
                                          'text-xs font-bold',
                                          isSelected ? 'text-white' : isRankLocked ? 'text-ink-subtle line-through' : 'text-ink-muted',
                                        )}
                                      >
                                        {rank}°
                                      </Text>
                                    </Press>
                                  );
                                })}
                              </View>
                            ) : (
                              <Press
                                haptic
                                disabled={busyAction || cannotAddVote}
                                onPress={() => handleVote(proposal.id)}
                                className={cx(
                                  'min-h-10 flex-row items-center gap-2 rounded-xl px-4',
                                  proposal.userVoted
                                    ? 'border border-terracotta-200 bg-terracotta-50'
                                    : cannotAddVote
                                      ? 'bg-canvas-subtle'
                                      : 'bg-fill-forest shadow-xs',
                                )}
                              >
                                <Icon
                                  icon={ThumbsUp}
                                  className={cx(
                                    'h-3.5 w-3.5',
                                    proposal.userVoted ? 'text-terracotta-500' : cannotAddVote ? 'text-ink-subtle' : 'text-white',
                                  )}
                                  fill={proposal.userVoted ? 'currentColor' : undefined}
                                />
                                <Text
                                  className={cx(
                                    'text-xs font-bold',
                                    proposal.userVoted ? 'text-terracotta-700' : cannotAddVote ? 'text-ink-subtle' : 'text-white',
                                  )}
                                >
                                  {proposal.userVoted
                                    ? 'Votado (quitar)'
                                    : hasLockedSingleVote
                                      ? 'Voto usado en confirmado'
                                      : cannotAddVote
                                        ? 'Sin votos disponibles'
                                        : 'Votar este juego'}
                                </Text>
                              </Press>
                            )}
                          </View>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        ) : (
          <View className="gap-4">
            <View className="gap-3 rounded-2xl border border-forest-200 bg-forest-50/75 px-4 py-3.5">
              <View className="flex-row items-start gap-2.5">
                <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-xl bg-fill-forest">
                  <Icon icon={Users} className="h-4 w-4 text-white" />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-bold text-forest-900">Ludoteca combinada de los {confirmedCount} confirmados</Text>
                  <Text className="text-xs text-forest-700">
                    {smartPlayerFilter
                      ? `Mostrando juegos compatibles con ${confirmedCount} jugadores (expansiones ocultas por defecto).`
                      : 'Mostrando toda la colección combinada sin restringir por cantidad de asistentes.'}
                  </Text>
                  {maxProposalsPerUser !== null && hasProposalQuotaDetail ? (
                    <Text className={cx('mt-1 text-xs font-semibold', reachedProposalLimit ? 'text-terracotta-700' : 'text-forest-700')}>
                      {reachedProposalLimit
                        ? myOpenProposalsCount > 0
                          ? `Alcanzaste tu límite de ${maxProposalsPerUser} ${maxProposalsPerUser === 1 ? 'propuesta' : 'propuestas'} en esta juntada. Podés quitar alguna propuesta abierta para proponer otro juego.`
                          : `Alcanzaste tu límite de ${maxProposalsPerUser} ${maxProposalsPerUser === 1 ? 'propuesta' : 'propuestas'} en esta juntada (tus propuestas ya están confirmadas).`
                        : `Podés proponer ${proposalsRemaining} de ${maxProposalsPerUser} ${maxProposalsPerUser === 1 ? 'juego' : 'juegos'} en esta juntada.`}
                    </Text>
                  ) : null}
                </View>
              </View>
              <Press
                haptic
                accessibilityRole="switch"
                accessibilityState={{ checked: smartPlayerFilter }}
                onPress={() => setSmartPlayerFilter((prev) => !prev)}
                className={cx(
                  'min-h-10 flex-row items-center gap-2 self-start rounded-xl border px-3.5',
                  smartPlayerFilter ? 'border-forest-600 bg-surface shadow-xs' : 'border-border bg-surface/70',
                )}
              >
                <Icon icon={Sparkles} className="h-3.5 w-3.5 text-ochre-500" />
                <Text className={cx('text-xs font-bold', smartPlayerFilter ? 'text-forest-700' : 'text-ink-muted')}>
                  Compatibles con {confirmedCount} jug.
                </Text>
                <View className={cx('h-4 w-7 flex-row items-center rounded-full p-0.5', smartPlayerFilter ? 'bg-fill-forest justify-end' : 'bg-canvas-deep')}>
                  <View className="h-3 w-3 rounded-full bg-white" />
                </View>
              </Press>
            </View>

            <FilterChipBar
              value={poolFilters}
              onChange={setPoolFilters}
              availableMechanics={poolMechanics}
              resultCount={filteredPool.length}
              totalCount={poolFilters.includeExpansions ? sessionPool.length : poolCount}
              smartPlayerCount={confirmedCount}
              placeholder="Buscar en el pool combinado..."
            />

            {poolLoading && !isPoolReadyForCurrentAttendees ? (
              <View className="flex-row items-center justify-center gap-2.5 rounded-2xl border border-border bg-surface/80 px-6 py-12">
                <Spinner className="h-4.5 w-4.5 text-forest-600" />
                <Text className="text-sm font-semibold text-ink-muted">Cruzando ludotecas de los asistentes…</Text>
              </View>
            ) : poolError && !isPoolReadyForCurrentAttendees ? (
              <View accessibilityRole="alert" className="items-center gap-3 rounded-2xl border border-terracotta-200 bg-terracotta-50 px-6 py-8">
                <Text className="text-center text-sm font-bold text-terracotta-700">{poolError}</Text>
                <Press onPress={() => setPoolRetryToken((t) => t + 1)} className="min-h-9 justify-center rounded-xl bg-fill-terracotta px-4">
                  <Text className="text-xs font-bold text-white">Reintentar carga del pool</Text>
                </Press>
              </View>
            ) : filteredPool.length === 0 ? (
              <View className="items-center gap-2 rounded-2xl border border-dashed border-border-strong bg-surface/70 px-6 py-12">
                <Text className="text-center font-display text-lg font-semibold text-ink">No hay juegos compatibles en el pool</Text>
                <Text className="text-center text-sm text-ink-muted">
                  {sessionPool.length === 0
                    ? 'Sincronizá tu colección de BGG en Mi Ludoteca para que aparezcan juegos aquí.'
                    : `Probá desactivar el filtro de ${confirmedCount} jugadores o limpiar las mecánicas.`}
                </Text>
              </View>
            ) : (
              <View className="gap-4">
                {filteredPool.slice(0, poolVisible).map((item) => {
                  const useLive = Boolean(session.isDetailLoaded);
                  const liveProposalStatus = useLive ? (proposalStatusByGameId.get(item.id) ?? null) : (item.proposalStatus ?? null);
                  const liveIsProposed = useLive ? liveProposalStatus !== null : item.isProposed;
                  return (
                    <GameCard
                      key={item.id}
                      game={item}
                      owners={item.owners}
                      targetPlayers={confirmedCount}
                      onSelect={setSelectedGame}
                      actionSlot={
                        liveProposalStatus === 'accepted' ? (
                          <View className="flex-row items-center justify-between gap-2 rounded-xl border border-forest-300 bg-forest-100/80 px-3 py-2">
                            <View className="flex-row items-center gap-1.5">
                              <Icon icon={CheckCircle2} className="h-3.5 w-3.5 text-forest-700" />
                              <Text className="text-xs font-bold text-forest-700">Confirmado</Text>
                            </View>
                            <Press onPress={() => setActiveTab('proposals')} hitSlop={8}>
                              <Text className="text-xs font-bold text-forest-700 underline">Ver mesa</Text>
                            </Press>
                          </View>
                        ) : liveIsProposed ? (
                          <View className="flex-row items-center justify-between gap-2 rounded-xl border border-forest-200 bg-forest-50 px-3 py-2">
                            <View className="flex-row items-center gap-1.5">
                              <Icon icon={Check} className="h-3.5 w-3.5 text-forest-700" />
                              <Text className="text-xs font-bold text-forest-700">Ya propuesto</Text>
                            </View>
                            <Press onPress={() => setActiveTab('proposals')} hitSlop={8}>
                              <Text className="text-xs font-bold text-forest-700 underline">Ver votos</Text>
                            </Press>
                          </View>
                        ) : (
                          <Press
                            disabled={isLocked || isClosed || busyAction || reachedProposalLimit}
                            onPress={() => {
                              setProposeError(null);
                              setProposingGame(item);
                              setProposalNote('');
                            }}
                            className={cx(
                              'min-h-10 w-full flex-row items-center justify-center gap-1.5 rounded-xl bg-fill-forest px-3 shadow-xs',
                              (isLocked || isClosed || busyAction || reachedProposalLimit) && 'opacity-50',
                            )}
                          >
                            <Icon icon={reachedProposalLimit ? Lock : Plus} className="h-3.5 w-3.5 text-white" />
                            <Text className="text-xs font-bold text-white">
                              {reachedProposalLimit && maxProposalsPerUser !== null
                                ? `Límite alcanzado (${userProposalsCount}/${maxProposalsPerUser})`
                                : 'Proponer para votar'}
                            </Text>
                          </Press>
                        )
                      }
                    />
                  );
                })}
                {filteredPool.length > poolVisible ? (
                  <Press
                    onPress={() => setPoolVisible((n) => n + POOL_PAGE)}
                    className="min-h-11 items-center justify-center rounded-xl border border-border bg-surface"
                  >
                    <Text className="text-sm font-bold text-forest-700">
                      Mostrar más ({filteredPool.length - poolVisible} restantes)
                    </Text>
                  </Press>
                ) : null}
              </View>
            )}
          </View>
        )}

        {session.series && (session.seriesHistory?.length ?? 0) > 0 ? (
          <View className="gap-4 rounded-3xl border border-border bg-surface p-5 shadow-sm">
            <View className="gap-0.5">
              <View className="flex-row items-center gap-1.5">
                <Icon icon={History} className="h-3.5 w-3.5 text-teal-700" />
                <Text className="text-xs font-bold text-teal-700">Serie recurrente</Text>
              </View>
              <Text accessibilityRole="header" className="font-display text-lg font-semibold text-ink">
                Otras fechas de esta serie ({session.seriesHistory!.length})
              </Text>
            </View>
            <View className="gap-2.5">
              {session.seriesHistory!.map((occ) => {
                const occStatus = SESSION_STATUS_META[occ.status];
                const occCls = splitTextClasses(occStatus.className);
                const isOccActive = occ.status === 'planning' || occ.status === 'voting' || occ.status === 'locked';
                return (
                  <View key={occ.id} className="flex-row flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-canvas/55 px-4 py-3">
                    <View className="min-w-0 flex-1 gap-1">
                      <View className="flex-row flex-wrap items-center gap-2">
                        <Text className="text-sm font-bold text-ink">{formatSessionDate(occ.scheduledAt)}</Text>
                        <View className={cx('rounded-full border px-2 py-0.5', occCls.box)}>
                          <Text className={cx('text-[10px] font-bold', occCls.text)}>{occStatus.label}</Text>
                        </View>
                      </View>
                      <Text className="text-xs text-ink-muted">
                        {occ.confirmedCount} {occ.confirmedCount === 1 ? 'confirmado' : 'confirmados'}
                        {occ.acceptedGames.length > 0 ? ` · Mesa: ${occ.acceptedGames.join(', ')}` : ''}
                      </Text>
                    </View>
                    <Press
                      onPress={() => goToSession(occ.id)}
                      className={cx('min-h-9 justify-center rounded-lg px-3', isOccActive ? 'bg-fill-forest' : 'border border-border bg-surface')}
                    >
                      <Text className={cx('text-xs font-bold', isOccActive ? 'text-white' : 'text-forest-700')}>
                        {isOccActive ? 'Abrir activa' : 'Ver resumen'}
                      </Text>
                    </Press>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </Page>

      <Sheet
        open={advanceConfirmOpen && Boolean(session.series)}
        onClose={() => setAdvanceConfirmOpen(false)}
        locked={busyAction}
        eyebrow={session.series ? `Serie ${RECURRENCE_LABEL[session.series.frequency].toLowerCase()}` : undefined}
        title="¿Finalizar esta fecha y abrir la próxima?"
      >
        <Text className="text-sm leading-relaxed text-ink-muted">
          Esta juntada pasará al historial como <Text className="text-sm font-bold text-ink">Finalizada</Text> y se creará automáticamente la
          próxima fecha con los miembros actuales del grupo, manteniendo el mismo link fijo.
        </Text>
        <View className="flex-row items-center justify-end gap-2 pt-1">
          <Press
            disabled={busyAction}
            onPress={() => setAdvanceConfirmOpen(false)}
            className="min-h-10 justify-center rounded-xl border border-border bg-surface px-4"
          >
            <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
          </Press>
          <Press
            disabled={busyAction}
            onPress={() => void handleConfirmAdvanceSeries()}
            className="min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-teal px-4"
          >
            {busyAction ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={FastForward} className="h-3.5 w-3.5 text-white" />}
            <Text className="text-xs font-bold text-white">Sí, abrir próxima fecha</Text>
          </Press>
        </View>
      </Sheet>

      <Sheet
        open={Boolean(proposingGame)}
        onClose={() => {
          setProposingGame(null);
          setProposeError(null);
        }}
        locked={busyAction}
        eyebrow="Proponer para esta juntada"
        title={proposingGame?.name ?? ''}
      >
        {proposingGame ? (
          <Image source={{ uri: proposingGame.thumbnailUrl }} contentFit="cover" className="h-12 w-16 rounded-xl bg-canvas-subtle" />
        ) : null}
        {proposeError ? <ErrorNotice message={proposeError} /> : null}
        <View className="gap-1.5">
          <Text className="text-xs font-bold text-ink-muted">Nota opcional para el grupo</Text>
          <Input
            value={proposalNote}
            onChangeText={setProposalNote}
            placeholder="Ej. Llevo la expansión / Lo explico en 5 minutos"
            autoFocus
            maxLength={200}
            returnKeyType="send"
            onSubmitEditing={() => proposingGame && void handleConfirmProposal(proposingGame, proposalNote)}
            className="min-h-11 rounded-xl border border-border bg-canvas/70 px-3.5 text-sm"
          />
        </View>
        <View className="flex-row items-center justify-end gap-2">
          <Press
            disabled={busyAction}
            onPress={() => {
              setProposingGame(null);
              setProposeError(null);
            }}
            className="min-h-10 justify-center rounded-xl border border-border px-4"
          >
            <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
          </Press>
          <Press
            disabled={busyAction}
            onPress={() => proposingGame && void handleConfirmProposal(proposingGame, proposalNote)}
            className="min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-4"
          >
            {busyAction ? <Spinner className="h-3.5 w-3.5 text-white" /> : null}
            <Text className="text-xs font-bold text-white">Confirmar propuesta</Text>
          </Press>
        </View>
      </Sheet>

      <Sheet
        open={Boolean(proposalToRemove)}
        onClose={closeRemoveProposalModal}
        locked={removingProposal}
        eyebrow="Quitar de la votación"
        title={proposalToRemove ? `¿Quitar “${proposalToRemove.game.name}”?` : ''}
      >
        {removeProposalError ? <ErrorNotice message={removeProposalError} /> : null}
        {proposalToRemove ? (
          proposalToRemove.voteCount > 0 ? (
            <View className="rounded-xl border border-ochre-100 bg-ochre-50/80 px-3.5 py-2.5">
              <Text className="text-xs leading-relaxed text-ochre-700">
                Este juego tiene{' '}
                <Text className="text-xs font-bold text-ochre-700">
                  {proposalToRemove.voteCount} {proposalToRemove.voteCount === 1 ? 'voto' : 'votos'}
                </Text>
                . Al quitarlo de la votación, se devolverán automáticamente los votos disponibles a quienes lo votaron.
              </Text>
            </View>
          ) : (
            <Text className="text-sm text-ink-muted">
              El juego dejará de aparecer en la votación de esta juntada y podrá volver a proponerse desde el pool si lo desean.
            </Text>
          )
        ) : null}
        <View className="flex-row items-center justify-end gap-2 pt-1">
          <Press
            disabled={removingProposal}
            onPress={closeRemoveProposalModal}
            className="min-h-10 justify-center rounded-xl border border-border bg-surface px-4"
          >
            <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
          </Press>
          <Press
            disabled={removingProposal}
            onPress={() => proposalToRemove && void handleConfirmRemoveProposal(proposalToRemove)}
            className="min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-terracotta px-4"
          >
            {removingProposal ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={Trash2} className="h-3.5 w-3.5 text-white" />}
            <Text className="text-xs font-bold text-white">Sí, quitar juego</Text>
          </Press>
        </View>
      </Sheet>

      <GameDetailDrawer
        game={selectedGame}
        owners={selectedGameOwners}
        isProposed={selectedGame ? session.proposals.some((p) => p.game.id === selectedGame.id) : false}
        proposeDisabled={reachedProposalLimit}
        proposeLabel={
          reachedProposalLimit && maxProposalsPerUser !== null
            ? `Límite alcanzado (${userProposalsCount}/${maxProposalsPerUser})`
            : 'Proponer para votar'
        }
        onPropose={
          !isLocked && !isClosed
            ? (game) => {
                if (reachedProposalLimit) return;
                setSelectedGame(null);
                setProposeError(null);
                setProposingGame(game);
              }
            : undefined
        }
        onClose={() => setSelectedGame(null)}
      />

      <EditSessionSheet
        session={editSessionOpen ? session : null}
        onClose={() => setEditSessionOpen(false)}
        onSave={async (sid, input) => {
          await drainOptimisticQueues();
          const updated = await updateSession(sid, input);
          lastConfirmedSessionRef.current = updated;
          setSession(updated);
          setErrorMsg(null);
          setActionNotice('Se actualizaron los datos de la juntada.');
        }}
      />

      <CancelOrDeleteSessionSheet
        session={deleteSessionOpen ? session : null}
        onClose={() => setDeleteSessionOpen(false)}
        onCancelSession={async (target) => {
          await drainOptimisticQueues();
          const updated = await cancelSession(target.id);
          lastConfirmedSessionRef.current = updated;
          setSession(updated);
          setErrorMsg(null);
          setActionNotice('La juntada fue marcada como cancelada.');
        }}
        onDeleteSession={async (target) => {
          await drainOptimisticQueues();
          await deleteSession(target.id);
          setFlashNotice('hub', `Se eliminó la juntada “${target.title}”.`);
          router.replace('/');
        }}
      />
    </View>
  );
}
