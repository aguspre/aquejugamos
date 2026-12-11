import {
  AlertCircle,
  Calendar,
  Check,
  Clock,
  Crown,
  Dices,
  Globe2,
  Loader2,
  Search,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { groupsApi, type BggSearchResult } from '../../api/endpoints';
import { mapGroupGame } from '../../api/mappers';
import { UserAvatar } from '../ui/UserAvatar';
import { useAppState } from '../../context/AppStateContext';
import type { Game, PlayLogPlayer, UserSummary } from '../../types/domain';

interface PlayerRowState {
  included: boolean;
  score: string;
  isWinner: boolean;
}

/** Juego elegido para la partida: de la BD (gameId) o de BGG todavía sin importar (bggId). */
interface PickedGame {
  gameId?: string;
  bggId?: number;
  name: string;
  yearPublished: number | null;
  thumbnailUrl: string | null;
  playingTimeMinutes: number | null;
  /** true si no está en la ludoteca de ningún participante (viene de BGG). */
  external: boolean;
}

const PERSONAL_GROUP_VALUE = '__personal__';
const UNSET_GROUP = '__unset__';

const LOCAL_RESULTS_LIMIT = 40;
const BGG_AUTO_SEARCH_DELAY_MS = 600;
const MIN_BGG_QUERY_LENGTH = 2;

function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function toLocalDateInput(iso: string): string {
  const d = new Date(iso);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

function todayInput(): string {
  return toLocalDateInput(new Date().toISOString());
}

function pickedFromGame(game: Game): PickedGame {
  return {
    gameId: game.id,
    name: game.name,
    yearPublished: game.yearPublished || null,
    thumbnailUrl: game.thumbnailUrl || game.imageUrl || null,
    playingTimeMinutes: game.playingTimeMinutes ?? null,
    external: false,
  };
}

function pickedFromBgg(result: BggSearchResult): PickedGame {
  return {
    bggId: result.bggId,
    name: result.name,
    yearPublished: result.yearPublished,
    thumbnailUrl: result.thumbnailUrl,
    playingTimeMinutes: result.playingTimeMinutes,
    external: true,
  };
}

function GameThumb({
  src,
  className,
}: {
  src: string | null;
  className: string;
}) {
  return src ? (
    <img
      src={src}
      alt=""
      className={`${className} shrink-0 rounded-xl object-cover border border-border bg-canvas-subtle`}
    />
  ) : (
    <span
      className={`${className} shrink-0 inline-flex items-center justify-center rounded-xl border border-border bg-canvas-subtle text-ink-subtle`}
    >
      <Dices className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}

export function LogPlayModal() {
  const {
    activeGroup,
    groups,
    currentUser,
    allGames,
    library,
    isLibraryLoading,
    users,
    logPlayModalPrefill,
    ensureLibraryLoaded,
    closeLogPlayModal,
    addPlayLog,
    updatePlayLog,
    searchBgg,
    createManagedMember,
  } = useAppState();

  const {
    open,
    gameId,
    sessionId,
    sessionTitle,
    groupId,
    defaultGroupId: prefillDefaultGroupId,
    playerIds,
    editLog,
  } = logPlayModalPrefill;
  const isEditing = Boolean(editLog);

  // El grupo queda fijo al editar o cuando el modal se abre desde una juntada (prefill de groupId).
  const groupLocked = isEditing || groupId !== undefined;

  // Elección del usuario en el selector. undefined = sin elección: se usa el grupo activo.
  const [groupOverride, setGroupOverride] = useState<string | null | undefined>(
    undefined,
  );
  useEffect(() => {
    if (!open) setGroupOverride(undefined);
  }, [open]);

  // Preselección: el grupo pedido por quien abre el modal (p. ej. el grupo que
  // se está viendo en Historial) si sigue siendo uno de mis grupos; si no, el activo.
  const preferredGroupId = groups.some((g) => g.id === prefillDefaultGroupId)
    ? prefillDefaultGroupId
    : undefined;
  const defaultGroupId = preferredGroupId ?? activeGroup?.id ?? null;
  const overrideIsValid =
    groupOverride === null ||
    (groupOverride !== undefined && groups.some((g) => g.id === groupOverride));

  const effectiveGroupId: string | null = editLog
    ? editLog.groupId
    : groupId !== undefined
      ? groupId
      : overrideIsValid
        ? (groupOverride ?? null)
        : defaultGroupId;
  const canChooseGroup = !groupLocked && groups.length > 0;
  const effectiveGroup =
    groups.find((g) => g.id === effectiveGroupId) ??
    (activeGroup?.id === effectiveGroupId ? activeGroup : null);

  useEffect(() => {
    if (!open) return;
    void ensureLibraryLoaded();
  }, [open, ensureLibraryLoaded]);

  // Catálogo completo del grupo: ludotecas de TODOS los miembros
  const [groupGames, setGroupGames] = useState<Game[]>([]);
  const [groupGamesLoading, setGroupGamesLoading] = useState(false);
  const [groupGamesError, setGroupGamesError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !effectiveGroupId) {
      setGroupGames([]);
      setGroupGamesError(null);
      // Si se canceló una carga en vuelo (cambio a "Personal" o cierre), su
      // .finally no baja el flag: hay que hacerlo acá.
      setGroupGamesLoading(false);
      return;
    }
    let cancelled = false;
    // No mostrar el catálogo del grupo anterior mientras carga el nuevo.
    setGroupGames([]);
    setGroupGamesLoading(true);
    setGroupGamesError(null);
    groupsApi
      .listGames(effectiveGroupId)
      .then(({ games }) => {
        if (!cancelled) setGroupGames(games.map(mapGroupGame));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setGroupGamesError(
          err instanceof ApiError
            ? err.message
            : 'No se pudo cargar la ludoteca del grupo',
        );
      })
      .finally(() => {
        if (!cancelled) setGroupGamesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, effectiveGroupId]);

  // Solo juegos que alguien «tiene» (owned). Sin grupo: tu propia ludoteca.
  const catalog = useMemo<Game[]>(() => {
    const map = new Map<string, Game>();
    for (const g of groupGames) map.set(g.id, g);
    if (!effectiveGroupId) {
      for (const g of library) {
        if (g.status === 'owned' && !map.has(g.id)) map.set(g.id, g);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'es'),
    );
  }, [groupGames, library, effectiveGroupId]);

  const selectableUsers = useMemo<UserSummary[]>(() => {
    const base =
      effectiveGroup && effectiveGroup.members.length > 0
        ? effectiveGroup.members.filter((m) => !m.archived).map((m) => m.user)
        : users;
    if (!editLog) return base;
    const known = new Set(base.map((u) => u.id));
    const extras = editLog.players
      .map((p) => p.user)
      .filter((u) => !known.has(u.id));
    return [...base, ...extras];
  }, [effectiveGroup, users, editLog]);

  const [picked, setPicked] = useState<PickedGame | null>(null);
  const [pickerOpen, setPickerOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [bggResults, setBggResults] = useState<BggSearchResult[]>([]);
  const [bggLoading, setBggLoading] = useState(false);
  const [bggError, setBggError] = useState<string | null>(null);
  const [bggSearchedQuery, setBggSearchedQuery] = useState('');

  const [playedDate, setPlayedDate] = useState(todayInput);
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [notes, setNotes] = useState('');
  const [playerState, setPlayerState] = useState<
    Record<string, PlayerRowState>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Alta al vuelo de un jugador sin cuenta (miembro administrado del grupo).
  const [addingGuest, setAddingGuest] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestSaving, setGuestSaving] = useState(false);
  const [guestError, setGuestError] = useState<string | null>(null);
  // Cambia al abrir/cerrar o cambiar de grupo: descarta respuestas de altas viejas.
  const guestEpochRef = useRef(0);
  useEffect(() => {
    guestEpochRef.current += 1;
    setGuestSaving(false);
    setAddingGuest(false);
    setGuestName('');
    setGuestError(null);
  }, [open, effectiveGroupId]);

  const wasOpenRef = useRef(false);
  const bggRequestRef = useRef(0);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      bggRequestRef.current += 1;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setQuery('');
    setBggResults([]);
    setBggError(null);
    setBggSearchedQuery('');
    setError(null);

    if (editLog) {
      setPicked(pickedFromGame(editLog.game));
      setPickerOpen(false);
      setDurationMinutes(String(editLog.durationMinutes));
      setPlayedDate(toLocalDateInput(editLog.playedAt));
      setNotes(editLog.notes ?? '');
      const rows: Record<string, PlayerRowState> = {};
      for (const user of selectableUsers) {
        const entry = editLog.players.find((p) => p.user.id === user.id);
        rows[user.id] = {
          included: Boolean(entry),
          score: entry?.score !== undefined ? String(entry.score) : '',
          isWinner: entry?.isWinner ?? false,
        };
      }
      setPlayerState(rows);
      return;
    }

    const initialGame = gameId
      ? allGames.find((g) => g.id === gameId)
      : undefined;
    setPicked(initialGame ? pickedFromGame(initialGame) : null);
    setPickerOpen(!initialGame);
    setDurationMinutes(String(initialGame?.playingTimeMinutes ?? 60));
    setPlayedDate(todayInput());
    setNotes('');

    const preselectedSet = new Set(
      playerIds && playerIds.length > 0
        ? playerIds
        : selectableUsers.slice(0, 4).map((u) => u.id),
    );
    const nextRows: Record<string, PlayerRowState> = {};
    for (const user of selectableUsers) {
      nextRows[user.id] = {
        included: preselectedSet.has(user.id),
        score: '',
        isWinner: false,
      };
    }
    setPlayerState(nextRows);
  }, [open, gameId, playerIds, editLog, allGames, selectableUsers]);

  // Al cambiar de grupo en el selector: se conservan los jugadores que siguen
  // disponibles y, si no queda ninguno, se incluye al usuario actual.
  const lastGroupIdRef = useRef<string | null>(UNSET_GROUP);
  useEffect(() => {
    if (!open) {
      lastGroupIdRef.current = UNSET_GROUP;
      return;
    }
    if (lastGroupIdRef.current === UNSET_GROUP) {
      lastGroupIdRef.current = effectiveGroupId;
      return;
    }
    if (lastGroupIdRef.current === effectiveGroupId) return;
    lastGroupIdRef.current = effectiveGroupId;
    setError(null);
    setPlayerState((prev) => {
      const anyIncluded = selectableUsers.some((u) => prev[u.id]?.included);
      if (anyIncluded || !selectableUsers.some((u) => u.id === currentUser.id)) {
        return prev;
      }
      return {
        ...prev,
        [currentUser.id]: { included: true, score: '', isWinner: false },
      };
    });
  }, [open, effectiveGroupId, selectableUsers, currentUser.id]);

  // Si el juego pre-seleccionado llega después de la carga lazy de la ludoteca
  useEffect(() => {
    if (!open || isEditing || picked || !gameId) return;
    const initialGame = catalog.find((g) => g.id === gameId);
    if (initialGame) {
      setPicked(pickedFromGame(initialGame));
      setPickerOpen(false);
      setDurationMinutes(String(initialGame.playingTimeMinutes ?? 60));
    }
  }, [open, isEditing, picked, gameId, catalog]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLogPlayModal();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, closeLogPlayModal]);

  const trimmedQuery = query.trim();
  const normalizedQuery = normalizeText(trimmedQuery);

  const localMatches = useMemo(() => {
    if (!normalizedQuery) return catalog.slice(0, LOCAL_RESULTS_LIMIT);
    const starts: Game[] = [];
    const contains: Game[] = [];
    for (const game of catalog) {
      const name = normalizeText(game.name);
      if (name.startsWith(normalizedQuery)) starts.push(game);
      else if (name.includes(normalizedQuery)) contains.push(game);
    }
    return [...starts, ...contains].slice(0, LOCAL_RESULTS_LIMIT);
  }, [catalog, normalizedQuery]);

  const catalogBggIds = useMemo(
    () => new Set(catalog.map((g) => g.bggId)),
    [catalog],
  );
  // Resultados de BGG que ya existen en el catálogo se muestran como locales, no acá
  const externalResults = useMemo(
    () => bggResults.filter((r) => !catalogBggIds.has(r.bggId)),
    [bggResults, catalogBggIds],
  );

  const catalogStillLoading =
    (isLibraryLoading && catalog.length === 0) || groupGamesLoading;
  // Se recalcula contra el catálogo actual: al cambiar de grupo el juego elegido
  // puede pasar a estar (o dejar de estar) en la ludoteca del nuevo grupo.
  const pickedOutsideCatalog = picked
    ? catalogStillLoading
      ? picked.external
      : !catalog.some(
          (g) =>
            (picked.gameId !== undefined && g.id === picked.gameId) ||
            (picked.bggId !== undefined && g.bggId === picked.bggId),
        )
    : false;
  const canSearchBgg = trimmedQuery.length >= MIN_BGG_QUERY_LENGTH;
  const noLocalMatches = canSearchBgg && localMatches.length === 0;

  const bggPending =
    noLocalMatches &&
    !catalogStillLoading &&
    !bggError &&
    bggSearchedQuery !== trimmedQuery;

  const runBggSearch = async (term: string) => {
    const requestId = ++bggRequestRef.current;
    setBggLoading(true);
    setBggError(null);
    try {
      const results = await searchBgg(term);
      if (bggRequestRef.current !== requestId) return;
      setBggResults(results);
      setBggSearchedQuery(term);
    } catch (err) {
      if (bggRequestRef.current !== requestId) return;
      setBggResults([]);
      setBggSearchedQuery(term);
      setBggError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo buscar en BoardGameGeek',
      );
    } finally {
      if (bggRequestRef.current === requestId) setBggLoading(false);
    }
  };

  // Primero la BD propia; solo si no hay coincidencias se consulta BGG (con debounce)
  useEffect(() => {
    if (!open || !pickerOpen) return;
    if (!noLocalMatches || catalogStillLoading) {
      bggRequestRef.current += 1;
      setBggLoading(false);
      // Un cambio de texto invalida los resultados de BGG de la búsqueda anterior
      if (bggSearchedQuery && bggSearchedQuery !== trimmedQuery) {
        setBggResults([]);
        setBggError(null);
        setBggSearchedQuery('');
      }
      return;
    }
    if (bggSearchedQuery === trimmedQuery) return;
    const timer = window.setTimeout(() => {
      void runBggSearch(trimmedQuery);
    }, BGG_AUTO_SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    pickerOpen,
    noLocalMatches,
    catalogStillLoading,
    trimmedQuery,
    bggSearchedQuery,
  ]);

  if (!open) return null;

  const includedUsers = selectableUsers.filter(
    (u) => playerState[u.id]?.included,
  );

  const toggleUserIncluded = (userId: string) => {
    setPlayerState((prev) => {
      const current = prev[userId] ?? {
        included: false,
        score: '',
        isWinner: false,
      };
      return {
        ...prev,
        [userId]: {
          ...current,
          included: !current.included,
          isWinner: !current.included ? current.isWinner : false,
        },
      };
    });
  };

  const updateScore = (userId: string, score: string) => {
    setPlayerState((prev) => ({
      ...prev,
      [userId]: {
        ...(prev[userId] ?? { included: true, score: '', isWinner: false }),
        score,
      },
    }));
  };

  const toggleWinner = (userId: string) => {
    setPlayerState((prev) => {
      const current = prev[userId] ?? {
        included: true,
        score: '',
        isWinner: false,
      };
      return {
        ...prev,
        [userId]: {
          ...current,
          isWinner: !current.isWinner,
        },
      };
    });
  };

  const choosePicked = (next: PickedGame) => {
    setPicked(next);
    setPickerOpen(false);
    setQuery('');
    setBggResults([]);
    setBggError(null);
    setBggSearchedQuery('');
    if (next.playingTimeMinutes) {
      setDurationMinutes(String(next.playingTimeMinutes));
    }
  };

  const handleAddGuest = async () => {
    const name = guestName.trim();
    if (!name || !effectiveGroup || guestSaving) return;
    const groupIdAtStart = effectiveGroup.id;
    const epoch = guestEpochRef.current;
    setGuestSaving(true);
    setGuestError(null);
    try {
      const user = await createManagedMember(groupIdAtStart, name);
      if (guestEpochRef.current !== epoch) return;
      setPlayerState((prev) => ({
        ...prev,
        [user.id]: { included: true, score: '', isWinner: false },
      }));
      setGuestName('');
      setAddingGuest(false);
    } catch (err) {
      if (guestEpochRef.current !== epoch) return;
      // Si ya existe con ese nombre, se marca el existente en vez de fallar.
      const existing =
        err instanceof ApiError && err.code === 'MANAGED_MEMBER_DUPLICATE_NAME'
          ? selectableUsers.find(
              (u) =>
                u.isManaged &&
                normalizeText(u.displayName) === normalizeText(name),
            )
          : undefined;
      if (existing) {
        setPlayerState((prev) => ({
          ...prev,
          [existing.id]: {
            ...(prev[existing.id] ?? { score: '', isWinner: false }),
            included: true,
          },
        }));
        setGuestName('');
        setAddingGuest(false);
      } else if (
        err instanceof ApiError &&
        err.code === 'MANAGED_MEMBER_DUPLICATE_NAME'
      ) {
        setGuestError(
          'Ya existe un miembro sin cuenta con ese nombre en el grupo. Cerrá y volvé a abrir para ver la lista actualizada.',
        );
      } else {
        setGuestError(
          err instanceof ApiError ? err.message : 'No se pudo agregar el jugador',
        );
      }
    } finally {
      if (guestEpochRef.current === epoch) setGuestSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!picked || includedUsers.length === 0) return;

    const players: PlayLogPlayer[] = includedUsers.map((user) => {
      const row = playerState[user.id]!;
      const numericScore =
        row.score.trim() !== '' && !Number.isNaN(Number(row.score))
          ? Math.round(Number(row.score))
          : undefined;
      return {
        user,
        score: numericScore,
        isWinner: row.isWinner,
      };
    });

    // Al editar, si la fecha no cambió se conserva el instante original
    const playedAt =
      editLog && toLocalDateInput(editLog.playedAt) === playedDate
        ? editLog.playedAt
        : new Date(`${playedDate}T22:00:00`).toISOString();
    const duration = Math.min(
      600,
      Math.max(5, Number(durationMinutes) || picked.playingTimeMinutes || 60),
    );

    setSubmitting(true);
    setError(null);
    try {
      if (editLog) {
        await updatePlayLog(editLog.id, {
          gameId: picked.gameId,
          bggId: picked.gameId ? undefined : picked.bggId,
          playedAt,
          durationMinutes: duration,
          notes,
          players,
        });
      } else {
        await addPlayLog({
          sessionId,
          sessionTitle,
          groupId: effectiveGroupId,
          gameId: picked.gameId,
          bggId: picked.gameId ? undefined : picked.bggId,
          playedAt,
          durationMinutes: duration,
          notes,
          players,
        });
      }

      closeLogPlayModal();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'No se pudo guardar la partida',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const libraryScopeLabel = effectiveGroup
    ? 'de ningún participante del grupo'
    : 'tuya';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-play-title"
    >
      <button
        type="button"
        aria-label="Cerrar modal"
        onClick={closeLogPlayModal}
        className="fixed inset-0 bg-ink/45 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[92dvh] w-full sm:max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-border bg-surface shadow-[var(--shadow-floating)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-terracotta-50 text-terracotta-600">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-xs font-bold text-terracotta-600">
                {isEditing
                  ? 'Editando registro'
                  : sessionTitle
                    ? `Juntada: ${sessionTitle}`
                    : effectiveGroup
                      ? `Grupo: ${effectiveGroup.name}`
                      : 'Partida personal'}
              </span>
              <h2
                id="log-play-title"
                className="font-display text-xl font-semibold text-ink"
              >
                {isEditing
                  ? 'Editar partida jugada'
                  : 'Registrar partida jugada'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={closeLogPlayModal}
            aria-label="Cerrar"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-muted hover:bg-canvas-subtle"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Group selector / context banner */}
        <div
          className={`flex items-center gap-2 border-b border-border px-5 py-2 text-xs ${
            effectiveGroup
              ? 'bg-forest-50/70 text-forest-900'
              : 'bg-canvas-subtle text-ink-muted'
          }`}
        >
          <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {canChooseGroup ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              <label htmlFor="log-play-group" className="shrink-0 font-semibold">
                Guardar en
              </label>
              <select
                id="log-play-group"
                value={effectiveGroupId ?? PERSONAL_GROUP_VALUE}
                onChange={(e) =>
                  setGroupOverride(
                    e.target.value === PERSONAL_GROUP_VALUE
                      ? null
                      : e.target.value,
                  )
                }
                disabled={submitting || guestSaving}
                aria-describedby={
                  effectiveGroup ? undefined : 'log-play-group-help'
                }
                className="min-h-11 min-w-0 max-w-full flex-1 truncate rounded-xl border border-border bg-surface px-2.5 text-base font-bold text-ink focus:border-forest-600 focus:outline-none focus:ring-2 focus:ring-forest-600/15 sm:min-h-9 sm:text-xs"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                    {g.id === activeGroup?.id ? ' (grupo activo)' : ''}
                  </option>
                ))}
                <option value={PERSONAL_GROUP_VALUE}>Personal (sin grupo)</option>
              </select>
              {!effectiveGroup && (
                <span id="log-play-group-help" className="w-full text-[11px]">
                  La ven vos y los jugadores que agregues.
                </span>
              )}
            </div>
          ) : effectiveGroup ? (
            <span className="truncate">
              Se guarda en el grupo <strong>{effectiveGroup.name}</strong>
            </span>
          ) : editLog?.groupId ? (
            <span>Grupo no disponible (ya no formás parte de él)</span>
          ) : (
            <span>Partida personal: no pertenece a ningún grupo</span>
          )}
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto p-5 space-y-5"
        >
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2 text-xs font-semibold text-terracotta-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Game picker */}
          <div className="space-y-2">
            <label
              htmlFor="log-game-search"
              className="flex items-center gap-1.5 text-xs font-bold text-ink-muted"
            >
              <Dices className="h-3.5 w-3.5" aria-hidden="true" />
              Juego
            </label>

            {picked && (
              <div
                className={`flex items-center gap-3 rounded-xl border p-2 ${
                  pickedOutsideCatalog
                    ? 'border-ochre-500/50 bg-ochre-50/60'
                    : 'border-border bg-canvas/50'
                }`}
              >
                <GameThumb src={picked.thumbnailUrl} className="h-11 w-14" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">
                    {picked.name}
                    {picked.yearPublished ? ` (${picked.yearPublished})` : ''}
                  </p>
                  {pickedOutsideCatalog && (
                    <p className="text-[11px] font-semibold text-ochre-700">
                      No está en la ludoteca {libraryScopeLabel}
                    </p>
                  )}
                </div>
                {!pickerOpen && (
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="shrink-0 min-h-9 rounded-lg border border-border bg-surface px-3 text-xs font-bold text-ink-muted hover:bg-canvas-subtle"
                  >
                    Cambiar
                  </button>
                )}
              </div>
            )}

            {pickerOpen && (
              <div className="space-y-2">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
                    aria-hidden="true"
                  />
                  <input
                    id="log-game-search"
                    type="search"
                    autoComplete="off"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      effectiveGroup
                        ? 'Buscá en la ludoteca del grupo…'
                        : 'Buscá en tu ludoteca…'
                    }
                    className="w-full min-h-11 rounded-xl border border-border bg-canvas/60 pl-9 pr-3 text-sm font-semibold text-ink placeholder:font-normal placeholder:text-ink-subtle focus:border-forest-600 focus:bg-surface focus:outline-none"
                  />
                </div>

                <div className="max-h-64 overflow-y-auto rounded-xl border border-border bg-canvas/40">
                  {catalogStillLoading && localMatches.length === 0 ? (
                    <div className="flex items-center justify-center gap-2 p-4 text-xs font-semibold text-ink-muted">
                      <Loader2
                        className="h-4 w-4 animate-spin text-forest-600"
                        aria-hidden="true"
                      />
                      Cargando juegos…
                    </div>
                  ) : localMatches.length > 0 ? (
                    <ul>
                      <li className="sticky top-0 z-10 border-b border-border bg-surface px-3 py-1.5 text-xs font-bold text-ink-subtle">
                        {effectiveGroup ? 'Ludoteca del grupo' : 'Tu ludoteca'}{' '}
                        · {localMatches.length}
                        {localMatches.length === LOCAL_RESULTS_LIMIT ? '+' : ''}
                      </li>
                      {localMatches.map((game) => (
                        <li key={game.id}>
                          <button
                            type="button"
                            onClick={() => choosePicked(pickedFromGame(game))}
                            className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-forest-50 focus:bg-forest-50 focus:outline-none"
                          >
                            <GameThumb
                              src={game.thumbnailUrl || game.imageUrl || null}
                              className="h-9 w-11"
                            />
                            <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
                              {game.name}
                              {game.yearPublished ? (
                                <span className="font-normal text-ink-muted">
                                  {' '}
                                  ({game.yearPublished})
                                </span>
                              ) : null}
                            </span>
                            {picked?.gameId === game.id && (
                              <Check
                                className="h-4 w-4 shrink-0 text-forest-600"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="p-4 text-center text-xs text-ink-muted">
                      {canSearchBgg
                        ? `Ningún juego de ${effectiveGroup ? 'la ludoteca del grupo' : 'tu ludoteca'} coincide con “${trimmedQuery}”.`
                        : 'No hay juegos cargados todavía. Escribí al menos 2 letras para buscar en BoardGameGeek.'}
                    </p>
                  )}
                </div>

                {groupGamesError && (
                  <p
                    role="alert"
                    className="text-[11px] font-semibold text-terracotta-700"
                  >
                    {groupGamesError}. Se muestran solo tus juegos.
                  </p>
                )}

                {/* BGG fallback, shown separately */}
                {canSearchBgg && !catalogStillLoading && (
                  <div className="rounded-xl border border-ochre-500/40 bg-ochre-50/50">
                    <div className="flex items-start gap-2 border-b border-ochre-500/20 px-3 py-2">
                      <Globe2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ochre-600"
                        aria-hidden="true"
                      />
                      <p className="text-[11px] leading-snug text-ink-muted">
                        <strong className="text-ochre-700">
                          Resultados de BoardGameGeek
                        </strong>
                        <br />
                        Estos juegos no están en la ludoteca {libraryScopeLabel}
                        . Se importan al guardar la partida.
                      </p>
                    </div>

                    {bggLoading || bggPending ? (
                      <div className="flex items-center justify-center gap-2 p-3 text-xs font-semibold text-ink-muted">
                        <Loader2
                          className="h-4 w-4 animate-spin text-ochre-600"
                          aria-hidden="true"
                        />
                        Buscando “{trimmedQuery}” en BoardGameGeek…
                      </div>
                    ) : bggError ? (
                      <div role="alert" className="space-y-2 p-3">
                        <p className="text-xs font-semibold text-terracotta-700">
                          {bggError}
                        </p>
                        <button
                          type="button"
                          onClick={() => void runBggSearch(trimmedQuery)}
                          className="min-h-8 rounded-lg bg-ochre-500 px-3 text-xs font-bold text-white hover:bg-ochre-600"
                        >
                          Reintentar
                        </button>
                      </div>
                    ) : bggSearchedQuery === trimmedQuery ? (
                      externalResults.length > 0 ? (
                        <ul className="max-h-52 overflow-y-auto">
                          {externalResults.map((result) => (
                            <li key={result.bggId}>
                              <button
                                type="button"
                                onClick={() =>
                                  choosePicked(pickedFromBgg(result))
                                }
                                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-ochre-50 focus:bg-ochre-50 focus:outline-none"
                              >
                                <GameThumb
                                  src={result.thumbnailUrl}
                                  className="h-9 w-11"
                                />
                                <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
                                  {result.name}
                                  {result.yearPublished ? (
                                    <span className="font-normal text-ink-muted">
                                      {' '}
                                      ({result.yearPublished})
                                    </span>
                                  ) : null}
                                  {result.isExpansion && (
                                    <span className="ml-1.5 rounded bg-canvas-subtle px-1.5 py-0.5 text-[10px] font-bold text-ink-muted">
                                      Expansión
                                    </span>
                                  )}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="p-3 text-center text-xs text-ink-muted">
                          BoardGameGeek tampoco encontró “{trimmedQuery}”.
                        </p>
                      )
                    ) : (
                      <div className="p-3">
                        <button
                          type="button"
                          onClick={() => void runBggSearch(trimmedQuery)}
                          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-ochre-500/50 bg-surface px-3 text-xs font-bold text-ochre-700 hover:bg-ochre-50"
                        >
                          <Search className="h-3.5 w-3.5" aria-hidden="true" />
                          Buscar “{trimmedQuery}” en BoardGameGeek
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {picked && (
                  <button
                    type="button"
                    onClick={() => {
                      setPickerOpen(false);
                      setQuery('');
                    }}
                    className="text-xs font-bold text-ink-muted hover:text-ink"
                  >
                    Mantener “{picked.name}”
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Date & Duration */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="log-date-input"
                className="flex items-center gap-1 text-xs font-bold text-ink-muted"
              >
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                Fecha
              </label>
              <input
                id="log-date-input"
                type="date"
                required
                value={playedDate}
                onChange={(e) => setPlayedDate(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-border bg-canvas/60 px-3 text-sm text-ink num-tabular focus:border-forest-600 focus:bg-surface focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="log-duration-input"
                className="flex items-center gap-1 text-xs font-bold text-ink-muted"
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Duración (min)
              </label>
              <input
                id="log-duration-input"
                type="number"
                min={5}
                max={600}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-border bg-canvas/60 px-3 text-sm text-ink num-tabular focus:border-forest-600 focus:bg-surface focus:outline-none"
              />
            </div>
          </div>

          {/* Players Checklist */}
          <div className="space-y-2.5">
            <span className="block text-xs font-bold text-ink-muted">
              ¿Quiénes jugaron? ({includedUsers.length})
            </span>
            <div className="flex flex-wrap gap-2">
              {selectableUsers.map((user) => {
                const included = Boolean(playerState[user.id]?.included);
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => toggleUserIncluded(user.id)}
                    aria-pressed={included}
                    className={`inline-flex min-h-10 items-center gap-2 rounded-full border pl-1.5 pr-3 text-xs font-bold transition ${
                      included
                        ? 'border-forest-600 bg-forest-50 text-forest-900'
                        : 'border-border bg-canvas/60 text-ink-muted hover:border-border-strong'
                    }`}
                  >
                    <span
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white"
                      style={{ backgroundColor: user.accentColor }}
                    >
                      {included ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        user.initials
                      )}
                    </span>
                    <span>{user.displayName}</span>
                    {user.isManaged && (
                      <span className="text-[10px] font-semibold text-ink-subtle">
                        · sin cuenta
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {effectiveGroup &&
              (addingGuest ? (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <label htmlFor="log-guest-name" className="sr-only">
                      Nombre del jugador sin cuenta
                    </label>
                    <input
                      id="log-guest-name"
                      autoFocus
                      value={guestName}
                      maxLength={40}
                      placeholder="Ej: Abuela Marta"
                      onChange={(e) => setGuestName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddGuest();
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          setAddingGuest(false);
                        }
                      }}
                      aria-describedby="log-guest-help"
                      className="min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-canvas/60 px-3 text-base sm:text-sm text-ink placeholder:text-ink-subtle focus:border-forest-600 focus:bg-surface focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddGuest()}
                      disabled={!guestName.trim() || guestSaving}
                      className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-forest-600 px-3 text-xs font-bold text-white hover:bg-forest-700 disabled:opacity-50"
                    >
                      {guestSaving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Agregar
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddingGuest(false)}
                      aria-label="Cancelar"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-ink-muted hover:bg-canvas-subtle"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <p id="log-guest-help" className="text-[11px] text-ink-subtle">
                    Queda como miembro sin cuenta de{' '}
                    <strong>{effectiveGroup.name}</strong> para próximas partidas.
                  </p>
                  {guestError && (
                    <p role="alert" className="text-xs font-semibold text-terracotta-700">
                      {guestError}
                    </p>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingGuest(true)}
                  disabled={submitting}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg text-xs font-bold text-forest-700 hover:underline disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Agregar jugador sin cuenta
                </button>
              ))}
          </div>

          {/* Scores + Winner Toggle per Player */}
          {includedUsers.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ink-muted">
                  Puntajes y ganador/es
                </span>
                <span className="text-[11px] text-ink-subtle">
                  Tocá la corona para marcar ganador
                </span>
              </div>

              <div className="space-y-2">
                {includedUsers.map((user) => {
                  const row = playerState[user.id]!;
                  return (
                    <div
                      key={user.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-2.5 transition ${
                        row.isWinner
                          ? 'border-ochre-500 bg-ochre-50/70'
                          : 'border-border bg-canvas/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar user={user} className="h-8 w-8 text-xs" />
                        <span className="text-sm font-bold text-ink truncate">
                          {user.displayName}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="number"
                          inputMode="numeric"
                          placeholder="Pts"
                          aria-label={`Puntaje de ${user.displayName}`}
                          value={row.score}
                          onChange={(e) => updateScore(user.id, e.target.value)}
                          className="w-20 min-h-9 rounded-lg border border-border bg-surface px-2.5 text-right text-sm font-bold text-ink num-tabular placeholder:font-normal placeholder:text-ink-subtle focus:border-forest-600 focus:outline-none"
                        />

                        <button
                          type="button"
                          onClick={() => toggleWinner(user.id)}
                          aria-pressed={row.isWinner}
                          aria-label={`Marcar a ${user.displayName} como ganador`}
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                            row.isWinner
                              ? 'border-ochre-500 bg-ochre-500 text-white shadow-xs'
                              : 'border-border bg-surface text-ink-subtle hover:border-ochre-500 hover:text-ochre-500'
                          }`}
                        >
                          <Crown className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Notes */}
          <div className="space-y-1.5">
            <label
              htmlFor="log-notes-input"
              className="block text-xs font-bold text-ink-muted"
            >
              Notas o anécdota (opcional)
            </label>
            <textarea
              id="log-notes-input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Empate técnico resuelto por dinero restante..."
              className="w-full rounded-xl border border-border bg-canvas/60 px-3.5 py-2 text-sm text-ink placeholder:text-ink-subtle focus:border-forest-600 focus:bg-surface focus:outline-none"
            />
          </div>

          {/* Submit */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
            <button
              type="button"
              onClick={closeLogPlayModal}
              className="min-h-11 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-ink-muted hover:bg-canvas-subtle"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !picked || includedUsers.length === 0}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-forest-600 px-5 text-sm font-bold text-white shadow-xs hover:bg-forest-700 disabled:opacity-50 transition"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {isEditing ? 'Guardar cambios' : 'Guardar partida'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
