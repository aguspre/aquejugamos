import { router } from 'expo-router';
import {
  AlertCircle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Clock,
  Dices,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Users,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { GameCard } from '@/components/game/GameCard';
import { GameDetailDrawer } from '@/components/game/GameDetailDrawer';
import { OfflineNotice } from '@/components/layout/OfflineNotice';
import { PageFooter } from '@/components/layout/Page';
import { LibrarySectionNav } from '@/components/library/LibrarySectionNav';
import { SaleEditorSheet } from '@/components/library/SaleEditorSheet';
import { FilterChipBar } from '@/components/ui/FilterChipBar';
import { ErrorNotice } from '@/components/ui/Notice';
import { PageLoadingSkeleton } from '@/components/ui/PageLoadingSkeleton';
import { Select } from '@/components/ui/Select';
import { Sheet } from '@/components/ui/Sheet';
import { Toast, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/auth';
import { ApiError } from '@/core/api/client';
import { bggApi, type BggSearchResult, type BggSyncQuota } from '@/core/api/endpoints';
import { useAppState } from '@/core/context/AppStateContext';
import type { Game, GameFilterState, LibraryGameItem, UserGameStatus } from '@/core/types/domain';
import { DEFAULT_GAME_FILTERS, filterGames } from '@/core/utils/filterGames';
import { formatPrice } from '@/core/utils/sale';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

type SyncPhase = 'idle' | 'syncing' | 'done';
type SortOption = 'name' | 'rating' | 'weight' | 'time';

const STATUS_TABS: { id: 'all' | UserGameStatus; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'owned', label: 'Lo tengo' },
  { id: 'want_to_play', label: 'Quiero jugar' },
  { id: 'previously_owned', label: 'Lo tuve' },
];

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'name', label: 'Nombre (A–Z)' },
  { value: 'rating', label: 'Mejor Rating BGG' },
  { value: 'weight', label: 'Mayor Complejidad' },
  { value: 'time', label: 'Menor Duración' },
];

function BggSearchThumbnail({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <View className="h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-canvas-subtle">
      {src && !failed ? (
        <Image
          source={{ uri: src }}
          accessibilityLabel={`Portada de ${name}`}
          onError={() => setFailed(true)}
          contentFit="cover"
          cachePolicy="disk"
          className="h-full w-full"
        />
      ) : (
        <Icon icon={Dices} className="h-5 w-5 text-ink-subtle/70" />
      )}
    </View>
  );
}

export function LibraryScreen() {
  const { backendUser } = useAuth();
  const {
    currentUser,
    isBootstrapping,
    isLibraryLoaded,
    isLibraryLoading,
    libraryError,
    library,
    sessions,
    lastBggSyncLabel,
    ensureLibraryLoaded,
    syncWithBgg,
    searchBgg,
    importBggGame,
    updateLibraryItem,
    removeLibraryItem,
    proposeGame,
  } = useAppState();

  const [statusFilter, setStatusFilter] = useState<'all' | UserGameStatus>('all');
  const [sortBy, setSortBy] = useState<SortOption>('name');
  const [filters, setFilters] = useState<GameFilterState>({ ...DEFAULT_GAME_FILTERS, includeExpansions: true });
  const [bggUsernameInput, setBggUsernameInput] = useState(currentUser.bggUsername ?? '');
  const [editingBggUser, setEditingBggUser] = useState(!currentUser.bggUsername);
  const [syncPhase, setSyncPhase] = useState<SyncPhase>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [bggQuota, setBggQuota] = useState<BggSyncQuota | null>(null);
  const toast = useToast();
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [saleGameId, setSaleGameId] = useState<string | null>(null);
  const [gameToRemove, setGameToRemove] = useState<Game | null>(null);
  const [removingGame, setRemovingGame] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [bggQuery, setBggQuery] = useState('');
  const [bggResults, setBggResults] = useState<BggSearchResult[]>([]);
  const [bggSearching, setBggSearching] = useState(false);
  const [bggSearchError, setBggSearchError] = useState<string | null>(null);
  const [importingBggIds, setImportingBggIds] = useState<Set<number>>(() => new Set());
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (currentUser.bggUsername) {
      setBggUsernameInput(currentUser.bggUsername);
      setEditingBggUser(false);
    }
  }, [currentUser.bggUsername]);

  useEffect(() => {
    if (!backendUser) return;
    void ensureLibraryLoaded();
  }, [backendUser, ensureLibraryLoaded]);

  useEffect(() => {
    if (!backendUser) {
      setBggQuota(null);
      return;
    }
    let cancelled = false;
    void bggApi
      .getQuota()
      .then(({ quota }) => {
        if (!cancelled) setBggQuota(quota);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [backendUser, lastBggSyncLabel]);

  const activeVotingSession = sessions.find((s) => s.status === 'voting') ?? sessions[0];

  const availableMechanics = useMemo(
    () => Array.from(new Set(library.flatMap((g) => g.mechanics))).sort((a, b) => a.localeCompare(b, 'es')),
    [library],
  );

  const statusCounts = useMemo(
    () => ({
      all: library.length,
      owned: library.filter((g) => g.status === 'owned').length,
      want_to_play: library.filter((g) => g.status === 'want_to_play').length,
      wishlist: library.filter((g) => g.status === 'wishlist').length,
      previously_owned: library.filter((g) => g.status === 'previously_owned').length,
    }),
    [library],
  );

  const filteredGames = useMemo(() => {
    const byStatus = statusFilter === 'all' ? library : library.filter((g) => g.status === statusFilter);
    const matched = filterGames(byStatus, filters);
    return [...matched].sort((a, b) => {
      switch (sortBy) {
        case 'rating':
          return b.bggRating - a.bggRating;
        case 'weight':
          return b.weight - a.weight;
        case 'time':
          return a.playingTimeMinutes - b.playingTimeMinutes;
        default:
          return a.name.localeCompare(b.name, 'es');
      }
    });
  }, [library, statusFilter, filters, sortBy]);

  const selectedEntry = selectedGameId ? (library.find((g) => g.id === selectedGameId) ?? null) : null;
  const saleEntry = saleGameId ? (library.find((g) => g.id === saleGameId) ?? null) : null;

  const handleBggSync = async (overrideUsername?: string) => {
    const targetUsername = (overrideUsername ?? bggUsernameInput).trim();
    if (!targetUsername) {
      setEditingBggUser(true);
      setSyncError('Ingresá tu nombre de usuario de BoardGameGeek para sincronizar.');
      return;
    }
    setSyncError(null);
    setSyncPhase('syncing');
    try {
      const summary = await syncWithBgg(targetUsername);
      if (summary.quota) setBggQuota(summary.quota);
      setEditingBggUser(false);
      setSyncPhase('done');
      toast.show(
        {
          text: `¡Sincronizado @${summary.bggUsername}! ${summary.totalInBgg} juegos en BGG (${summary.addedToLibrary} nuevos, ${summary.metadataRefreshed} fichas actualizadas).`,
        },
        6000,
      );
      setTimeout(() => setSyncPhase('idle'), 3000);
    } catch (err) {
      setSyncPhase('idle');
      setSyncError(err instanceof ApiError ? err.message : 'Error al sincronizar con BoardGameGeek.');
      if (err instanceof ApiError && err.status === 429) {
        void bggApi
          .getQuota()
          .then(({ quota }) => setBggQuota(quota))
          .catch(() => undefined);
      }
    }
  };

  const handleBggSearchSubmit = async () => {
    if (bggQuery.trim().length < 2) return;
    setBggSearching(true);
    setBggSearchError(null);
    try {
      setBggResults(await searchBgg(bggQuery.trim()));
    } catch (err) {
      setBggSearchError(err instanceof ApiError ? err.message : 'No se pudo buscar en BGG.');
    } finally {
      setBggSearching(false);
    }
  };

  const handleImportGame = async (bggId: number, status: UserGameStatus = 'owned') => {
    if (importingBggIds.has(bggId)) return;
    setImportingBggIds((prev) => new Set(prev).add(bggId));
    setBggSearchError(null);
    try {
      const imported = await importBggGame(bggId, status);
      setBggResults((prev) => prev.map((item) => (item.bggId === bggId ? { ...item, inLibraryStatus: status } : item)));
      toast.show({ text: `¡"${imported.name}" agregado a tu ludoteca!` });
    } catch (err) {
      setBggSearchError(err instanceof ApiError ? err.message : 'No se pudo importar el juego.');
    } finally {
      setImportingBggIds((prev) => {
        const next = new Set(prev);
        next.delete(bggId);
        return next;
      });
    }
  };

  const handleProposeFromLibrary = async (game: Game) => {
    if (!activeVotingSession) return;
    try {
      await proposeGame(activeVotingSession.id, game);
      setSelectedGameId(null);
      toast.show(
        {
          text: `¡${game.name} propuesto en "${activeVotingSession.title}"!`,
          action: (
            <Press onPress={() => router.push(`/juntada/${activeVotingSession.id}`)}>
              <Text className="text-xs font-bold text-forest-700 underline">Ir a la juntada →</Text>
            </Press>
          ),
        },
        4500,
      );
    } catch (err) {
      setSyncError(err instanceof ApiError ? err.message : 'No se pudo proponer el juego.');
    }
  };

  const handleRemoveFromLibrary = async (game: Game) => {
    setRemovingGame(true);
    setSyncError(null);
    try {
      await removeLibraryItem(game.id);
      setBggResults((prev) => prev.map((item) => (item.bggId === game.bggId ? { ...item, inLibraryStatus: null } : item)));
      if (selectedGameId === game.id) setSelectedGameId(null);
      setGameToRemove(null);
      toast.show({ text: `Se quitó "${game.name}" de tu ludoteca.` });
    } catch (err) {
      setSyncError(err instanceof ApiError ? err.message : 'No se pudo quitar el juego de tu ludoteca.');
    } finally {
      setRemovingGame(false);
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await ensureLibraryLoaded(true);
    } finally {
      setRefreshing(false);
    }
  }, [ensureLibraryLoaded]);

  const showSkeleton =
    isBootstrapping || (!isLibraryLoaded && !libraryError && library.length === 0) || (isLibraryLoading && library.length === 0);
  const quotaReached = bggQuota !== null && bggQuota.remainingToday === 0;

  const renderItem = useCallback(
    ({ item }: { item: LibraryGameItem }) => (
      <GameCard
        game={item}
        status={item.status}
        personalRating={item.personalRating}
        language={item.language}
        onSelect={(game) => setSelectedGameId(game.id)}
        actionSlot={
          item.forSale ? (
            <Press
              onPress={() => setSaleGameId(item.id)}
              accessibilityLabel="Editar publicación de venta"
              className="min-h-11 w-full flex-row items-center justify-center gap-1.5 rounded-xl border border-ochre-100 bg-ochre-50 px-3"
            >
              <Icon icon={Tag} className="h-3.5 w-3.5 text-ochre-700" />
              <Text className="text-xs font-bold text-ochre-700">
                En venta{item.salePrice != null ? ` · ${formatPrice(item.salePrice, item.saleCurrency)}` : ''}
              </Text>
            </Press>
          ) : undefined
        }
        headerAction={
          <Press
            onPress={() => setGameToRemove(item)}
            accessibilityLabel={`Quitar ${item.name} de mi ludoteca`}
            hitSlop={6}
            className="h-8 w-8 items-center justify-center rounded-lg"
          >
            <Icon icon={Trash2} className="h-4 w-4 text-ink-subtle" />
          </Press>
        }
      />
    ),
    [],
  );

  const header = (
    <View className="gap-6 pb-4">
      <OfflineNotice />
      <LibrarySectionNav />

      <View className="gap-4">
        <View className="gap-1.5">
          <View className="flex-row flex-wrap items-center gap-2">
            {currentUser.bggUsername && !editingBggUser ? (
              <Press
                onPress={() => setEditingBggUser(true)}
                accessibilityLabel="Cambiar usuario de BGG"
                className="flex-row items-center gap-1.5 rounded-full border border-forest-200 bg-forest-50 px-3 py-0.5"
              >
                <Text className="text-xs font-bold text-forest-700">BGG @{currentUser.bggUsername}</Text>
                <Icon icon={Pencil} className="h-3 w-3 text-forest-700 opacity-70" />
              </Press>
            ) : (
              <View className="rounded-full border border-ochre-100 bg-ochre-50 px-3 py-0.5">
                <Text className="text-xs font-bold text-ochre-700">Vinculá tu cuenta de BGG</Text>
              </View>
            )}
            <Text className="text-xs font-medium text-ink-subtle">
              Última sincronización: <Text className="text-xs font-bold text-ink-muted">{lastBggSyncLabel}</Text>
            </Text>
            {bggQuota ? (
              <View
                className={cx(
                  'rounded-full border px-2.5 py-0.5',
                  quotaReached ? 'border-terracotta-200 bg-terracotta-50' : 'border-border bg-canvas-subtle',
                )}
              >
                <Text className={cx('text-[11px] font-bold', quotaReached ? 'text-terracotta-700' : 'text-ink-muted')}>
                  {bggQuota.remainingToday}/{bggQuota.dailyLimit} {bggQuota.remainingToday === 1 ? 'actualización hoy' : 'actualizaciones hoy'}
                </Text>
              </View>
            ) : null}
          </View>
          <Text accessibilityRole="header" className="font-display text-3xl font-semibold tracking-tight text-ink">
            Mi Ludoteca
          </Text>
          <Text className="text-sm text-ink-muted">Tu colección sincronizada con BoardGameGeek, lista para cruzar en las juntadas.</Text>
        </View>

        <View className="flex-row flex-wrap items-center gap-2.5">
          <Press
            onPress={() => {
              setAddModalOpen(true);
              setBggSearchError(null);
            }}
            className="min-h-11 flex-row items-center gap-2 rounded-xl border border-border bg-surface px-4"
          >
            <Icon icon={Plus} className="h-4 w-4 text-ink" />
            <Text className="text-sm font-bold text-ink">Buscar en BGG</Text>
          </Press>
          <Press
            onPress={() => void handleBggSync()}
            disabled={syncPhase === 'syncing' || quotaReached}
            className={cx(
              'min-h-11 flex-row items-center gap-2 rounded-xl px-4.5 shadow-xs',
              syncPhase === 'done' ? 'bg-forest-500' : quotaReached ? 'border border-border bg-canvas-subtle' : 'bg-fill-forest',
            )}
          >
            {syncPhase === 'syncing' ? (
              <Spinner className="h-4 w-4 text-white" />
            ) : (
              <Icon
                icon={syncPhase === 'done' ? CheckCircle2 : RefreshCw}
                className={cx('h-4 w-4', quotaReached && syncPhase === 'idle' ? 'text-ink-subtle' : 'text-white')}
              />
            )}
            <Text className={cx('text-sm font-bold', quotaReached && syncPhase === 'idle' ? 'text-ink-subtle' : 'text-white')}>
              {syncPhase === 'syncing'
                ? 'Sincronizando con BGG…'
                : syncPhase === 'done'
                  ? '¡Sincronizado!'
                  : quotaReached
                    ? 'Límite diario alcanzado (2/2)'
                    : 'Sincronizar con BGG'}
            </Text>
          </Press>
        </View>
      </View>

      {editingBggUser ? (
        <View className="gap-2.5 rounded-2xl border border-forest-200 bg-forest-50/75 p-4">
          <View>
            <Text className="mb-1 text-xs font-bold text-forest-900">Usuario de BoardGameGeek</Text>
            <Input
              value={bggUsernameInput}
              onChangeText={setBggUsernameInput}
              placeholder="Ej. kaoskat"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => void handleBggSync(bggUsernameInput)}
              className="min-h-10 rounded-xl border border-forest-200 bg-surface px-3.5 text-sm font-semibold"
            />
          </View>
          <View className="flex-row items-center justify-end gap-2">
            {currentUser.bggUsername ? (
              <Press
                onPress={() => {
                  setBggUsernameInput(currentUser.bggUsername ?? '');
                  setEditingBggUser(false);
                }}
                className="min-h-10 items-center justify-center rounded-xl border border-border bg-surface px-3.5"
              >
                <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
              </Press>
            ) : null}
            <Press
              disabled={syncPhase === 'syncing'}
              onPress={() => void handleBggSync(bggUsernameInput)}
              className="min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-4"
            >
              {syncPhase === 'syncing' ? <Spinner className="h-3.5 w-3.5 text-white" /> : null}
              <Text className="text-xs font-bold text-white">Importar colección</Text>
            </Press>
          </View>
        </View>
      ) : null}

      {syncPhase === 'syncing' ? (
        <View accessibilityRole="progressbar" className="flex-row items-center gap-3 rounded-2xl border border-ochre-100 bg-ochre-50/90 px-4 py-3">
          <Spinner className="h-4 w-4 text-ochre-500" />
          <Text className="flex-1 text-xs font-semibold text-ochre-700">
            Sincronizando la colección de <Text className="text-xs font-bold text-ochre-700">@{bggUsernameInput}</Text> desde BoardGameGeek… Esto puede
            tardar unos segundos si tenés muchos juegos.
          </Text>
        </View>
      ) : null}

      {syncError ? <ErrorNotice message={syncError} onDismiss={() => setSyncError(null)} /> : null}

      {showSkeleton ? (
        <PageLoadingSkeleton variant="library" />
      ) : libraryError && library.length === 0 ? (
        <View accessibilityRole="alert" className="items-center gap-3 rounded-3xl border border-terracotta-200 bg-terracotta-50 px-6 py-10">
          <Text className="text-center font-bold text-terracotta-700">{libraryError}</Text>
          <Press onPress={() => void ensureLibraryLoaded(true)} className="min-h-10 flex-row items-center gap-2 rounded-xl bg-fill-terracotta px-4">
            <Icon icon={RefreshCw} className="h-3.5 w-3.5 text-white" />
            <Text className="text-xs font-bold text-white">Reintentar</Text>
          </Press>
        </View>
      ) : library.length === 0 ? (
        <View className="items-center gap-4 rounded-3xl border border-dashed border-border-strong bg-surface/80 px-6 py-14">
          <View className="h-12 w-12 items-center justify-center rounded-2xl bg-forest-50">
            <Icon icon={Sparkles} className="h-6 w-6 text-forest-700" />
          </View>
          <View className="gap-1">
            <Text className="text-center font-display text-2xl font-semibold text-ink">Tu ludoteca está vacía</Text>
            <Text className="text-center text-sm text-ink-muted">
              Importá automáticamente todos tus juegos desde <Text className="text-sm font-bold text-ink-muted">BoardGameGeek</Text> o buscá
              títulos manualmente para empezar a armar el pool del grupo.
            </Text>
          </View>
          <View className="flex-row flex-wrap justify-center gap-2.5 pt-1">
            <Press onPress={() => setEditingBggUser(true)} className="min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-5">
              <Icon icon={RefreshCw} className="h-4 w-4 text-white" />
              <Text className="text-sm font-bold text-white">Sincronizar desde BGG</Text>
            </Press>
            <Press onPress={() => setAddModalOpen(true)} className="min-h-11 flex-row items-center gap-2 rounded-xl border border-border bg-surface px-4">
              <Icon icon={Search} className="h-4 w-4 text-ink" />
              <Text className="text-sm font-bold text-ink">Buscar manualmente</Text>
            </Press>
          </View>
        </View>
      ) : (
        <>
          <View className="gap-3">
            <FlatList
              horizontal
              data={STATUS_TABS}
              keyExtractor={(tab) => tab.id}
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-1.5"
              accessibilityRole="tablist"
              renderItem={({ item: tab }) => {
                const active = statusFilter === tab.id;
                return (
                  <Press
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onPress={() => setStatusFilter(tab.id)}
                    className={cx(
                      'min-h-9 flex-row items-center gap-1.5 rounded-full border px-3.5',
                      active ? 'border-forest-600 bg-fill-forest shadow-xs' : 'border-border bg-surface',
                    )}
                  >
                    <Text className={cx('text-xs font-bold', active ? 'text-white' : 'text-ink-muted')}>{tab.label}</Text>
                    <View className={cx('rounded-full px-1.5', active ? 'bg-white/20' : 'bg-canvas-subtle')}>
                      <Text className={cx('text-[10px] font-bold', active ? 'text-white' : 'text-ink-subtle')}>{statusCounts[tab.id]}</Text>
                    </View>
                  </Press>
                );
              }}
            />
            <View className="flex-row items-center gap-2">
              <Icon icon={ArrowUpDown} className="h-3.5 w-3.5 text-ink-muted" />
              <Text className="text-xs font-semibold text-ink-muted">Ordenar:</Text>
              <Select
                title="Ordenar"
                value={sortBy}
                options={SORT_OPTIONS}
                onChange={setSortBy}
                className="min-h-9 rounded-xl border border-border bg-surface px-2.5"
                textClassName="text-xs font-bold text-ink"
              />
            </View>
          </View>

          <FilterChipBar
            value={filters}
            onChange={setFilters}
            availableMechanics={availableMechanics}
            resultCount={filteredGames.length}
            totalCount={statusCounts[statusFilter]}
            placeholder="Buscar en tu colección..."
          />

          {filteredGames.length === 0 ? (
            <View className="gap-2 rounded-2xl border border-dashed border-border-strong bg-surface/70 px-6 py-12">
              <Text className="text-center font-display text-lg font-semibold text-ink">No encontramos juegos con esos filtros</Text>
              <Text className="text-center text-sm text-ink-muted">
                Probá limpiar algún filtro o agregar un título nuevo desde BoardGameGeek.
              </Text>
            </View>
          ) : null}
        </>
      )}
    </View>
  );

  const listData = showSkeleton || library.length === 0 ? [] : filteredGames;

  return (
    <View className="flex-1 bg-canvas">
      <FlatList
        data={listData}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListFooterComponent={<PageFooter />}
        ItemSeparatorComponent={() => <View className="h-4" />}
        contentContainerClassName="px-4 pb-10 pt-5"
        keyboardShouldPersistTaps="handled"
        initialNumToRender={6}
        windowSize={7}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} colorsClassName="accent-forest-600" />}
      />

      <GameDetailDrawer
        game={selectedEntry}
        status={selectedEntry?.status}
        notes={selectedEntry?.notes}
        language={selectedEntry?.language}
        onUpdateLanguage={(gameId, language) => {
          setSyncError(null);
          void updateLibraryItem(gameId, { language }).catch((err) => {
            setSyncError(err instanceof ApiError ? err.message : 'No se pudo actualizar el idioma. Se restauró el valor anterior.');
          });
        }}
        onUpdateStatus={(gameId, status) => {
          setSyncError(null);
          void updateLibraryItem(gameId, { status }).catch((err) => {
            setSyncError(
              err instanceof ApiError ? err.message : 'No se pudo actualizar el estado del juego. Se restauró el estado anterior.',
            );
          });
        }}
        onUpdateNotes={(gameId, notes) => {
          setSyncError(null);
          void updateLibraryItem(gameId, { notes }).catch((err) => {
            setSyncError(err instanceof ApiError ? err.message : 'No se pudieron guardar las notas. Se restauró el estado anterior.');
          });
        }}
        onRemove={selectedEntry ? () => handleRemoveFromLibrary(selectedEntry) : undefined}
        saleSlot={
          selectedEntry?.status === 'owned' ? (
            <View className="flex-row items-center justify-between gap-3 rounded-xl border border-border bg-canvas p-3">
              <View className="min-w-0 flex-1">
                <Text className="text-xs font-bold text-ink-subtle">Catálogo de venta</Text>
                <Text className="text-sm font-semibold text-ink" numberOfLines={1}>
                  {selectedEntry.forSale
                    ? `En venta${selectedEntry.salePrice != null ? ` · ${formatPrice(selectedEntry.salePrice, selectedEntry.saleCurrency)}` : ''}`
                    : 'No está a la venta'}
                </Text>
              </View>
              <Press
                onPress={() => {
                  const id = selectedEntry.id;
                  setSelectedGameId(null);
                  setSaleGameId(id);
                }}
                className="min-h-10 shrink-0 flex-row items-center gap-1.5 rounded-xl border border-border bg-surface px-3"
              >
                <Icon icon={Tag} className="h-3.5 w-3.5 text-ink" />
                <Text className="text-xs font-bold text-ink">{selectedEntry.forSale ? 'Editar' : 'Vender'}</Text>
              </Press>
            </View>
          ) : undefined
        }
        isProposed={selectedEntry && activeVotingSession ? activeVotingSession.proposals.some((p) => p.game.id === selectedEntry.id) : false}
        proposeLabel={activeVotingSession ? `Proponer en "${activeVotingSession.title.slice(0, 22)}…"` : 'Proponer en una juntada'}
        onPropose={activeVotingSession ? (game) => void handleProposeFromLibrary(game) : undefined}
        onClose={() => setSelectedGameId(null)}
      />

      <SaleEditorSheet
        game={saleEntry}
        onClose={() => setSaleGameId(null)}
        onSave={async (gameId, patch) => {
          await updateLibraryItem(gameId, patch);
          toast.show({
            text: patch.forSale === false ? 'Se quitó el juego de tu catálogo de venta.' : '¡Listo! Lo ves en Ludoteca → En venta.',
          });
        }}
      />

      <Sheet
        open={Boolean(gameToRemove)}
        onClose={() => setGameToRemove(null)}
        locked={removingGame}
        eyebrow="Quitar de mi ludoteca"
        title={gameToRemove ? `¿Eliminar “${gameToRemove.name}”?` : ''}
        footer={
          <View className="flex-row items-center justify-end gap-2">
            <Press
              disabled={removingGame}
              onPress={() => setGameToRemove(null)}
              className="min-h-10 items-center justify-center rounded-xl border border-border bg-surface px-4"
            >
              <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
            </Press>
            <Press
              disabled={removingGame}
              onPress={() => gameToRemove && void handleRemoveFromLibrary(gameToRemove)}
              className="min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-terracotta px-4"
            >
              {removingGame ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={Trash2} className="h-3.5 w-3.5 text-white" />}
              <Text className="text-xs font-bold text-white">Sí, quitar juego</Text>
            </Press>
          </View>
        }
      >
        {gameToRemove ? (
          <View className="flex-row items-start gap-3">
            <Image
              source={{ uri: gameToRemove.thumbnailUrl }}
              className="h-12 w-12 shrink-0 rounded-xl border border-border bg-canvas-subtle"
              contentFit="cover"
              cachePolicy="disk"
            />
            <Text className="flex-1 text-sm text-ink-muted">
              El juego se quitará de tu colección personal y dejará de aparecer en el pool de tus próximas juntadas. Si lo necesitás, podés volver a
              importarlo desde BoardGameGeek.
            </Text>
          </View>
        ) : null}
      </Sheet>

      <Sheet open={addModalOpen} onClose={() => setAddModalOpen(false)} eyebrow="BoardGameGeek XML API2" title="Buscar e importar juego" tall>
        <View className="flex-row items-center gap-2">
          <View className="relative flex-1 justify-center">
            <View className="absolute left-3.5 z-10" pointerEvents="none">
              <Icon icon={Search} className="h-4 w-4 text-ink-subtle" />
            </View>
            <Input
              value={bggQuery}
              onChangeText={setBggQuery}
              placeholder="Ej. Cascadia, Wingspan, Catan..."
              returnKeyType="search"
              onSubmitEditing={() => void handleBggSearchSubmit()}
              autoFocus
              className="min-h-11 rounded-xl border border-border bg-canvas/70 pl-10 pr-4 text-sm"
            />
          </View>
          <Press
            disabled={bggSearching || bggQuery.trim().length < 2}
            onPress={() => void handleBggSearchSubmit()}
            className="min-h-11 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-4"
          >
            {bggSearching ? <Spinner className="h-4 w-4 text-white" /> : <Text className="text-xs font-bold text-white">Buscar</Text>}
          </Press>
        </View>

        {bggSearchError ? (
          <View className="flex-row items-center gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2">
            <Icon icon={AlertCircle} className="h-4 w-4 text-terracotta-700" />
            <Text className="flex-1 text-xs font-semibold text-terracotta-700">{bggSearchError}</Text>
          </View>
        ) : null}

        {bggResults.length === 0 ? (
          <Text className="py-8 text-center text-sm text-ink-muted">
            {bggSearching ? 'Buscando en BoardGameGeek…' : 'Escribí el nombre de un juego y tocá Buscar para consultarlo en BGG.'}
          </Text>
        ) : (
          <View className="gap-2">
            {bggResults.map((item) => {
              const isImporting = importingBggIds.has(item.bggId);
              const alreadyInLibrary = Boolean(item.inLibraryStatus);
              const playersLabel =
                item.minPlayers && item.maxPlayers
                  ? item.minPlayers === item.maxPlayers
                    ? `${item.minPlayers} jug.`
                    : `${item.minPlayers}–${item.maxPlayers} jug.`
                  : null;
              return (
                <View key={item.bggId} className="flex-row items-center justify-between gap-3 rounded-xl border border-border bg-canvas/50 p-2.5">
                  <View className="min-w-0 flex-1 flex-row items-center gap-3">
                    <BggSearchThumbnail src={item.thumbnailUrl} name={item.name} />
                    <View className="min-w-0 flex-1 gap-0.5">
                      <Text className="text-sm font-bold text-ink" numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text className="text-xs text-ink-subtle">
                        {item.yearPublished ?? 'Sin año'} · BGG #{item.bggId}
                        {item.isExpansion ? ' · Expansión' : ''}
                      </Text>
                      {playersLabel || item.playingTimeMinutes ? (
                        <View className="flex-row flex-wrap items-center gap-2 pt-0.5">
                          {playersLabel ? (
                            <View className="flex-row items-center gap-1">
                              <Icon icon={Users} className="h-3 w-3 text-ink-muted opacity-70" />
                              <Text className="text-[11px] font-medium text-ink-muted">{playersLabel}</Text>
                            </View>
                          ) : null}
                          {item.playingTimeMinutes ? (
                            <View className="flex-row items-center gap-1">
                              <Icon icon={Clock} className="h-3 w-3 text-ink-muted opacity-70" />
                              <Text className="text-[11px] font-medium text-ink-muted">{item.playingTimeMinutes} min</Text>
                            </View>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  </View>
                  {alreadyInLibrary ? (
                    <View className="shrink-0 flex-row items-center gap-1 rounded-xl border border-forest-200 bg-forest-50 px-3 py-1.5">
                      <Icon icon={Check} className="h-3.5 w-3.5 text-forest-700" />
                      <Text className="text-xs font-bold text-forest-700">En ludoteca</Text>
                    </View>
                  ) : (
                    <Press
                      disabled={isImporting}
                      onPress={() => void handleImportGame(item.bggId, 'owned')}
                      className="min-h-9 shrink-0 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-3"
                    >
                      {isImporting ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={Plus} className="h-3.5 w-3.5 text-white" />}
                      <Text className="text-xs font-bold text-white">Sumar</Text>
                    </Press>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </Sheet>

      <Toast message={toast.message} />
    </View>
  );
}
