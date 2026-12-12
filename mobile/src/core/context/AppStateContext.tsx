import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Context,
  type ReactNode,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { CreatePlayLogInput as PlayLogPayload } from "@aquejugamos/shared/http";
import { randomUUID } from "expo-crypto";
import { ApiError, OFFLINE_ACTION_MESSAGE } from "../api/client";
import { cachedThenFresh, deleteCache } from "@/lib/offline/cache";
import { isNetworkError, isOnline } from "@/lib/offline/network";
import {
  getOutboxItems,
  onOutboxSynced,
  queueOffline,
  runOrQueue,
  shouldQueue,
  type OutboxOp,
} from "@/lib/offline/outbox";
import {
  bggApi,
  groupsApi,
  libraryApi,
  playLogsApi,
  sessionsApi,
  type BggSearchResult,
  type BggSyncResponse,
} from "../api/endpoints";
import {
  applyOptimisticRsvp,
  applyOptimisticVote,
  applyProposalCreatedDelta,
  applyProposalDeletedDelta,
  applyProposalStatusDelta,
  applyRsvpDelta,
  applySessionMetadataPatch,
  applySessionStatusPatch,
  applyVotesSnapshot,
  getInitials,
  mapGroup,
  mapLibraryItem,
  mapPlayLog,
  mapPoolGame,
  mapSessionDetail,
  mapSessionListItem,
  mapUserSummary,
  type ApiGroupStats,
} from "../api/mappers";
import type { GameLanguage } from "../utils/gameLanguage";
import type {
  Game,
  GameSession,
  Group,
  LibraryGameItem,
  PlayLog,
  PlayLogPlayer,
  ProposalStatus,
  RecurrenceFrequency,
  RsvpStatus,
  SessionGameItem,
  SessionSeriesSummary,
  UserGameStatus,
  UserSummary,
  VotingMode,
} from "../types/domain";
import { useAuth } from "@/context/auth";

export interface EnrichedGroup extends Group {
  gamesCount: number;
  sessionsCount: number;
  playLogsCount: number;
  memberOwnedCounts: Record<string, number>;
}

export interface CreateSessionInput {
  title: string;
  scheduledAt: string;
  location: string;
  groupId: string | null;
  groupName: string;
  votingMode: VotingMode;
  maxVotesPerUser: number;
  maxProposalsPerUser?: number | null;
  recurrenceFrequency?: RecurrenceFrequency | null;
}

export interface UpdateSessionInput {
  title?: string;
  scheduledAt?: string;
  location?: string | null;
  maxProposalsPerUser?: number | null;
}

export interface CreatePlayLogInput {
  sessionId?: string;
  sessionTitle?: string;
  groupId?: string | null;
  /** Juego ya existente en la BD. */
  gameId?: string;
  /** Juego de BGG que todavía no está en la BD (se importa al guardar). */
  bggId?: number;
  playedAt: string;
  durationMinutes: number;
  notes?: string;
  players: PlayLogPlayer[];
}

export type LibraryItemPatch = Partial<
  Pick<
    LibraryGameItem,
    | "status"
    | "personalRating"
    | "notes"
    | "nameEs"
    | "forSale"
    | "salePrice"
    | "saleCurrency"
    | "saleCondition"
    | "saleNotes"
  >
> & {
  /** `null` borra el idioma de la copia. */
  language?: GameLanguage | null;
};

export type UpdatePlayLogInput = Omit<
  CreatePlayLogInput,
  "sessionId" | "sessionTitle" | "groupId"
>;

interface AppStateContextValue {
  currentUser: UserSummary;
  isBootstrapping: boolean;
  isLibraryLoaded: boolean;
  isLibraryLoading: boolean;
  libraryError: string | null;
  isPlayLogsLoaded: boolean;
  isPlayLogsLoading: boolean;
  playLogsError: string | null;
  isGroupStatsLoading: boolean;
  groupStatsError: string | null;
  users: UserSummary[];
  groups: EnrichedGroup[];
  activeGroupId: string | null;
  activeGroup: EnrichedGroup | null;
  /** Estadísticas del último grupo pedido con ensureGroupStatsLoaded. */
  groupStats: ApiGroupStats | null;
  /** Grupo al que corresponden groupStats / isGroupStatsLoading / groupStatsError. */
  groupStatsGroupId: string | null;
  setActiveGroupId: (groupId: string) => void;
  allGames: Game[];
  library: LibraryGameItem[];
  libraryCount: number;
  sessions: GameSession[];
  playLogs: PlayLog[];
  lastBggSyncLabel: string;
  refreshAll: () => Promise<void>;
  ensureLibraryLoaded: (force?: boolean) => Promise<void>;
  ensurePlayLogsLoaded: (force?: boolean) => Promise<void>;
  ensureGroupStatsLoaded: (
    groupId: string | null,
    force?: boolean,
  ) => Promise<void>;
  // Group actions
  createGroup: (name: string) => Promise<EnrichedGroup>;
  joinGroupByCode: (
    inviteCode: string,
  ) => Promise<{ group: EnrichedGroup; alreadyMember: boolean }>;
  regenerateInviteCode: (groupId: string) => Promise<string>;
  toggleMemberRole: (groupId: string, userId: string) => Promise<void>;
  removeGroupMember: (groupId: string, userId: string) => Promise<void>;
  /** Crea un miembro sin cuenta en el grupo y devuelve su perfil. */
  createManagedMember: (
    groupId: string,
    displayName: string,
  ) => Promise<UserSummary>;
  updateManagedMember: (
    groupId: string,
    userId: string,
    patch: { displayName?: string; archived?: boolean },
  ) => Promise<void>;
  getUserOwnedGameCount: (userId: string) => number;
  getGroupGameCount: (groupId: string) => number;
  // Library & BGG actions
  syncWithBgg: (
    bggUsername?: string,
    forceRefresh?: boolean,
  ) => Promise<BggSyncResponse["sync"]>;
  searchBgg: (query: string) => Promise<BggSearchResult[]>;
  importBggGame: (
    bggId: number,
    status?: UserGameStatus,
  ) => Promise<LibraryGameItem>;
  updateLibraryItem: (
    gameId: string,
    patch: LibraryItemPatch,
  ) => Promise<void>;
  removeLibraryItem: (gameId: string) => Promise<void>;
  // Session actions
  createSession: (input: CreateSessionInput) => Promise<GameSession>;
  updateSession: (
    sessionId: string,
    input: UpdateSessionInput,
  ) => Promise<GameSession>;
  cancelSession: (sessionId: string) => Promise<GameSession>;
  reopenSession: (sessionId: string) => Promise<GameSession>;
  deleteSession: (sessionId: string) => Promise<void>;
  joinSessionByToken: (
    inviteToken: string,
    rsvp?: RsvpStatus,
  ) => Promise<GameSession>;
  joinSeriesByShareToken: (
    shareToken: string,
    rsvp?: RsvpStatus,
  ) => Promise<GameSession>;
  advanceSeries: (seriesId: string) => Promise<GameSession>;
  updateSeries: (
    seriesId: string,
    payload: { frequency?: RecurrenceFrequency; isActive?: boolean },
  ) => Promise<{
    series: SessionSeriesSummary;
    activeSessionId: string | null;
  }>;
  loadSessionDetail: (sessionId: string, onCached?: (session: GameSession) => void) => Promise<GameSession>;
  loadSessionPool: (sessionId: string, onCached?: (items: SessionGameItem[]) => void) => Promise<SessionGameItem[]>;
  updateRsvp: (
    sessionId: string,
    userId: string,
    rsvp: RsvpStatus,
    currentSession?: GameSession,
    onOptimistic?: (optimisticSession: GameSession) => void,
  ) => Promise<GameSession>;
  proposeGame: (
    sessionId: string,
    game: Game,
    note?: string,
  ) => Promise<GameSession>;
  removeProposal: (
    sessionId: string,
    proposalId: string,
  ) => Promise<{ session: GameSession; refundedVotesCount: number }>;
  updateProposalStatus: (
    sessionId: string,
    proposalId: string,
    status: ProposalStatus,
  ) => Promise<GameSession>;
  toggleVote: (
    sessionId: string,
    proposalId: string,
    rank?: number,
    currentSession?: GameSession,
    onOptimistic?: (optimisticSession: GameSession) => void,
  ) => Promise<GameSession>;
  toggleSessionLock: (sessionId: string) => Promise<GameSession>;
  // Play log actions
  addPlayLog: (input: CreatePlayLogInput) => Promise<PlayLog>;
  updatePlayLog: (
    playLogId: string,
    input: UpdatePlayLogInput,
  ) => Promise<PlayLog>;
  deletePlayLog: (playLogId: string) => Promise<void>;
  canManagePlayLog: (log: PlayLog) => boolean;
  // Global LogPlayModal trigger
  openLogPlayModal: (prefill?: {
    gameId?: string;
    sessionId?: string;
    sessionTitle?: string;
    groupId?: string | null;
    /** Grupo preseleccionado (editable) en lugar del grupo activo. */
    defaultGroupId?: string;
    playerIds?: string[];
    editLog?: PlayLog;
  }) => void;
  logPlayModalPrefill: {
    open: boolean;
    gameId?: string;
    sessionId?: string;
    sessionTitle?: string;
    groupId?: string | null;
    defaultGroupId?: string;
    playerIds?: string[];
    editLog?: PlayLog;
  };
  closeLogPlayModal: () => void;
}

const ACTIVE_GROUP_STORAGE_KEY = "aquejugamos_active_group";

/**
 * La partida quedó guardada en el celu para mandarse al volver la conexión.
 * Las pantallas lo muestran como aviso, no como error.
 */
export class QueuedOfflineError extends Error {
  constructor() {
    super("Sin conexión: la partida se guardó y se manda sola cuando vuelva la red.");
    this.name = "QueuedOfflineError";
  }
}

function hasPendingOutbox(): boolean {
  return getOutboxItems().some((item) => item.status === "pending");
}

function pendingOps(): OutboxOp[] {
  return getOutboxItems()
    .filter((item) => item.status === "pending")
    .map((item) => item.op);
}

/** La juntada guardada más la asistencia y los votos que todavía no se mandaron. */
function applyPendingSessionOps(session: GameSession, user: UserSummary): GameSession {
  let next = session;
  for (const op of pendingOps()) {
    if (op.kind === "session.rsvp" && op.sessionId === session.id) {
      next = applyOptimisticRsvp(next, user, op.rsvp);
    } else if (op.kind === "session.vote" && op.sessionId === session.id) {
      next = applyOptimisticVote(next, op.proposalId, op.remove, op.rank);
    }
  }
  return next;
}

/** Las partidas guardadas más las ediciones y borrados que todavía no se mandaron. */
function applyPendingPlayLogOps(
  logs: PlayLog[],
  findUser: (id: string) => UserSummary | undefined,
  findGame: (id: string | undefined) => Game | undefined,
): PlayLog[] {
  let next = logs;
  for (const op of pendingOps()) {
    if (op.kind === "playLog.remove") {
      next = next.filter((l) => l.id !== op.playLogId);
    } else if (op.kind === "playLog.update") {
      next = next.map((l) =>
        l.id === op.playLogId ? patchPlayLog(l, op.input, findUser, findGame) : l,
      );
    }
  }
  return next;
}

function patchPlayLog(
  log: PlayLog,
  input: PlayLogPayload,
  findUser: (id: string) => UserSummary | undefined,
  findGame: (id: string | undefined) => Game | undefined,
): PlayLog {
  return {
    ...log,
    game: findGame(input.gameId) ?? log.game,
    playedAt: input.playedAt ?? log.playedAt,
    durationMinutes: input.durationMinutes ?? log.durationMinutes,
    notes: input.notes ?? undefined,
    players: input.players.map((p) => {
      const user = log.players.find((lp) => lp.user.id === p.userId)?.user ?? findUser(p.userId);
      return {
        user: user ?? { id: p.userId, displayName: "Jugador", initials: "?", accentColor: "#1E4D3B" },
        score: p.score ?? undefined,
        isWinner: Boolean(p.isWinner),
      };
    }),
  };
}

/** La ludoteca guardada más los cambios que todavía no se mandaron. */
function applyPendingLibraryOps(items: LibraryGameItem[]): LibraryGameItem[] {
  const ops: OutboxOp[] = getOutboxItems()
    .filter((item) => item.status === "pending")
    .map((item) => item.op);
  if (ops.length === 0) return items;
  let next = items;
  for (const op of ops) {
    if (op.kind === "library.remove") {
      next = next.filter((item) => item.id !== op.gameId);
    } else if (op.kind === "library.update") {
      const patch = (op.patch ?? { status: op.status }) as Partial<LibraryGameItem> & {
        language?: string | null;
      };
      next = next.map((item) =>
        item.id === op.gameId
          ? ({
              ...item,
              ...patch,
              language: patch.language === null ? undefined : (patch.language ?? item.language),
            } as LibraryGameItem)
          : item,
      );
    }
  }
  return next;
}

const GUEST_USER: UserSummary = {
  id: "",
  displayName: "Invitado",
  initials: "IN",
  accentColor: "#1E4D3B",
};

const AppStateContext: Context<AppStateContextValue | null> =
  createContext<AppStateContextValue | null>(null);

function formatRelativeSync(isoDate: string | null | undefined): string {
  if (!isoDate) return "Nunca sincronizada";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "Sincronizada";
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Recién ahora";
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  return `Hace ${diffDays} ${diffDays === 1 ? "día" : "días"}`;
}

function mergeSessionListPreservingDetails(
  prev: GameSession[],
  incomingList: GameSession[],
  rawCountsById: Map<string, number>,
): GameSession[] {
  const prevById = new Map(prev.map((s) => [s.id, s]));
  return incomingList.map((item) => {
    const existing = prevById.get(item.id);
    if (!existing?.isDetailLoaded) {
      return item;
    }
    const expectedProposalsCount = rawCountsById.get(item.id);
    const prevGoingKey = existing.participants
      .filter((p) => p.rsvp === "going")
      .map((p) => p.user.id)
      .sort()
      .join(",");
    const nextGoingKey = item.participants
      .filter((p) => p.rsvp === "going")
      .map((p) => p.user.id)
      .sort()
      .join(",");

    if (
      expectedProposalsCount !== undefined &&
      expectedProposalsCount === existing.proposals.length &&
      existing.status === item.status &&
      prevGoingKey === nextGoingKey
    ) {
      const nextMaxProposals = item.maxProposalsPerUser ?? null;
      const nextProposalsRemaining =
        nextMaxProposals !== null && existing.userProposalsCount !== undefined
          ? Math.max(0, nextMaxProposals - existing.userProposalsCount)
          : null;

      return {
        ...existing,
        title: item.title,
        scheduledAt: item.scheduledAt,
        location: item.location,
        maxVotesPerUser: item.maxVotesPerUser,
        maxProposalsPerUser: nextMaxProposals,
        proposalsRemaining: nextProposalsRemaining,
        canManageSession: item.canManageSession,
        series: item.series,
        participants: item.participants,
      };
    }
    return item;
  });
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const {
    firebaseUser,
    backendUser,
    initialBootstrap,
    isAuthenticated,
    isGuestSession,
    loading: authLoading,
    backendSyncStatus,
    openAuthModal,
    refreshBackendSync,
  } = useAuth();

  const isRegisteredReady = isAuthenticated && backendUser !== null;
  const isInvitedGuestReady = isGuestSession && backendUser !== null;

  const currentUser = useMemo<UserSummary>(() => {
    if (backendUser) {
      return {
        ...mapUserSummary(backendUser),
        avatarUrl: backendUser.avatarUrl ?? firebaseUser?.photoURL ?? undefined,
      };
    }
    if (firebaseUser) {
      const displayName =
        firebaseUser.displayName?.trim() ||
        firebaseUser.email?.split("@")[0] ||
        "Jugador";
      return {
        id: firebaseUser.uid,
        displayName,
        avatarUrl: firebaseUser.photoURL ?? undefined,
        initials: getInitials(displayName),
        accentColor: "#1E4D3B",
      };
    }
    return GUEST_USER;
  }, [backendUser, firebaseUser]);

  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [isLibraryLoaded, setIsLibraryLoaded] = useState(false);
  const [isLibraryLoading, setIsLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [isPlayLogsLoaded, setIsPlayLogsLoaded] = useState(false);
  const [isPlayLogsLoading, setIsPlayLogsLoading] = useState(false);
  const [playLogsError, setPlayLogsError] = useState<string | null>(null);
  const [isGroupStatsLoading, setIsGroupStatsLoading] = useState(false);
  const [groupStatsError, setGroupStatsError] = useState<string | null>(null);
  const [groups, setGroups] = useState<EnrichedGroup[]>([]);
  const [activeGroupId, setActiveGroupIdState] = useState<string | null>(null);
  // En la app el grupo activo se guarda en AsyncStorage (no hay localStorage).
  const activeGroupTouchedRef = useRef(false);
  useEffect(() => {
    AsyncStorage.getItem(ACTIVE_GROUP_STORAGE_KEY)
      .then((stored) => {
        if (stored && !activeGroupTouchedRef.current) setActiveGroupIdState(stored);
      })
      .catch(() => undefined);
  }, []);
  const [groupStats, setGroupStats] = useState<ApiGroupStats | null>(null);
  const [groupStatsGroupId, setGroupStatsGroupId] = useState<string | null>(
    null,
  );
  const [library, setLibrary] = useState<LibraryGameItem[]>([]);
  const [libraryCount, setLibraryCount] = useState(0);
  const [sessions, setSessions] = useState<GameSession[]>([]);
  const [playLogs, setPlayLogs] = useState<PlayLog[]>([]);
  const [logPlayModalPrefill, setLogPlayModalPrefill] = useState<{
    open: boolean;
    gameId?: string;
    sessionId?: string;
    sessionTitle?: string;
    groupId?: string | null;
    defaultGroupId?: string;
    playerIds?: string[];
    editLog?: PlayLog;
  }>({ open: false });

  const sessionsRef = useRef<GameSession[]>(sessions);
  sessionsRef.current = sessions;
  const libraryRef = useRef<LibraryGameItem[]>(library);
  libraryRef.current = library;

  const authEpochRef = useRef(0);
  // Grupo cuyas estadísticas se exponen (lo fija ensureGroupStatsLoaded).
  const statsGroupIdRef = useRef<string | null>(null);
  const appliedBootstrapVersionRef = useRef(0);
  const libraryLoadedRef = useRef(false);
  const librarySeqRef = useRef(0);
  const libraryInFlightRef = useRef<Promise<void> | null>(null);
  const playLogsLoadedRef = useRef(false);
  const playLogsSeqRef = useRef(0);
  const playLogsInFlightRef = useRef<Promise<void> | null>(null);
  const statsCacheByGroupRef = useRef(new Map<string, ApiGroupStats>());
  // Copias guardadas en el celu, para mostrar algo al volver a un grupo mientras se actualiza.
  const statsDiskByGroupRef = useRef(new Map<string, ApiGroupStats>());
  const statsSeqByGroupRef = useRef(new Map<string, number>());
  const statsInFlightByGroupRef = useRef(new Map<string, Promise<void>>());

  const commitSessions = useCallback(
    (updater: (prev: GameSession[]) => GameSession[]) => {
      const next = updater(sessionsRef.current);
      sessionsRef.current = next;
      setSessions(next);
    },
    [],
  );

  // Cuentan los cambios locales: una respuesta pedida antes de un cambio no lo pisa.
  const libraryMutationsRef = useRef(0);
  const playLogsMutationsRef = useRef(0);

  const commitLibrary = useCallback(
    (updater: (prev: LibraryGameItem[]) => LibraryGameItem[]) => {
      libraryMutationsRef.current += 1;
      const next = updater(libraryRef.current);
      libraryRef.current = next;
      setLibrary(next);
    },
    [],
  );

  const ensureRegistered = useCallback(() => {
    if (!isAuthenticated) {
      openAuthModal("signin");
      throw new ApiError(
        403,
        "GUEST_ACTION_FORBIDDEN",
        "Iniciá sesión o creá tu cuenta para realizar esta acción.",
      );
    }
    if (!backendUser) {
      const isConnecting =
        backendSyncStatus === "idle" || backendSyncStatus === "syncing";
      throw new ApiError(
        503,
        "BACKEND_NOT_SYNCED",
        isConnecting
          ? "Todavía estamos cargando tu cuenta. Esperá un momento y volvé a intentar."
          : "No pudimos conectarnos con el servidor. Revisá tu conexión e intentá de nuevo.",
      );
    }
  }, [isAuthenticated, backendUser, backendSyncStatus, openAuthModal]);

  const ensureSessionAccess = useCallback(() => {
    if (isRegisteredReady || isInvitedGuestReady) {
      return;
    }
    if (!isAuthenticated && !isGuestSession) {
      openAuthModal("signin");
      throw new ApiError(401, "AUTH_REQUIRED", "Iniciá sesión para continuar.");
    }
    const isConnecting =
      backendSyncStatus === "idle" || backendSyncStatus === "syncing";
    throw new ApiError(
      503,
      "BACKEND_NOT_SYNCED",
      isConnecting
        ? "Todavía estamos conectando tu perfil. Esperá un momento y volvé a intentar."
        : "No pudimos conectarnos con el servidor. Revisá tu conexión e intentá de nuevo.",
    );
  }, [
    isRegisteredReady,
    isInvitedGuestReady,
    isAuthenticated,
    isGuestSession,
    backendSyncStatus,
    openAuthModal,
  ]);

  const setActiveGroupId = useCallback((groupId: string) => {
    activeGroupTouchedRef.current = true;
    setActiveGroupIdState(groupId);
    void AsyncStorage.setItem(ACTIVE_GROUP_STORAGE_KEY, groupId).catch(() => undefined);
  }, []);

  const activeGroup = useMemo(() => {
    if (groups.length === 0) return null;
    return groups.find((g) => g.id === activeGroupId) ?? groups[0]!;
  }, [groups, activeGroupId]);


  const ensureLibraryLoaded = useCallback(
    async (force = false): Promise<void> => {
      if (!isRegisteredReady) return;
      if (!force && libraryLoadedRef.current) return;
      if (!force && libraryInFlightRef.current) {
        return libraryInFlightRef.current;
      }

      const epoch = authEpochRef.current;
      const seq = ++librarySeqRef.current;
      let task!: Promise<void>;
      task = (async () => {
        setIsLibraryLoading(true);
        setLibraryError(null);
        try {
          // Lo guardado en el celu se muestra al instante y se actualiza por detrás.
          const mutationsAtStart = libraryMutationsRef.current;
          await cachedThenFresh(
            "library",
            () => libraryApi.list(),
            (res, fromCache) => {
              if (authEpochRef.current !== epoch || librarySeqRef.current !== seq) {
                return;
              }
              // Hubo cambios locales mientras tanto: la respuesta (o la copia) ya está vieja.
              if (libraryMutationsRef.current !== mutationsAtStart && (!fromCache || libraryLoadedRef.current)) {
                return;
              }
              const mapped = applyPendingLibraryOps(res.items.map(mapLibraryItem));
              libraryRef.current = mapped;
              setLibrary(mapped);
              setLibraryCount(mapped.length);
              libraryLoadedRef.current = true;
              setIsLibraryLoaded(true);
            },
          );
        } catch (err) {
          if (authEpochRef.current !== epoch || librarySeqRef.current !== seq) {
            return;
          }
          setLibraryError(
            err instanceof ApiError
              ? err.message
              : "No pudimos cargar tu ludoteca. Intentá nuevamente.",
          );
        } finally {
          if (librarySeqRef.current === seq) {
            libraryInFlightRef.current = null;
            if (authEpochRef.current === epoch) {
              setIsLibraryLoading(false);
            }
          }
        }
      })();

      libraryInFlightRef.current = task;
      return task;
    },
    [isRegisteredReady],
  );

  const ensurePlayLogsLoaded = useCallback(
    async (force = false): Promise<void> => {
      if (!isRegisteredReady) return;
      if (!force && playLogsLoadedRef.current) return;
      if (!force && playLogsInFlightRef.current) {
        return playLogsInFlightRef.current;
      }

      const epoch = authEpochRef.current;
      const seq = ++playLogsSeqRef.current;
      let task!: Promise<void>;
      task = (async () => {
        setIsPlayLogsLoading(true);
        setPlayLogsError(null);
        try {
          const mutationsAtStart = playLogsMutationsRef.current;
          await cachedThenFresh(
            "playLogs",
            () => playLogsApi.list(),
            (res, fromCache) => {
              if (
                authEpochRef.current !== epoch ||
                playLogsSeqRef.current !== seq
              ) {
                return;
              }
              // Hubo cambios locales mientras tanto: la respuesta (o la copia) ya está vieja.
              if (playLogsMutationsRef.current !== mutationsAtStart && (!fromCache || playLogsLoadedRef.current)) {
                return;
              }
              setPlayLogs(
                applyPendingPlayLogOps(
                  res.playLogs.map(mapPlayLog),
                  (id) => usersRef.current.find((u) => u.id === id),
                  (id) => allGamesRef.current.find((g) => g.id === id),
                ),
              );
              playLogsLoadedRef.current = true;
              setIsPlayLogsLoaded(true);
            },
          );
        } catch (err) {
          if (
            authEpochRef.current !== epoch ||
            playLogsSeqRef.current !== seq
          ) {
            return;
          }
          setPlayLogsError(
            err instanceof ApiError
              ? err.message
              : "No pudimos cargar el historial de partidas.",
          );
        } finally {
          if (playLogsSeqRef.current === seq) {
            playLogsInFlightRef.current = null;
            if (authEpochRef.current === epoch) {
              setIsPlayLogsLoading(false);
            }
          }
        }
      })();

      playLogsInFlightRef.current = task;
      return task;
    },
    [isRegisteredReady],
  );

  const ensureGroupStatsLoaded = useCallback(
    async (groupId: string | null, force = false): Promise<void> => {
      if (!isRegisteredReady || !groupId) {
        statsGroupIdRef.current = null;
        setGroupStatsGroupId(null);
        setGroupStats(null);
        setGroupStatsError(null);
        setIsGroupStatsLoading(false);
        return;
      }

      // El último grupo pedido pasa a ser el que se expone; al cambiar de foco
      // se muestra lo cacheado (o nada) mientras carga.
      if (statsGroupIdRef.current !== groupId) {
        statsGroupIdRef.current = groupId;
        setGroupStatsGroupId(groupId);
        const shown =
          statsCacheByGroupRef.current.get(groupId) ?? statsDiskByGroupRef.current.get(groupId) ?? null;
        setGroupStats(shown);
        setGroupStatsError(null);
        setIsGroupStatsLoading(!shown && statsInFlightByGroupRef.current.has(groupId));
      }

      if (!force && statsCacheByGroupRef.current.has(groupId)) {
        setGroupStats(statsCacheByGroupRef.current.get(groupId)!);
        setGroupStatsError(null);
        setIsGroupStatsLoading(false);
        return;
      }

      const existingTask = statsInFlightByGroupRef.current.get(groupId);
      if (!force && existingTask) {
        // Si ya se ve la copia del celu, no se tapa con el esqueleto.
        setIsGroupStatsLoading(!statsDiskByGroupRef.current.has(groupId));
        setGroupStatsError(null);
        return existingTask;
      }

      const epoch = authEpochRef.current;
      const seq = (statsSeqByGroupRef.current.get(groupId) ?? 0) + 1;
      statsSeqByGroupRef.current.set(groupId, seq);

      const task = (async () => {
        if (statsGroupIdRef.current === groupId) {
          setIsGroupStatsLoading(true);
          setGroupStatsError(null);
        }
        try {
          await cachedThenFresh(
            `groupStats:${groupId}`,
            () => playLogsApi.getGroupStats(groupId),
            ({ stats }, fromCache) => {
              if (
                authEpochRef.current !== epoch ||
                statsSeqByGroupRef.current.get(groupId) !== seq
              ) {
                return;
              }
              // La copia del celu no se toma como "ya cargado": se sigue pidiendo la nueva.
              if (fromCache) statsDiskByGroupRef.current.set(groupId, stats);
              else statsCacheByGroupRef.current.set(groupId, stats);
              if (statsGroupIdRef.current === groupId) {
                setGroupStats(stats);
                setGroupStatsError(null);
                if (fromCache) setIsGroupStatsLoading(false);
              }
            },
          );
        } catch (err) {
          if (
            authEpochRef.current !== epoch ||
            statsSeqByGroupRef.current.get(groupId) !== seq
          ) {
            return;
          }
          if (statsGroupIdRef.current === groupId) {
            setGroupStats(null);
            setGroupStatsError(
              err instanceof ApiError
                ? err.message
                : "No pudimos cargar las estadísticas del grupo.",
            );
          }
        } finally {
          if (
            authEpochRef.current === epoch &&
            statsSeqByGroupRef.current.get(groupId) === seq
          ) {
            statsInFlightByGroupRef.current.delete(groupId);
            if (statsGroupIdRef.current === groupId) {
              setIsGroupStatsLoading(false);
              // Si al final no quedó nada para mostrar (ni nuevo ni guardado), que se vea un error con "Reintentar".
              if (
                !statsCacheByGroupRef.current.has(groupId) &&
                !statsDiskByGroupRef.current.has(groupId)
              ) {
                setGroupStatsError((prev) => prev ?? "No pudimos cargar las estadísticas del grupo.");
              } else if (!statsCacheByGroupRef.current.has(groupId)) {
                setGroupStats(statsDiskByGroupRef.current.get(groupId)!);
              }
            }
          }
        }
      })();

      statsInFlightByGroupRef.current.set(groupId, task);
      return task;
    },
    [isRegisteredReady],
  );

  const refreshAll = useCallback(async () => {
    if (!isRegisteredReady && !isInvitedGuestReady) {
      setGroups([]);
      commitLibrary(() => []);
      setLibraryCount(0);
      commitSessions(() => []);
      setPlayLogs([]);
      setGroupStats(null);
      statsGroupIdRef.current = null;
      setGroupStatsGroupId(null);
      statsInFlightByGroupRef.current.clear();
      libraryLoadedRef.current = false;
      setIsLibraryLoaded(false);
      playLogsLoadedRef.current = false;
      setIsPlayLogsLoaded(false);
      statsCacheByGroupRef.current.clear();
      statsDiskByGroupRef.current.clear();
      setIsBootstrapping(false);
      return;
    }

    const epoch = authEpochRef.current;
    setIsBootstrapping(true);
    try {
      if (isInvitedGuestReady && !isRegisteredReady) {
        const sessionsRes = await sessionsApi.list();
        if (authEpochRef.current !== epoch) return;
        const countsMap = new Map(
          sessionsRes.sessions.map((s) => [s.id, s.proposalsCount]),
        );
        const mappedList = sessionsRes.sessions.map(mapSessionListItem);
        setGroups([]);
        commitLibrary(() => []);
        setLibraryCount(0);
        setPlayLogs([]);
        setGroupStats(null);
        statsGroupIdRef.current = null;
        setGroupStatsGroupId(null);
        commitSessions((prev) =>
          mergeSessionListPreservingDetails(prev, mappedList, countsMap),
        );
        return;
      }

      const bootstrapped = await refreshBackendSync();
      void bootstrapped;
    } catch {
      // Mantenemos el estado actual si falla una recarga en segundo plano
    } finally {
      if (authEpochRef.current === epoch) {
        setIsBootstrapping(false);
      }
    }
  }, [
    isRegisteredReady,
    isInvitedGuestReady,
    refreshBackendSync,
    commitLibrary,
    commitSessions,
  ]);

  const authIdentityKey = isRegisteredReady
    ? `user:${backendUser?.id ?? ""}`
    : isInvitedGuestReady
      ? "guest"
      : "anon";
  const prevAuthIdentityRef = useRef(authIdentityKey);

  // CRITICAL: Run identity-transition invalidation inside useLayoutEffect so it
  // executes BEFORE any child component's passive useEffect (e.g. LibraryPage,
  // HistoryPage, SessionRoomPage) fires ensureLibraryLoaded / ensurePlayLogsLoaded.
  // Also only invalidate/reset when leaving a non-"anon" session (sign-out,
  // guest -> registered, or user A -> user B), never on initial "anon" -> "user" load.
  useLayoutEffect(() => {
    if (authLoading) return;
    if (prevAuthIdentityRef.current === authIdentityKey) return;

    const prevIdentity = prevAuthIdentityRef.current;
    prevAuthIdentityRef.current = authIdentityKey;

    if (prevIdentity !== "anon") {
      authEpochRef.current += 1;
      appliedBootstrapVersionRef.current = 0;
      libraryLoadedRef.current = false;
      setIsLibraryLoaded(false);
      librarySeqRef.current += 1;
      libraryInFlightRef.current = null;
      playLogsLoadedRef.current = false;
      setIsPlayLogsLoaded(false);
      playLogsSeqRef.current += 1;
      playLogsInFlightRef.current = null;
      statsCacheByGroupRef.current.clear();
      statsDiskByGroupRef.current.clear();
      statsInFlightByGroupRef.current.clear();
      statsGroupIdRef.current = null;
      setGroupStatsGroupId(null);
      setIsLibraryLoading(false);
      setIsPlayLogsLoading(false);
      setIsGroupStatsLoading(false);
      setLibraryError(null);
      setPlayLogsError(null);
      setGroupStatsError(null);
      setGroups([]);
      commitLibrary(() => []);
      setLibraryCount(0);
      commitSessions(() => []);
      setPlayLogs([]);
      setGroupStats(null);
    }
  }, [authLoading, authIdentityKey, commitLibrary, commitSessions]);

  // Hydrate immediately from AuthContext's single /api/auth/bootstrap response (0 extra network calls!)
  useEffect(() => {
    if (authLoading) return;

    // Con una cuenta ya cargada (la guardada en el celu o la anterior) no se espera
    // al servidor: se muestra y se actualiza cuando llega el bootstrap nuevo.
    if (
      isAuthenticated &&
      !initialBootstrap &&
      (backendSyncStatus === "idle" || backendSyncStatus === "syncing")
    ) {
      setIsBootstrapping(true);
      return;
    }

    if (!isRegisteredReady && !isInvitedGuestReady) {
      setIsBootstrapping(false);
      return;
    }

    if (
      initialBootstrap &&
      initialBootstrap.version !== appliedBootstrapVersionRef.current
    ) {
      appliedBootstrapVersionRef.current = initialBootstrap.version;
      const mappedGroups = initialBootstrap.groups.map(mapGroup);
      const countsMap = new Map(
        initialBootstrap.sessions.map((s) => [s.id, s.proposalsCount]),
      );
      const mappedSessions = initialBootstrap.sessions.map(mapSessionListItem);

      setGroups(mappedGroups);
      setLibraryCount(initialBootstrap.libraryCount);
      commitSessions((prev) =>
        mergeSessionListPreservingDetails(prev, mappedSessions, countsMap),
      );
      setActiveGroupIdState((prev) => {
        if (prev && mappedGroups.some((g) => g.id === prev)) {
          return prev;
        }
        return mappedGroups[0]?.id ?? null;
      });
      setIsBootstrapping(false);
      return;
    }

    // Guest session joined dynamically via /api/auth/guest-join (without initialBootstrap)
    if (isInvitedGuestReady && !isRegisteredReady && !initialBootstrap) {
      void refreshAll();
      return;
    }

    setIsBootstrapping(false);
  }, [
    authLoading,
    authIdentityKey,
    isAuthenticated,
    isRegisteredReady,
    isInvitedGuestReady,
    backendSyncStatus,
    initialBootstrap,
    refreshAll,
    commitLibrary,
    commitSessions,
  ]);

  const users = useMemo<UserSummary[]>(() => {
    const map = new Map<string, UserSummary>();
    if (currentUser.id) {
      map.set(currentUser.id, currentUser);
    }
    for (const group of groups) {
      for (const m of group.members) {
        if (m.archived) continue;
        map.set(m.user.id, m.user);
      }
    }
    return Array.from(map.values());
  }, [currentUser, groups]);

  const allGames = useMemo<Game[]>(() => {
    const map = new Map<string, Game>();
    for (const item of library) {
      map.set(item.id, item);
    }
    for (const session of sessions) {
      for (const proposal of session.proposals) {
        if (!map.has(proposal.game.id)) {
          map.set(proposal.game.id, proposal.game);
        }
      }
    }
    for (const log of playLogs) {
      if (!map.has(log.game.id)) {
        map.set(log.game.id, log.game);
      }
    }
    return Array.from(map.values());
  }, [library, sessions, playLogs]);
  // Para usarlos dentro de callbacks sin volver a crearlos (p. ej. al recargar el historial).
  const usersRef = useRef(users);
  usersRef.current = users;
  const allGamesRef = useRef(allGames);
  allGamesRef.current = allGames;

  const lastBggSyncLabel = formatRelativeSync(backendUser?.lastBggSyncAt);

  const getUserOwnedGameCount = useCallback(
    (userId: string): number => {
      for (const group of groups) {
        if (userId in group.memberOwnedCounts) {
          return group.memberOwnedCounts[userId] ?? 0;
        }
      }
      if (userId && userId === currentUser.id && libraryLoadedRef.current) {
        return library.filter((g) => g.status === "owned" && !g.isExpansion)
          .length;
      }
      return 0;
    },
    [groups, currentUser.id, library],
  );

  const getGroupGameCount = useCallback(
    (groupId: string): number => {
      return groups.find((g) => g.id === groupId)?.gamesCount ?? 0;
    },
    [groups],
  );

  // =========================================================================
  // Group actions
  // =========================================================================

  const createGroup = useCallback(
    async (name: string): Promise<EnrichedGroup> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { group } = await groupsApi.create(name.trim());
      const mapped = mapGroup(group);
      if (authEpochRef.current !== epoch) return mapped;
      setGroups((prev) => [mapped, ...prev]);
      setActiveGroupId(mapped.id);
      return mapped;
    },
    [ensureRegistered, setActiveGroupId],
  );

  const joinGroupByCode = useCallback(
    async (
      rawCode: string,
    ): Promise<{ group: EnrichedGroup; alreadyMember: boolean }> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { group, alreadyMember } = await groupsApi.join(rawCode.trim());
      const mapped = mapGroup(group);
      if (authEpochRef.current !== epoch) {
        return { group: mapped, alreadyMember };
      }
      setGroups((prev) => {
        const exists = prev.some((g) => g.id === mapped.id);
        return exists
          ? prev.map((g) => (g.id === mapped.id ? mapped : g))
          : [mapped, ...prev];
      });
      setActiveGroupId(mapped.id);
      return { group: mapped, alreadyMember };
    },
    [ensureRegistered, setActiveGroupId],
  );

  const regenerateInviteCode = useCallback(
    async (groupId: string): Promise<string> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { inviteCode } = await groupsApi.regenerateCode(groupId);
      if (authEpochRef.current !== epoch) return inviteCode;
      setGroups((prev) =>
        prev.map((g) => (g.id === groupId ? { ...g, inviteCode } : g)),
      );
      return inviteCode;
    },
    [ensureRegistered],
  );

  const toggleMemberRole = useCallback(
    async (groupId: string, userId: string): Promise<void> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const targetGroup = groups.find((g) => g.id === groupId);
      const targetMember = targetGroup?.members.find(
        (m) => m.user.id === userId,
      );
      if (!targetMember) return;
      const nextRole = targetMember.role === "admin" ? "member" : "admin";

      const { group } = await groupsApi.updateMemberRole(
        groupId,
        userId,
        nextRole,
      );
      if (authEpochRef.current !== epoch) return;
      const mapped = mapGroup(group);
      setGroups((prev) => prev.map((g) => (g.id === groupId ? mapped : g)));
    },
    [ensureRegistered, groups],
  );

  const removeGroupMember = useCallback(
    async (groupId: string, userId: string): Promise<void> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { groupDeleted, group } = await groupsApi.removeMember(
        groupId,
        userId,
      );
      if (authEpochRef.current !== epoch) return;
      statsCacheByGroupRef.current.delete(groupId);

      if (groupDeleted || userId === currentUser.id) {
        setGroups((prev) => {
          const remaining = prev.filter((g) => g.id !== groupId);
          if (activeGroupId === groupId) {
            setActiveGroupIdState(remaining[0]?.id ?? null);
          }
          return remaining;
        });
      } else if (group) {
        const mapped = mapGroup(group);
        setGroups((prev) => prev.map((g) => (g.id === groupId ? mapped : g)));
      }
    },
    [ensureRegistered, currentUser.id, activeGroupId],
  );

  const createManagedMember = useCallback(
    async (groupId: string, displayName: string): Promise<UserSummary> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { group, member } = await groupsApi.createManagedMember(
        groupId,
        displayName.trim(),
      );
      const mapped = mapGroup(group);
      const user = mapUserSummary({ ...member.user, isManaged: true });
      if (authEpochRef.current !== epoch) return user;
      statsCacheByGroupRef.current.delete(groupId);
      setGroups((prev) => prev.map((g) => (g.id === groupId ? mapped : g)));
      return user;
    },
    [ensureRegistered],
  );

  const updateManagedMember = useCallback(
    async (
      groupId: string,
      userId: string,
      patch: { displayName?: string; archived?: boolean },
    ): Promise<void> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { group } = await groupsApi.updateManagedMember(
        groupId,
        userId,
        patch,
      );
      if (authEpochRef.current !== epoch) return;
      statsCacheByGroupRef.current.delete(groupId);
      const mapped = mapGroup(group);
      setGroups((prev) => prev.map((g) => (g.id === groupId ? mapped : g)));
    },
    [ensureRegistered],
  );

  // =========================================================================
  // Library & BGG actions
  // =========================================================================

  const syncWithBgg = useCallback(
    async (
      bggUsername?: string,
      forceRefresh = false,
    ): Promise<BggSyncResponse["sync"]> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { sync } = await bggApi.sync({ bggUsername, forceRefresh });
      if (authEpochRef.current !== epoch) return sync;
      statsCacheByGroupRef.current.clear();
      statsDiskByGroupRef.current.clear();
      await Promise.all([ensureLibraryLoaded(true), refreshBackendSync()]);
      return sync;
    },
    [ensureRegistered, ensureLibraryLoaded, refreshBackendSync],
  );

  const searchBgg = useCallback(
    async (query: string): Promise<BggSearchResult[]> => {
      ensureRegistered();
      const { results } = await bggApi.search(query);
      return results;
    },
    [ensureRegistered],
  );

  const importBggGame = useCallback(
    async (
      bggId: number,
      status: UserGameStatus = "owned",
    ): Promise<LibraryGameItem> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { item } = await bggApi.importGame(bggId, { status });
      const mapped = mapLibraryItem(item);
      if (authEpochRef.current !== epoch) return mapped;
      statsCacheByGroupRef.current.clear();
      statsDiskByGroupRef.current.clear();

      const exists = libraryRef.current.some((i) => i.id === mapped.id);
      commitLibrary((prev) =>
        prev.some((i) => i.id === mapped.id)
          ? prev.map((i) => (i.id === mapped.id ? mapped : i))
          : [mapped, ...prev],
      );
      if (!exists) {
        setLibraryCount((c) => c + 1);
      }
      return mapped;
    },
    [ensureRegistered, commitLibrary],
  );

  const updateLibraryItem = useCallback(
    async (
      gameId: string,
      patch: LibraryItemPatch,
    ): Promise<void> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      let previousItem: LibraryGameItem | undefined;
      commitLibrary((prev) =>
        prev.map((item) => {
          if (item.id === gameId) {
            previousItem = item;
            const { language, ...rest } = patch;
            return {
              ...item,
              ...rest,
              ...(language !== undefined
                ? { language: language ?? undefined }
                : {}),
              // Igual que el backend: si deja de estar en tu colección, sale de la venta.
              ...(rest.status !== undefined && rest.status !== "owned"
                ? { forSale: false }
                : {}),
            };
          }
          return item;
        }),
      );
      try {
        // Sin conexión el cambio queda en la cola y se manda al volver la red.
        const body = Object.fromEntries(
          Object.entries({
            status: patch.status,
            personalRating: patch.personalRating,
            notes: patch.notes,
            language: patch.language,
            nameEs: patch.nameEs,
            forSale: patch.forSale,
            salePrice: patch.salePrice,
            saleCurrency: patch.saleCurrency,
            saleCondition: patch.saleCondition,
            saleNotes: patch.saleNotes,
          }).filter(([, value]) => value !== undefined),
        );
        await runOrQueue({ kind: "library.update", gameId, patch: body });
        if (authEpochRef.current === epoch && patch.status !== undefined) {
          statsCacheByGroupRef.current.clear();
          statsDiskByGroupRef.current.clear();
        }
      } catch (err) {
        if (authEpochRef.current === epoch && previousItem) {
          const rollback = previousItem;
          commitLibrary((prev) =>
            prev.map((item) => (item.id === gameId ? rollback : item)),
          );
        }
        throw err;
      }
    },
    [ensureRegistered, commitLibrary],
  );

  const removeLibraryItem = useCallback(
    async (gameId: string): Promise<void> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const removedItem = libraryRef.current.find((item) => item.id === gameId);
      await runOrQueue({ kind: "library.remove", gameId });
      if (authEpochRef.current !== epoch) return;
      commitLibrary((prev) => prev.filter((item) => item.id !== gameId));
      setLibraryCount((c) => Math.max(0, c - 1));
      statsCacheByGroupRef.current.clear();
      statsDiskByGroupRef.current.clear();

      if (
        removedItem &&
        removedItem.status === "owned" &&
        !removedItem.isExpansion
      ) {
        setGroups((prev) =>
          prev.map((g) => {
            if (!(currentUser.id in g.memberOwnedCounts)) return g;
            const prevUserOwned = g.memberOwnedCounts[currentUser.id] ?? 0;
            return {
              ...g,
              memberOwnedCounts: {
                ...g.memberOwnedCounts,
                [currentUser.id]: Math.max(0, prevUserOwned - 1),
              },
            };
          }),
        );
      }
    },
    [ensureRegistered, currentUser.id, commitLibrary],
  );

  // =========================================================================
  // Session actions (Delta-first updates)
  // =========================================================================

  const upsertSession = useCallback(
    (updated: GameSession) => {
      commitSessions((prev) => {
        const exists = prev.some((s) => s.id === updated.id);
        return exists
          ? prev.map((s) => (s.id === updated.id ? updated : s))
          : [updated, ...prev];
      });
    },
    [commitSessions],
  );

  const createSession = useCallback(
    async (input: CreateSessionInput): Promise<GameSession> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { session } = await sessionsApi.create({
        groupId: input.groupId,
        title: input.title,
        scheduledAt: input.scheduledAt,
        location: input.location || null,
        votingMode: input.votingMode,
        maxVotesPerUser: input.maxVotesPerUser,
        maxProposalsPerUser: input.maxProposalsPerUser ?? null,
        recurrenceFrequency: input.recurrenceFrequency ?? null,
      });
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return mapped;
    },
    [ensureRegistered, upsertSession],
  );

  const updateSession = useCallback(
    async (
      sessionId: string,
      input: UpdateSessionInput,
    ): Promise<GameSession> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const snapshotBefore = sessionsRef.current.find(
        (s) => s.id === sessionId,
      );
      const { sessionPatch } = await sessionsApi.update(sessionId, input);
      if (authEpochRef.current !== epoch) {
        if (snapshotBefore) {
          return applySessionMetadataPatch(snapshotBefore, sessionPatch);
        }
        throw new ApiError(
          401,
          "SESSION_CHANGED",
          "La sesión de usuario cambió.",
        );
      }
      const existing =
        sessionsRef.current.find((s) => s.id === sessionId) ?? snapshotBefore;
      if (existing) {
        const patched = applySessionMetadataPatch(existing, sessionPatch);
        upsertSession(patched);
        return patched;
      }
      const { session } = await sessionsApi.getDetail(sessionId);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return mapped;
    },
    [ensureRegistered, upsertSession],
  );

  const cancelSession = useCallback(
    async (sessionId: string): Promise<GameSession> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const snapshotBefore = sessionsRef.current.find(
        (s) => s.id === sessionId,
      );
      const { sessionPatch } = await sessionsApi.updateStatus(
        sessionId,
        "cancelled",
      );
      if (authEpochRef.current !== epoch) {
        if (snapshotBefore) {
          return applySessionStatusPatch(snapshotBefore, sessionPatch);
        }
        throw new ApiError(
          401,
          "SESSION_CHANGED",
          "La sesión de usuario cambió.",
        );
      }
      const existing =
        sessionsRef.current.find((s) => s.id === sessionId) ?? snapshotBefore;
      if (existing) {
        const patched = applySessionStatusPatch(existing, sessionPatch);
        upsertSession(patched);
        return patched;
      }
      const { session } = await sessionsApi.getDetail(sessionId);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return mapped;
    },
    [ensureRegistered, upsertSession],
  );

  const reopenSession = useCallback(
    async (sessionId: string): Promise<GameSession> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const snapshotBefore = sessionsRef.current.find(
        (s) => s.id === sessionId,
      );
      const { sessionPatch } = await sessionsApi.updateStatus(
        sessionId,
        "voting",
      );
      if (authEpochRef.current !== epoch) {
        if (snapshotBefore) {
          return applySessionStatusPatch(snapshotBefore, sessionPatch);
        }
        throw new ApiError(
          401,
          "SESSION_CHANGED",
          "La sesión de usuario cambió.",
        );
      }
      const existing =
        sessionsRef.current.find((s) => s.id === sessionId) ?? snapshotBefore;
      if (existing) {
        const patched = applySessionStatusPatch(existing, sessionPatch);
        upsertSession(patched);
        return patched;
      }
      const { session } = await sessionsApi.getDetail(sessionId);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return mapped;
    },
    [ensureRegistered, upsertSession],
  );

  const deleteSession = useCallback(
    async (sessionId: string): Promise<void> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      await sessionsApi.remove(sessionId);
      if (authEpochRef.current !== epoch) return;
      commitSessions((prev) => prev.filter((s) => s.id !== sessionId));
    },
    [ensureRegistered, commitSessions],
  );

  const joinSessionByToken = useCallback(
    async (
      inviteToken: string,
      rsvp: RsvpStatus = "going",
    ): Promise<GameSession> => {
      ensureSessionAccess();
      const epoch = authEpochRef.current;
      const { session } = await sessionsApi.joinByToken(inviteToken, rsvp);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return mapped;
    },
    [ensureSessionAccess, upsertSession],
  );

  const joinSeriesByShareToken = useCallback(
    async (
      shareToken: string,
      rsvp: RsvpStatus = "going",
    ): Promise<GameSession> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { session } = await sessionsApi.joinSeries(shareToken, rsvp);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return mapped;
    },
    [ensureRegistered, upsertSession],
  );

  const advanceSeries = useCallback(
    async (seriesId: string): Promise<GameSession> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const { session } = await sessionsApi.advanceSeries(seriesId);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current !== epoch) return mapped;
      commitSessions((prev) => {
        const archived = prev.map((s) =>
          s.series?.id === seriesId &&
          s.id !== mapped.id &&
          (s.status === "planning" ||
            s.status === "voting" ||
            s.status === "locked")
            ? { ...s, status: "completed" as const }
            : s,
        );
        const exists = archived.some((s) => s.id === mapped.id);
        return exists
          ? archived.map((s) => (s.id === mapped.id ? mapped : s))
          : [mapped, ...archived];
      });
      return mapped;
    },
    [ensureRegistered, commitSessions],
  );

  const updateSeries = useCallback(
    async (
      seriesId: string,
      payload: { frequency?: RecurrenceFrequency; isActive?: boolean },
    ): Promise<{
      series: SessionSeriesSummary;
      activeSessionId: string | null;
    }> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const result = await sessionsApi.updateSeries(seriesId, payload);
      if (authEpochRef.current !== epoch) return result;
      commitSessions((prev) =>
        prev.map((s) => {
          if (s.series?.id !== seriesId) return s;
          const isStaleActive =
            result.activeSessionId !== null &&
            s.id !== result.activeSessionId &&
            (s.status === "planning" ||
              s.status === "voting" ||
              s.status === "locked");
          return {
            ...s,
            series: result.series,
            ...(isStaleActive ? { status: "completed" as const } : {}),
          };
        }),
      );
      return result;
    },
    [ensureRegistered, commitSessions],
  );

  const loadSessionDetail = useCallback(
    async (
      sessionId: string,
      /** Recibe al instante la juntada guardada en el celu, antes que la del servidor. */
      onCached?: (session: GameSession) => void,
    ): Promise<GameSession> => {
      ensureSessionAccess();
      const epoch = authEpochRef.current;
      let fresh: GameSession | null = null;
      let fromDisk: GameSession | null = null;
      // La copia del celu se muestra al instante (si no había detalle en memoria)
      // y la del servidor la reemplaza cuando llega.
      const alreadyLoaded = Boolean(
        sessionsRef.current.find((s) => s.id === sessionId)?.isDetailLoaded,
      );
      try {
        await cachedThenFresh(
          `session:${sessionId}`,
          () => sessionsApi.getDetail(sessionId),
          ({ session }, fromCache) => {
            if (authEpochRef.current !== epoch) return;
            if (!fromCache) {
              fresh = applyPendingSessionOps(mapSessionDetail(session), currentUser);
              upsertSession(fresh);
              return;
            }
            // La copia del celu nunca cuenta como recién cargada.
            fromDisk = { ...mapSessionDetail(session), detailLoadedAt: 0 };
            if (alreadyLoaded) return;
            const shown = applyPendingSessionOps(fromDisk, currentUser);
            upsertSession(shown);
            onCached?.(shown);
          },
        );
      } catch (err) {
        // Ya no existe o no hay acceso: se saca de la lista y del celu.
        if (
          err instanceof ApiError &&
          (err.status === 404 || err.status === 403) &&
          authEpochRef.current === epoch
        ) {
          commitSessions((prev) => prev.filter((s) => s.id !== sessionId));
          void deleteCache(`session:${sessionId}`);
        }
        throw err;
      }
      if (fresh) return fresh;
      if (authEpochRef.current !== epoch) {
        throw new ApiError(401, "SESSION_CHANGED", "La sesión de usuario cambió.");
      }
      // No se pudo actualizar: lo que hay en memoria (puede tener votos recientes) gana
      // sobre la copia del celu. Se recalculan los cambios pendientes al momento.
      const inMemory = sessionsRef.current.find((s) => s.id === sessionId);
      if (inMemory?.isDetailLoaded) return inMemory;
      if (fromDisk) return applyPendingSessionOps(fromDisk, currentUser);
      throw new ApiError(0, "NETWORK_ERROR", OFFLINE_ACTION_MESSAGE);
    },
    [ensureSessionAccess, upsertSession, commitSessions, currentUser],
  );

  const loadSessionPool = useCallback(
    async (
      sessionId: string,
      /** Recibe al instante el pool guardado en el celu, antes que el del servidor. */
      onCached?: (items: SessionGameItem[]) => void,
    ): Promise<SessionGameItem[]> => {
      ensureSessionAccess();
      const epoch = authEpochRef.current;
      let latest: SessionGameItem[] | null = null;
      await cachedThenFresh(
        `pool:${sessionId}`,
        () =>
          sessionsApi.getPool(sessionId, {
            onlyCompatible: false,
            includeExpansions: true,
          }),
        ({ items }, fromCache) => {
          latest = items.map(mapPoolGame);
          if (fromCache) onCached?.(latest);
        },
      );
      if (!latest || authEpochRef.current !== epoch) {
        throw new ApiError(401, "SESSION_CHANGED", "La sesión de usuario cambió.");
      }
      return latest;
    },
    [ensureSessionAccess],
  );

  const updateRsvp = useCallback(
    async (
      sessionId: string,
      _userId: string,
      rsvp: RsvpStatus,
      currentSession?: GameSession,
      onOptimistic?: (optimisticSession: GameSession) => void,
    ): Promise<GameSession> => {
      ensureSessionAccess();
      const epoch = authEpochRef.current;
      const targetSession =
        currentSession ?? sessionsRef.current.find((s) => s.id === sessionId);

      const optimistic = targetSession
        ? applyOptimisticRsvp(targetSession, currentUser, rsvp)
        : null;
      if (optimistic) {
        upsertSession(optimistic);
        onOptimistic?.(optimistic);
      }

      // Sin conexión queda en la cola y se ve como ya hecho.
      const queue = async (): Promise<GameSession> => {
        await queueOffline({
          kind: "session.rsvp",
          sessionId,
          rsvp,
          preview: { sessionTitle: targetSession?.title ?? "Juntada" },
        });
        return optimistic!;
      };
      if (optimistic && (await shouldQueue())) return queue();

      try {
        const { rsvpDelta } = await sessionsApi.updateRsvp(sessionId, rsvp);
        if (authEpochRef.current !== epoch) {
          if (targetSession) {
            return applyRsvpDelta(targetSession, rsvpDelta);
          }
          throw new ApiError(
            401,
            "SESSION_CHANGED",
            "La sesión de usuario cambió.",
          );
        }
        const latestBase =
          sessionsRef.current.find((s) => s.id === sessionId) ?? targetSession;
        if (latestBase) {
          const merged = applyRsvpDelta(latestBase, rsvpDelta);
          upsertSession(merged);
          return merged;
        }
        const { session } = await sessionsApi.getDetail(sessionId);
        const mapped = mapSessionDetail(session);
        if (authEpochRef.current === epoch) {
          upsertSession(mapped);
        }
        return mapped;
      } catch (err) {
        if (optimistic && isNetworkError(err) && authEpochRef.current === epoch) return queue();
        if (authEpochRef.current === epoch && targetSession) {
          upsertSession(targetSession);
        }
        throw err;
      }
    },
    [ensureSessionAccess, currentUser, upsertSession],
  );

  const proposeGame = useCallback(
    async (
      sessionId: string,
      game: Game,
      note?: string,
    ): Promise<GameSession> => {
      ensureSessionAccess();
      const epoch = authEpochRef.current;
      const snapshotBefore = sessionsRef.current.find(
        (s) => s.id === sessionId,
      );
      const delta = await sessionsApi.propose(sessionId, game.id, note);
      if (authEpochRef.current !== epoch) {
        if (snapshotBefore) {
          return applyProposalCreatedDelta(snapshotBefore, delta);
        }
        throw new ApiError(
          401,
          "SESSION_CHANGED",
          "La sesión de usuario cambió.",
        );
      }
      const existing =
        sessionsRef.current.find((s) => s.id === sessionId) ?? snapshotBefore;
      if (existing) {
        const merged = applyProposalCreatedDelta(existing, delta);
        upsertSession(merged);
        return merged;
      }
      const { session } = await sessionsApi.getDetail(sessionId);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return mapped;
    },
    [ensureSessionAccess, upsertSession],
  );

  const removeProposal = useCallback(
    async (
      sessionId: string,
      proposalId: string,
    ): Promise<{ session: GameSession; refundedVotesCount: number }> => {
      ensureSessionAccess();
      const epoch = authEpochRef.current;
      const snapshotBefore = sessionsRef.current.find(
        (s) => s.id === sessionId,
      );
      const delta = await sessionsApi.removeProposal(sessionId, proposalId);
      if (authEpochRef.current !== epoch) {
        if (snapshotBefore) {
          return {
            session: applyProposalDeletedDelta(snapshotBefore, delta),
            refundedVotesCount: delta.refundedVotesCount ?? 0,
          };
        }
        throw new ApiError(
          401,
          "SESSION_CHANGED",
          "La sesión de usuario cambió.",
        );
      }
      const existing =
        sessionsRef.current.find((s) => s.id === sessionId) ?? snapshotBefore;
      if (existing) {
        const merged = applyProposalDeletedDelta(existing, delta);
        upsertSession(merged);
        return {
          session: merged,
          refundedVotesCount: delta.refundedVotesCount ?? 0,
        };
      }
      const { session } = await sessionsApi.getDetail(sessionId);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return {
        session: mapped,
        refundedVotesCount: delta.refundedVotesCount ?? 0,
      };
    },
    [ensureSessionAccess, upsertSession],
  );

  const updateProposalStatus = useCallback(
    async (
      sessionId: string,
      proposalId: string,
      status: ProposalStatus,
    ): Promise<GameSession> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const snapshotBefore = sessionsRef.current.find(
        (s) => s.id === sessionId,
      );
      const delta = await sessionsApi.updateProposalStatus(
        sessionId,
        proposalId,
        status,
      );
      if (authEpochRef.current !== epoch) {
        if (snapshotBefore) {
          return applyProposalStatusDelta(snapshotBefore, delta);
        }
        throw new ApiError(
          401,
          "SESSION_CHANGED",
          "La sesión de usuario cambió.",
        );
      }
      const existing =
        sessionsRef.current.find((s) => s.id === sessionId) ?? snapshotBefore;
      if (existing) {
        const merged = applyProposalStatusDelta(existing, delta);
        upsertSession(merged);
        return merged;
      }
      const { session } = await sessionsApi.getDetail(sessionId);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return mapped;
    },
    [ensureRegistered, upsertSession],
  );

  const toggleVote = useCallback(
    async (
      sessionId: string,
      proposalId: string,
      requestedRank?: number,
      currentSession?: GameSession,
      onOptimistic?: (optimisticSession: GameSession) => void,
    ): Promise<GameSession> => {
      ensureSessionAccess();
      const epoch = authEpochRef.current;
      const targetSession =
        currentSession ?? sessionsRef.current.find((s) => s.id === sessionId);
      const targetProposal = targetSession?.proposals.find(
        (p) => p.id === proposalId,
      );

      const isRanked = targetSession?.votingMode === "ranked_top3";
      const rank = requestedRank ?? 1;
      const shouldRemove = isRanked
        ? Boolean(
            targetProposal?.userVoted && targetProposal?.userRank === rank,
          )
        : Boolean(targetProposal?.userVoted);

      const optimistic = targetSession
        ? applyOptimisticVote(targetSession, proposalId, shouldRemove, rank)
        : null;
      if (optimistic) {
        upsertSession(optimistic);
        onOptimistic?.(optimistic);
      }

      // Sin conexión el voto queda en la cola y se ve como ya hecho.
      const queue = async (): Promise<GameSession> => {
        await queueOffline({
          kind: "session.vote",
          sessionId,
          proposalId,
          remove: shouldRemove,
          rank,
          preview: {
            sessionTitle: targetSession?.title ?? "Juntada",
            gameName: targetProposal?.game.name ?? "un juego",
          },
        });
        return optimistic!;
      };
      if (optimistic && (await shouldQueue())) return queue();

      try {
        const { votes } = shouldRemove
          ? await sessionsApi.removeVote(sessionId, proposalId)
          : await sessionsApi.castVote(sessionId, proposalId, rank);

        if (authEpochRef.current !== epoch) {
          if (targetSession) {
            return applyVotesSnapshot(targetSession, votes);
          }
          throw new ApiError(
            401,
            "SESSION_CHANGED",
            "La sesión de usuario cambió.",
          );
        }

        const latestBase =
          sessionsRef.current.find((s) => s.id === sessionId) ?? targetSession;
        if (latestBase) {
          const merged = applyVotesSnapshot(latestBase, votes);
          upsertSession(merged);
          return merged;
        }

        const { session: detail } = await sessionsApi.getDetail(sessionId);
        const mapped = mapSessionDetail(detail);
        if (authEpochRef.current === epoch) {
          upsertSession(mapped);
        }
        return mapped;
      } catch (err) {
        if (optimistic && isNetworkError(err) && authEpochRef.current === epoch) return queue();
        if (authEpochRef.current === epoch && targetSession) {
          upsertSession(targetSession);
        }
        throw err;
      }
    },
    [ensureSessionAccess, upsertSession],
  );

  const toggleSessionLock = useCallback(
    async (sessionId: string): Promise<GameSession> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const current = sessionsRef.current.find((s) => s.id === sessionId);
      const nextStatus = current?.status === "locked" ? "voting" : "locked";

      const { sessionPatch } = await sessionsApi.updateStatus(
        sessionId,
        nextStatus,
      );
      if (authEpochRef.current !== epoch) {
        if (current) {
          return applySessionStatusPatch(current, sessionPatch);
        }
        throw new ApiError(
          401,
          "SESSION_CHANGED",
          "La sesión de usuario cambió.",
        );
      }
      const existing =
        sessionsRef.current.find((s) => s.id === sessionId) ?? current;
      if (existing) {
        const patched = applySessionStatusPatch(existing, sessionPatch);
        upsertSession(patched);
        return patched;
      }
      const { session } = await sessionsApi.getDetail(sessionId);
      const mapped = mapSessionDetail(session);
      if (authEpochRef.current === epoch) {
        upsertSession(mapped);
      }
      return mapped;
    },
    [ensureRegistered, upsertSession],
  );

  // =========================================================================
  // Play log actions
  // =========================================================================

  const addPlayLog = useCallback(
    async (input: CreatePlayLogInput): Promise<PlayLog> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const resolvedGroupId =
        input.groupId !== undefined ? input.groupId : (activeGroup?.id ?? null);
      // El id lo genera el celu: si se reintenta sin conexión, el backend no la duplica.
      const payload = {
        id: randomUUID(),
        sessionId: input.sessionId ?? null,
        groupId: resolvedGroupId,
        gameId: input.gameId,
        bggId: input.bggId,
        playedAt: input.playedAt,
        durationMinutes: input.durationMinutes,
        notes: input.notes?.trim() || null,
        players: input.players.map((p) => ({
          userId: p.user.id,
          score: p.score ?? null,
          isWinner: p.isWinner,
        })),
      };
      // Encola sin red, con otros cambios pendientes o si el pedido falla por la red
      // (señal débil, timeout): el id lo genera el celu, así que reintentar no duplica.
      const queue = async (): Promise<never> => {
          const game = allGames.find((g) => g.id === input.gameId);
          await runOrQueue({
            kind: "playLog.create",
            input: payload,
            preview: {
              gameName: game?.name ?? "Juego",
              thumbnailUrl: game?.thumbnailUrl ?? game?.imageUrl ?? null,
              groupName: groups.find((g) => g.id === resolvedGroupId)?.name ?? null,
              players: input.players.map((p) => ({
                displayName: p.user.displayName,
                score: p.score ?? null,
                isWinner: p.isWinner,
              })),
            },
          });
          throw new QueuedOfflineError();
      };
      if (!isOnline() || hasPendingOutbox()) await queue();
      let created: Awaited<ReturnType<typeof playLogsApi.create>>;
      try {
        created = await playLogsApi.create(payload);
      } catch (error) {
        if (isNetworkError(error)) await queue();
        throw error;
      }
      const { playLog } = created;
      const mapped = mapPlayLog(playLog);
      if (authEpochRef.current !== epoch) return mapped;
      playLogsMutationsRef.current += 1;
      setPlayLogs((prev) => [mapped, ...prev]);

      if (resolvedGroupId) {
        setGroups((prev) =>
          prev.map((g) =>
            g.id === resolvedGroupId
              ? { ...g, playLogsCount: g.playLogsCount + 1 }
              : g,
          ),
        );
        statsCacheByGroupRef.current.delete(resolvedGroupId);
        if (statsGroupIdRef.current === resolvedGroupId) {
          void ensureGroupStatsLoaded(resolvedGroupId, true);
        }
      }
      return mapped;
    },
    [ensureRegistered, activeGroup, ensureGroupStatsLoaded, groups, allGames],
  );

  const updatePlayLog = useCallback(
    async (playLogId: string, input: UpdatePlayLogInput): Promise<PlayLog> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const payload: PlayLogPayload = {
        gameId: input.gameId,
        bggId: input.bggId,
        playedAt: input.playedAt,
        durationMinutes: input.durationMinutes,
        notes: input.notes?.trim() || null,
        players: input.players.map((p) => ({
          userId: p.user.id,
          score: p.score ?? null,
          isWinner: p.isWinner,
        })),
      };
      const existing = playLogs.find((l) => l.id === playLogId);
      // Sin conexión: se ve editada ya y el cambio queda en la cola.
      const queue = async (): Promise<PlayLog> => {
        const optimistic = patchPlayLog(
          existing!,
          payload,
          (id) => users.find((u) => u.id === id),
          (id) => allGames.find((g) => g.id === id),
        );
        await queueOffline({
          kind: "playLog.update",
          playLogId,
          input: payload,
          preview: {
            gameName: optimistic.game.name,
            thumbnailUrl: optimistic.game.thumbnailUrl || optimistic.game.imageUrl || null,
            groupName: groups.find((g) => g.id === optimistic.groupId)?.name ?? null,
            players: optimistic.players.map((p) => ({
              displayName: p.user.displayName,
              score: p.score ?? null,
              isWinner: p.isWinner,
            })),
          },
        });
        playLogsMutationsRef.current += 1;
        setPlayLogs((prev) => prev.map((l) => (l.id === playLogId ? optimistic : l)));
        return optimistic;
      };
      // Un juego nuevo de BGG hay que importarlo en el servidor: eso sí necesita conexión.
      const canQueue = Boolean(existing && (!input.bggId || input.gameId));
      if (canQueue && (await shouldQueue())) return queue();
      let updated: Awaited<ReturnType<typeof playLogsApi.update>>;
      try {
        updated = await playLogsApi.update(playLogId, payload);
      } catch (err) {
        if (canQueue && isNetworkError(err)) return queue();
        throw err;
      }
      const mapped = mapPlayLog(updated.playLog);
      if (authEpochRef.current !== epoch) return mapped;
      playLogsMutationsRef.current += 1;
      setPlayLogs((prev) => prev.map((l) => (l.id === playLogId ? mapped : l)));

      if (mapped.groupId) {
        statsCacheByGroupRef.current.delete(mapped.groupId);
        if (statsGroupIdRef.current === mapped.groupId) {
          void ensureGroupStatsLoaded(mapped.groupId, true);
        }
      }
      return mapped;
    },
    [ensureRegistered, ensureGroupStatsLoaded, playLogs, users, allGames, groups],
  );

  const canManagePlayLog = useCallback(
    (log: PlayLog): boolean => {
      if (!isAuthenticated || !currentUser.id) return false;
      if (log.createdById === currentUser.id) return true;
      const group = groups.find((g) => g.id === log.groupId);
      return (
        group?.members.some(
          (m) => m.user.id === currentUser.id && m.role === "admin",
        ) ?? false
      );
    },
    [isAuthenticated, currentUser.id, groups],
  );

  const deletePlayLog = useCallback(
    async (playLogId: string): Promise<void> => {
      ensureRegistered();
      const epoch = authEpochRef.current;
      const targetLog = playLogs.find((l) => l.id === playLogId);
      const queue = () =>
        queueOffline({
          kind: "playLog.remove",
          playLogId,
          preview: { gameName: targetLog?.game.name ?? "un juego" },
        });
      if ((await shouldQueue())) {
        await queue();
      } else {
        try {
          await playLogsApi.remove(playLogId);
        } catch (err) {
          if (!isNetworkError(err)) throw err;
          await queue();
        }
      }
      if (authEpochRef.current !== epoch) return;
      playLogsMutationsRef.current += 1;
      setPlayLogs((prev) => prev.filter((l) => l.id !== playLogId));

      const gid = targetLog ? targetLog.groupId : (activeGroup?.id ?? null);
      if (gid) {
        setGroups((prev) =>
          prev.map((g) =>
            g.id === gid
              ? { ...g, playLogsCount: Math.max(0, g.playLogsCount - 1) }
              : g,
          ),
        );
        statsCacheByGroupRef.current.delete(gid);
        if (statsGroupIdRef.current === gid) {
          void ensureGroupStatsLoaded(gid, true);
        }
      }
    },
    [ensureRegistered, playLogs, activeGroup, ensureGroupStatsLoaded],
  );

  const openLogPlayModal: AppStateContextValue["openLogPlayModal"] =
    useCallback(
      (prefill) => {
        if (!isAuthenticated) {
          openAuthModal("signin");
          return;
        }
        setLogPlayModalPrefill({ open: true, ...prefill });
      },
      [isAuthenticated, openAuthModal],
    );

  const closeLogPlayModal = useCallback(() => {
    setLogPlayModalPrefill({ open: false });
  }, []);

  // Cuando se manda la cola de cambios sin conexión, se recargan los datos afectados.
  useEffect(
    () =>
      onOutboxSynced((ops) => {
        if (ops.some((op) => op.kind.startsWith("library."))) void ensureLibraryLoaded(true);
        if (ops.some((op) => op.kind.startsWith("playLog."))) {
          statsCacheByGroupRef.current.clear();
          statsDiskByGroupRef.current.clear();
          void ensurePlayLogsLoaded(true);
        }
        // Las juntadas tocadas se recargan con el resultado real del servidor.
        const sessionIds = new Set(
          ops.flatMap((op) =>
            op.kind === "session.rsvp" || op.kind === "session.vote" ? [op.sessionId] : [],
          ),
        );
        sessionIds.forEach((id) => void loadSessionDetail(id).catch(() => undefined));
      }),
    [ensureLibraryLoaded, ensurePlayLogsLoaded, loadSessionDetail],
  );

  return (
    <AppStateContext.Provider
      value={{
        currentUser,
        isBootstrapping,
        isLibraryLoaded,
        isLibraryLoading,
        libraryError,
        isPlayLogsLoaded,
        isPlayLogsLoading,
        playLogsError,
        isGroupStatsLoading,
        groupStatsError,
        users,
        groups,
        activeGroupId: activeGroup?.id ?? null,
        activeGroup,
        groupStats,
        groupStatsGroupId,
        setActiveGroupId,
        allGames,
        library,
        libraryCount,
        sessions,
        playLogs,
        lastBggSyncLabel,
        refreshAll,
        ensureLibraryLoaded,
        ensurePlayLogsLoaded,
        ensureGroupStatsLoaded,
        createGroup,
        joinGroupByCode,
        regenerateInviteCode,
        toggleMemberRole,
        removeGroupMember,
        createManagedMember,
        updateManagedMember,
        getUserOwnedGameCount,
        getGroupGameCount,
        syncWithBgg,
        searchBgg,
        importBggGame,
        updateLibraryItem,
        removeLibraryItem,
        createSession,
        updateSession,
        cancelSession,
        reopenSession,
        deleteSession,
        joinSessionByToken,
        joinSeriesByShareToken,
        advanceSeries,
        updateSeries,
        loadSessionDetail,
        loadSessionPool,
        updateRsvp,
        proposeGame,
        removeProposal,
        updateProposalStatus,
        toggleVote,
        toggleSessionLock,
        addPlayLog,
        updatePlayLog,
        deletePlayLog,
        canManagePlayLog,
        openLogPlayModal,
        logPlayModalPrefill,
        closeLogPlayModal,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error("useAppState debe usarse dentro de AppStateProvider");
  }
  return ctx;
}
