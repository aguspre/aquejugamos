import { Check, Clock, Crown, Dices, Globe2, Search, UserPlus, Users, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { DateTimeField } from '@/components/ui/DateTimeField';
import { ErrorNotice } from '@/components/ui/Notice';
import { Select } from '@/components/ui/Select';
import { Sheet } from '@/components/ui/Sheet';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { ApiError } from '@/core/api/client';
import { groupsApi, type BggSearchResult } from '@/core/api/endpoints';
import { mapGroupGame } from '@/core/api/mappers';
import { QueuedOfflineError, useAppState } from '@/core/context/AppStateContext';
import type { Game, PlayLogPlayer, UserSummary } from '@/core/types/domain';
import { cachedThenFresh } from '@/lib/offline/cache';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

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
  external: boolean;
}

const PERSONAL_GROUP_VALUE = '__personal__';
const UNSET_GROUP = '__unset__';
const LOCAL_RESULTS_LIMIT = 40;
const BGG_AUTO_SEARCH_DELAY_MS = 600;
const MIN_BGG_QUERY_LENGTH = 2;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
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

function GameThumb({ src, className }: { src: string | null; className: string }) {
  return src ? (
    <Image source={{ uri: src }} contentFit="cover" cachePolicy="disk" className={cx(className, 'shrink-0 rounded-xl border border-border bg-canvas-subtle')} />
  ) : (
    <View className={cx(className, 'shrink-0 items-center justify-center rounded-xl border border-border bg-canvas-subtle')}>
      <Icon icon={Dices} className="h-5 w-5 text-ink-subtle" />
    </View>
  );
}

const fieldClass = 'min-h-11 rounded-xl border border-border bg-canvas/60 px-3 text-sm';

/** "Registrar partida jugada" de la web, como hoja global (se abre con openLogPlayModal). */
export function LogPlaySheet() {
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

  const { open, gameId, sessionId, sessionTitle, groupId, defaultGroupId: prefillDefaultGroupId, playerIds, editLog } = logPlayModalPrefill;
  const isEditing = Boolean(editLog);
  const groupLocked = isEditing || groupId !== undefined;

  const [groupOverride, setGroupOverride] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!open) setGroupOverride(undefined);
  }, [open]);

  const preferredGroupId = groups.some((g) => g.id === prefillDefaultGroupId) ? prefillDefaultGroupId : undefined;
  const defaultGroupId = preferredGroupId ?? activeGroup?.id ?? null;
  const overrideIsValid = groupOverride === null || (groupOverride !== undefined && groups.some((g) => g.id === groupOverride));
  const effectiveGroupId: string | null = editLog
    ? editLog.groupId
    : groupId !== undefined
      ? groupId
      : overrideIsValid
        ? (groupOverride ?? null)
        : defaultGroupId;
  const canChooseGroup = !groupLocked && groups.length > 0;
  const effectiveGroup = groups.find((g) => g.id === effectiveGroupId) ?? (activeGroup?.id === effectiveGroupId ? activeGroup : null);

  useEffect(() => {
    if (!open) return;
    void ensureLibraryLoaded();
  }, [open, ensureLibraryLoaded]);

  const [groupGames, setGroupGames] = useState<Game[]>([]);
  const [groupGamesLoading, setGroupGamesLoading] = useState(false);
  const [groupGamesError, setGroupGamesError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !effectiveGroupId) {
      setGroupGames([]);
      setGroupGamesError(null);
      setGroupGamesLoading(false);
      return;
    }
    let cancelled = false;
    setGroupGames([]);
    setGroupGamesLoading(true);
    setGroupGamesError(null);
    // Con caché: sin conexión se puede registrar igual con la última ludoteca del grupo.
    cachedThenFresh(
      `groupGames:${effectiveGroupId}`,
      () => groupsApi.listGames(effectiveGroupId),
      ({ games }) => {
        if (cancelled) return;
        setGroupGames(games.map(mapGroupGame));
        setGroupGamesLoading(false);
      },
    )
      .catch((err: unknown) => {
        if (cancelled) return;
        setGroupGamesError(err instanceof ApiError ? err.message : 'No se pudo cargar la ludoteca del grupo');
      })
      .finally(() => {
        if (!cancelled) setGroupGamesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, effectiveGroupId]);

  const catalog = useMemo<Game[]>(() => {
    const map = new Map<string, Game>();
    for (const g of groupGames) map.set(g.id, g);
    if (!effectiveGroupId || groupGamesError) {
      for (const g of library) {
        if (g.status === 'owned' && !map.has(g.id)) map.set(g.id, g);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [groupGames, library, effectiveGroupId, groupGamesError]);

  const selectableUsers = useMemo<UserSummary[]>(() => {
    const base =
      effectiveGroup && effectiveGroup.members.length > 0 ? effectiveGroup.members.filter((m) => !m.archived).map((m) => m.user) : users;
    if (!editLog) return base;
    const known = new Set(base.map((u) => u.id));
    return [...base, ...editLog.players.map((p) => p.user).filter((u) => !known.has(u.id))];
  }, [effectiveGroup, users, editLog]);

  const [picked, setPicked] = useState<PickedGame | null>(null);
  const [pickerOpen, setPickerOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [bggResults, setBggResults] = useState<BggSearchResult[]>([]);
  const [bggLoading, setBggLoading] = useState(false);
  const [bggError, setBggError] = useState<string | null>(null);
  const [bggSearchedQuery, setBggSearchedQuery] = useState('');
  const [playedDate, setPlayedDate] = useState(() => new Date());
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [notes, setNotes] = useState('');
  const [playerState, setPlayerState] = useState<Record<string, PlayerRowState>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [addingGuest, setAddingGuest] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestSaving, setGuestSaving] = useState(false);
  const [guestError, setGuestError] = useState<string | null>(null);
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
      setPlayedDate(new Date(editLog.playedAt));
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

    const initialGame = gameId ? allGames.find((g) => g.id === gameId) : undefined;
    setPicked(initialGame ? pickedFromGame(initialGame) : null);
    setPickerOpen(!initialGame);
    setDurationMinutes(String(initialGame?.playingTimeMinutes ?? 60));
    setPlayedDate(new Date());
    setNotes('');
    const preselected = new Set(playerIds && playerIds.length > 0 ? playerIds : selectableUsers.slice(0, 4).map((u) => u.id));
    const nextRows: Record<string, PlayerRowState> = {};
    for (const user of selectableUsers) {
      nextRows[user.id] = { included: preselected.has(user.id), score: '', isWinner: false };
    }
    setPlayerState(nextRows);
  }, [open, gameId, playerIds, editLog, allGames, selectableUsers]);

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
      if (anyIncluded || !selectableUsers.some((u) => u.id === currentUser.id)) return prev;
      return { ...prev, [currentUser.id]: { included: true, score: '', isWinner: false } };
    });
  }, [open, effectiveGroupId, selectableUsers, currentUser.id]);

  useEffect(() => {
    if (!open || isEditing || picked || !gameId) return;
    const initialGame = catalog.find((g) => g.id === gameId);
    if (initialGame) {
      setPicked(pickedFromGame(initialGame));
      setPickerOpen(false);
      setDurationMinutes(String(initialGame.playingTimeMinutes ?? 60));
    }
  }, [open, isEditing, picked, gameId, catalog]);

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

  const catalogBggIds = useMemo(() => new Set(catalog.map((g) => g.bggId)), [catalog]);
  const externalResults = useMemo(() => bggResults.filter((r) => !catalogBggIds.has(r.bggId)), [bggResults, catalogBggIds]);

  const catalogStillLoading = (isLibraryLoading && catalog.length === 0) || groupGamesLoading;
  const pickedOutsideCatalog = picked
    ? catalogStillLoading
      ? picked.external
      : !catalog.some(
          (g) => (picked.gameId !== undefined && g.id === picked.gameId) || (picked.bggId !== undefined && g.bggId === picked.bggId),
        )
    : false;
  const canSearchBgg = trimmedQuery.length >= MIN_BGG_QUERY_LENGTH;
  const noLocalMatches = canSearchBgg && localMatches.length === 0;
  const bggPending = noLocalMatches && !catalogStillLoading && !bggError && bggSearchedQuery !== trimmedQuery;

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
      setBggError(err instanceof ApiError ? err.message : 'No se pudo buscar en BoardGameGeek');
    } finally {
      if (bggRequestRef.current === requestId) setBggLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !pickerOpen) return;
    if (!noLocalMatches || catalogStillLoading) {
      bggRequestRef.current += 1;
      setBggLoading(false);
      if (bggSearchedQuery && bggSearchedQuery !== trimmedQuery) {
        setBggResults([]);
        setBggError(null);
        setBggSearchedQuery('');
      }
      return;
    }
    if (bggSearchedQuery === trimmedQuery) return;
    const timer = setTimeout(() => {
      void runBggSearch(trimmedQuery);
    }, BGG_AUTO_SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pickerOpen, noLocalMatches, catalogStillLoading, trimmedQuery, bggSearchedQuery]);

  const includedUsers = selectableUsers.filter((u) => playerState[u.id]?.included);

  const toggleUserIncluded = (userId: string) => {
    setPlayerState((prev) => {
      const current = prev[userId] ?? { included: false, score: '', isWinner: false };
      return { ...prev, [userId]: { ...current, included: !current.included, isWinner: !current.included ? current.isWinner : false } };
    });
  };
  const updateScore = (userId: string, score: string) => {
    setPlayerState((prev) => ({ ...prev, [userId]: { ...(prev[userId] ?? { included: true, score: '', isWinner: false }), score } }));
  };
  const toggleWinner = (userId: string) => {
    setPlayerState((prev) => {
      const current = prev[userId] ?? { included: true, score: '', isWinner: false };
      return { ...prev, [userId]: { ...current, isWinner: !current.isWinner } };
    });
  };

  const choosePicked = (next: PickedGame) => {
    setPicked(next);
    setPickerOpen(false);
    setQuery('');
    setBggResults([]);
    setBggError(null);
    setBggSearchedQuery('');
    if (next.playingTimeMinutes) setDurationMinutes(String(next.playingTimeMinutes));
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
      setPlayerState((prev) => ({ ...prev, [user.id]: { included: true, score: '', isWinner: false } }));
      setGuestName('');
      setAddingGuest(false);
    } catch (err) {
      if (guestEpochRef.current !== epoch) return;
      const existing =
        err instanceof ApiError && err.code === 'MANAGED_MEMBER_DUPLICATE_NAME'
          ? selectableUsers.find((u) => u.isManaged && normalizeText(u.displayName) === normalizeText(name))
          : undefined;
      if (existing) {
        setPlayerState((prev) => ({
          ...prev,
          [existing.id]: { ...(prev[existing.id] ?? { score: '', isWinner: false }), included: true },
        }));
        setGuestName('');
        setAddingGuest(false);
      } else if (err instanceof ApiError && err.code === 'MANAGED_MEMBER_DUPLICATE_NAME') {
        setGuestError('Ya existe un miembro sin cuenta con ese nombre en el grupo. Cerrá y volvé a abrir para ver la lista actualizada.');
      } else {
        setGuestError(err instanceof ApiError ? err.message : 'No se pudo agregar el jugador');
      }
    } finally {
      if (guestEpochRef.current === epoch) setGuestSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (!picked || includedUsers.length === 0) return;
    const players: PlayLogPlayer[] = includedUsers.map((user) => {
      const row = playerState[user.id]!;
      const numericScore = row.score.trim() !== '' && !Number.isNaN(Number(row.score)) ? Math.round(Number(row.score)) : undefined;
      return { user, score: numericScore, isWinner: row.isWinner };
    });
    let playedAt: string;
    if (editLog && sameLocalDay(new Date(editLog.playedAt), playedDate)) {
      playedAt = editLog.playedAt;
    } else {
      const d = new Date(playedDate);
      d.setHours(22, 0, 0, 0);
      playedAt = d.toISOString();
    }
    const duration = Math.min(600, Math.max(5, Number(durationMinutes) || picked.playingTimeMinutes || 60));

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
      // Sin conexión: quedó en la cola y aparece como "Pendiente de envío" en el historial.
      if (err instanceof QueuedOfflineError) {
        closeLogPlayModal();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la partida');
    } finally {
      setSubmitting(false);
    }
  };

  const libraryScopeLabel = effectiveGroup ? 'de ningún participante del grupo' : 'tuya';

  return (
    <Sheet
      open={open}
      onClose={closeLogPlayModal}
      locked={submitting}
      tall
      eyebrow={
        isEditing
          ? 'Editando registro'
          : sessionTitle
            ? `Juntada: ${sessionTitle}`
            : effectiveGroup
              ? `Grupo: ${effectiveGroup.name}`
              : 'Partida personal'
      }
      title={isEditing ? 'Editar partida jugada' : 'Registrar partida jugada'}
      footer={
        <View className="flex-row items-center justify-end gap-2.5">
          <Press onPress={closeLogPlayModal} disabled={submitting} className="min-h-11 justify-center rounded-xl border border-border bg-surface px-4">
            <Text className="text-sm font-semibold text-ink-muted">Cancelar</Text>
          </Press>
          <Press
            onPress={() => void handleSubmit()}
            disabled={submitting || !picked || includedUsers.length === 0}
            className={cx(
              'min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-5 shadow-xs',
              (!picked || includedUsers.length === 0) && 'opacity-50',
            )}
          >
            {submitting ? <Spinner className="h-4 w-4 text-white" /> : null}
            <Text className="text-sm font-bold text-white">{isEditing ? 'Guardar cambios' : 'Guardar partida'}</Text>
          </Press>
        </View>
      }
    >
      <View
        className={cx(
          '-mx-5 -mt-5 flex-row items-center gap-2 border-b border-border px-5 py-2',
          effectiveGroup ? 'bg-forest-50/70' : 'bg-canvas-subtle',
        )}
      >
        <Icon icon={Users} className={cx('h-3.5 w-3.5', effectiveGroup ? 'text-forest-900' : 'text-ink-muted')} />
        {canChooseGroup ? (
          <View className="min-w-0 flex-1 gap-1">
            <View className="flex-row items-center gap-2">
              <Text className="text-xs font-semibold text-forest-900">Guardar en</Text>
              <View className="flex-1">
                <Select
                  title="Guardar en"
                  accessibilityLabel="Grupo donde se guarda la partida"
                  disabled={submitting || guestSaving}
                  value={effectiveGroupId ?? PERSONAL_GROUP_VALUE}
                  onChange={(v) => setGroupOverride(v === PERSONAL_GROUP_VALUE ? null : v)}
                  options={[
                    ...groups.map((g) => ({ value: g.id, label: `${g.name}${g.id === activeGroup?.id ? ' (grupo activo)' : ''}` })),
                    { value: PERSONAL_GROUP_VALUE, label: 'Personal (sin grupo)' },
                  ]}
                  className="min-h-9 rounded-xl border border-border bg-surface px-2.5"
                  textClassName="text-xs font-bold text-ink"
                />
              </View>
            </View>
            {!effectiveGroup ? <Text className="text-[11px] text-ink-muted">La ven vos y los jugadores que agregues.</Text> : null}
          </View>
        ) : effectiveGroup ? (
          <Text numberOfLines={1} className="flex-1 text-xs text-forest-900">
            Se guarda en el grupo <Text className="text-xs font-bold text-forest-900">{effectiveGroup.name}</Text>
          </Text>
        ) : (
          <Text className="flex-1 text-xs text-ink-muted">
            {editLog?.groupId ? 'Grupo no disponible (ya no formás parte de él)' : 'Partida personal: no pertenece a ningún grupo'}
          </Text>
        )}
      </View>

      {error ? <ErrorNotice message={error} /> : null}

      <View className="gap-2">
        <View className="flex-row items-center gap-1.5">
          <Icon icon={Dices} className="h-3.5 w-3.5 text-ink-muted" />
          <Text className="text-xs font-bold text-ink-muted">Juego</Text>
        </View>

        {picked ? (
          <View
            className={cx(
              'flex-row items-center gap-3 rounded-xl border p-2',
              pickedOutsideCatalog ? 'border-ochre-500/50 bg-ochre-50/60' : 'border-border bg-canvas/50',
            )}
          >
            <GameThumb src={picked.thumbnailUrl} className="h-11 w-14" />
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-sm font-bold text-ink">
                {picked.name}
                {picked.yearPublished ? ` (${picked.yearPublished})` : ''}
              </Text>
              {pickedOutsideCatalog ? (
                <Text className="text-[11px] font-semibold text-ochre-700">No está en la ludoteca {libraryScopeLabel}</Text>
              ) : null}
            </View>
            {!pickerOpen ? (
              <Press onPress={() => setPickerOpen(true)} className="min-h-9 justify-center rounded-lg border border-border bg-surface px-3">
                <Text className="text-xs font-bold text-ink-muted">Cambiar</Text>
              </Press>
            ) : null}
          </View>
        ) : null}

        {pickerOpen ? (
          <View className="gap-2">
            <View className="relative justify-center">
              <View className="absolute left-3 z-10" pointerEvents="none">
                <Icon icon={Search} className="h-4 w-4 text-ink-subtle" />
              </View>
              <Input
                value={query}
                onChangeText={setQuery}
                autoCorrect={false}
                placeholder={effectiveGroup ? 'Buscá en la ludoteca del grupo…' : 'Buscá en tu ludoteca…'}
                accessibilityLabel="Buscar juego"
                className="min-h-11 rounded-xl border border-border bg-canvas/60 pl-9 pr-3 text-sm font-semibold"
              />
            </View>

            <View className="overflow-hidden rounded-xl border border-border bg-canvas/40">
              {catalogStillLoading && localMatches.length === 0 ? (
                <View className="flex-row items-center justify-center gap-2 p-4">
                  <Spinner className="h-4 w-4 text-forest-600" />
                  <Text className="text-xs font-semibold text-ink-muted">Cargando juegos…</Text>
                </View>
              ) : localMatches.length > 0 ? (
                <View>
                  <View className="border-b border-border bg-surface px-3 py-1.5">
                    <Text className="text-xs font-bold text-ink-subtle">
                      {effectiveGroup ? 'Ludoteca del grupo' : 'Tu ludoteca'} · {localMatches.length}
                      {localMatches.length === LOCAL_RESULTS_LIMIT ? '+' : ''}
                    </Text>
                  </View>
                  {localMatches.map((game) => (
                    <Press key={game.id} onPress={() => choosePicked(pickedFromGame(game))} className="flex-row items-center gap-3 px-3 py-2">
                      <GameThumb src={game.thumbnailUrl || game.imageUrl || null} className="h-9 w-11" />
                      <Text numberOfLines={1} className="min-w-0 flex-1 text-sm font-bold text-ink">
                        {game.name}
                        {game.yearPublished ? <Text className="text-sm font-normal text-ink-muted"> ({game.yearPublished})</Text> : null}
                      </Text>
                      {picked?.gameId === game.id ? <Icon icon={Check} className="h-4 w-4 text-forest-600" /> : null}
                    </Press>
                  ))}
                </View>
              ) : (
                <Text className="p-4 text-center text-xs text-ink-muted">
                  {canSearchBgg
                    ? `Ningún juego de ${effectiveGroup ? 'la ludoteca del grupo' : 'tu ludoteca'} coincide con “${trimmedQuery}”.`
                    : 'No hay juegos cargados todavía. Escribí al menos 2 letras para buscar en BoardGameGeek.'}
                </Text>
              )}
            </View>

            {groupGamesError ? (
              <Text accessibilityRole="alert" className="text-[11px] font-semibold text-terracotta-700">
                {groupGamesError}. Se muestran solo tus juegos.
              </Text>
            ) : null}

            {canSearchBgg && !catalogStillLoading ? (
              <View className="rounded-xl border border-ochre-500/40 bg-ochre-50/50">
                <View className="flex-row items-start gap-2 border-b border-ochre-500/20 px-3 py-2">
                  <Icon icon={Globe2} className="mt-0.5 h-3.5 w-3.5 text-ochre-600" />
                  <Text className="flex-1 text-[11px] leading-snug text-ink-muted">
                    <Text className="text-[11px] font-bold text-ochre-700">Resultados de BoardGameGeek</Text>
                    {'\n'}Estos juegos no están en la ludoteca {libraryScopeLabel}. Se importan al guardar la partida.
                  </Text>
                </View>
                {bggLoading || bggPending ? (
                  <View className="flex-row items-center justify-center gap-2 p-3">
                    <Spinner className="h-4 w-4 text-ochre-600" />
                    <Text className="text-xs font-semibold text-ink-muted">Buscando “{trimmedQuery}” en BoardGameGeek…</Text>
                  </View>
                ) : bggError ? (
                  <View accessibilityRole="alert" className="gap-2 p-3">
                    <Text className="text-xs font-semibold text-terracotta-700">{bggError}</Text>
                    <Press onPress={() => void runBggSearch(trimmedQuery)} className="min-h-8 justify-center self-start rounded-lg bg-fill-ochre px-3">
                      <Text className="text-xs font-bold text-white">Reintentar</Text>
                    </Press>
                  </View>
                ) : bggSearchedQuery === trimmedQuery ? (
                  externalResults.length > 0 ? (
                    <View>
                      {externalResults.map((result) => (
                        <Press key={result.bggId} onPress={() => choosePicked(pickedFromBgg(result))} className="flex-row items-center gap-3 px-3 py-2">
                          <GameThumb src={result.thumbnailUrl} className="h-9 w-11" />
                          <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
                            <Text numberOfLines={1} className="shrink text-sm font-bold text-ink">
                              {result.name}
                              {result.yearPublished ? <Text className="text-sm font-normal text-ink-muted"> ({result.yearPublished})</Text> : null}
                            </Text>
                            {result.isExpansion ? (
                              <View className="rounded bg-canvas-subtle px-1.5 py-0.5">
                                <Text className="text-[10px] font-bold text-ink-muted">Expansión</Text>
                              </View>
                            ) : null}
                          </View>
                        </Press>
                      ))}
                    </View>
                  ) : (
                    <Text className="p-3 text-center text-xs text-ink-muted">BoardGameGeek tampoco encontró “{trimmedQuery}”.</Text>
                  )
                ) : (
                  <View className="p-3">
                    <Press
                      onPress={() => void runBggSearch(trimmedQuery)}
                      className="min-h-9 flex-row items-center gap-2 self-start rounded-lg border border-ochre-500/50 bg-surface px-3"
                    >
                      <Icon icon={Search} className="h-3.5 w-3.5 text-ochre-700" />
                      <Text className="text-xs font-bold text-ochre-700">Buscar “{trimmedQuery}” en BoardGameGeek</Text>
                    </Press>
                  </View>
                )}
              </View>
            ) : null}

            {picked ? (
              <Press
                onPress={() => {
                  setPickerOpen(false);
                  setQuery('');
                }}
                className="min-h-9 justify-center self-start"
              >
                <Text className="text-xs font-bold text-ink-muted">Mantener “{picked.name}”</Text>
              </Press>
            ) : null}
          </View>
        ) : null}
      </View>

      <View className="flex-row gap-3">
        <View className="flex-1 gap-1.5">
          <Text className="text-xs font-bold text-ink-muted">Fecha</Text>
          <DateTimeField dateOnly value={playedDate} onChange={setPlayedDate} maximumDate={new Date()} disabled={submitting} />
        </View>
        <View className="w-32 gap-1.5">
          <View className="flex-row items-center gap-1">
            <Icon icon={Clock} className="h-3.5 w-3.5 text-ink-muted" />
            <Text className="text-xs font-bold text-ink-muted">Duración (min)</Text>
          </View>
          <Input
            value={durationMinutes}
            onChangeText={(v) => setDurationMinutes(v.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            maxLength={3}
            accessibilityLabel="Duración en minutos"
            className={fieldClass}
          />
        </View>
      </View>

      <View className="gap-2.5">
        <Text className="text-xs font-bold text-ink-muted">¿Quiénes jugaron? ({includedUsers.length})</Text>
        <View className="flex-row flex-wrap gap-2">
          {selectableUsers.map((user) => {
            const included = Boolean(playerState[user.id]?.included);
            return (
              <Press
                key={user.id}
                haptic
                onPress={() => toggleUserIncluded(user.id)}
                accessibilityState={{ checked: included }}
                accessibilityLabel={user.displayName}
                className={cx(
                  'min-h-10 flex-row items-center gap-2 rounded-full border pl-1.5 pr-3',
                  included ? 'border-forest-600 bg-forest-50' : 'border-border bg-canvas/60',
                )}
              >
                <View className="h-6 w-6 items-center justify-center rounded-full" style={{ backgroundColor: user.accentColor }}>
                  {included ? <Icon icon={Check} className="h-3.5 w-3.5 text-white" /> : <Text className="text-[10px] font-bold text-white">{user.initials}</Text>}
                </View>
                <Text className={cx('text-xs font-bold', included ? 'text-forest-900' : 'text-ink-muted')}>{user.displayName}</Text>
                {user.isManaged ? <Text className="text-[10px] font-semibold text-ink-subtle">· sin cuenta</Text> : null}
              </Press>
            );
          })}
        </View>

        {effectiveGroup ? (
          addingGuest ? (
            <View className="gap-1.5">
              <View className="flex-row items-center gap-2">
                <Input
                  autoFocus
                  value={guestName}
                  maxLength={40}
                  placeholder="Ej: Abuela Marta"
                  accessibilityLabel="Nombre del jugador sin cuenta"
                  onChangeText={setGuestName}
                  returnKeyType="done"
                  onSubmitEditing={() => void handleAddGuest()}
                  className="min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-canvas/60 px-3 text-base"
                />
                <Press
                  onPress={() => void handleAddGuest()}
                  disabled={!guestName.trim() || guestSaving}
                  className={cx('min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-3', !guestName.trim() && 'opacity-50')}
                >
                  {guestSaving ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={Check} className="h-3.5 w-3.5 text-white" />}
                  <Text className="text-xs font-bold text-white">Agregar</Text>
                </Press>
                <Press
                  onPress={() => setAddingGuest(false)}
                  accessibilityLabel="Cancelar"
                  className="h-10 w-10 items-center justify-center rounded-xl border border-border"
                >
                  <Icon icon={X} className="h-4 w-4 text-ink-muted" />
                </Press>
              </View>
              <Text className="text-[11px] text-ink-subtle">
                Queda como miembro sin cuenta de <Text className="text-[11px] font-bold text-ink-subtle">{effectiveGroup.name}</Text> para
                próximas partidas.
              </Text>
              {guestError ? (
                <Text accessibilityRole="alert" className="text-xs font-semibold text-terracotta-700">
                  {guestError}
                </Text>
              ) : null}
            </View>
          ) : (
            <Press onPress={() => setAddingGuest(true)} disabled={submitting} className="min-h-9 flex-row items-center gap-1.5 self-start">
              <Icon icon={UserPlus} className="h-3.5 w-3.5 text-forest-700" />
              <Text className="text-xs font-bold text-forest-700">Agregar jugador sin cuenta</Text>
            </Press>
          )
        ) : null}
      </View>

      {includedUsers.length > 0 ? (
        <View className="gap-2">
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-bold text-ink-muted">Puntajes y ganador/es</Text>
            <Text className="text-[11px] text-ink-subtle">Tocá la corona para marcar ganador</Text>
          </View>
          <View className="gap-2">
            {includedUsers.map((user) => {
              const row = playerState[user.id]!;
              return (
                <View
                  key={user.id}
                  className={cx(
                    'flex-row items-center justify-between gap-3 rounded-xl border p-2.5',
                    row.isWinner ? 'border-ochre-500 bg-ochre-50/70' : 'border-border bg-canvas/50',
                  )}
                >
                  <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
                    <UserAvatar user={user} className="h-8 w-8" textClassName="text-xs" />
                    <Text numberOfLines={1} className="flex-1 text-sm font-bold text-ink">
                      {user.displayName}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <Input
                      keyboardType="numbers-and-punctuation"
                      placeholder="Pts"
                      accessibilityLabel={`Puntaje de ${user.displayName}`}
                      value={row.score}
                      onChangeText={(v) => updateScore(user.id, v.replace(/[^0-9-]/g, ''))}
                      maxLength={6}
                      className="min-h-9 w-20 rounded-lg border border-border bg-surface px-2.5 text-right text-sm font-bold"
                    />
                    <Press
                      haptic
                      onPress={() => toggleWinner(user.id)}
                      accessibilityState={{ selected: row.isWinner }}
                      accessibilityLabel={`Marcar a ${user.displayName} como ganador`}
                      className={cx(
                        'h-9 w-9 items-center justify-center rounded-xl border',
                        row.isWinner ? 'border-ochre-500 bg-fill-ochre shadow-xs' : 'border-border bg-surface',
                      )}
                    >
                      <Icon icon={Crown} className={cx('h-4 w-4', row.isWinner ? 'text-white' : 'text-ink-subtle')} />
                    </Press>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      <View className="gap-1.5">
        <Text className="text-xs font-bold text-ink-muted">Notas o anécdota (opcional)</Text>
        <Input
          multiline
          numberOfLines={2}
          value={notes}
          onChangeText={setNotes}
          maxLength={1000}
          placeholder="Ej. Empate técnico resuelto por dinero restante..."
          className="min-h-16 rounded-xl border border-border bg-canvas/60 px-3.5 py-2 text-sm"
        />
      </View>
    </Sheet>
  );
}
