import { AlertCircle, Dices, Pencil, Plus, RefreshCw, Search, Tag } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Page } from '@/components/layout/Page';
import { LibrarySectionNav } from '@/components/library/LibrarySectionNav';
import { SaleEditorSheet } from '@/components/library/SaleEditorSheet';
import { SaleLanguageDetail } from '@/components/library/SaleLanguageDetail';
import { ShareLinkPanel } from '@/components/library/ShareLinkPanel';
import { PageLoadingSkeleton } from '@/components/ui/PageLoadingSkeleton';
import { Sheet } from '@/components/ui/Sheet';
import { Toast, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/auth';
import { useAppState } from '@/core/context/AppStateContext';
import type { LibraryGameItem } from '@/core/types/domain';
import { isGameLanguage } from '@/core/utils/gameLanguage';
import { formatPrice, saleConditionLabel, saleGameTitle } from '@/core/utils/sale';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';

function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function Thumb({ src, className }: { src: string | null | undefined; className: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <View className={`${className} shrink-0 items-center justify-center border border-border bg-canvas-subtle`}>
        <Icon icon={Dices} className="h-6 w-6 text-ink-subtle/70" />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: src }}
      onError={() => setFailed(true)}
      contentFit="cover"
      cachePolicy="disk"
      className={`${className} shrink-0 border border-border bg-canvas-subtle`}
    />
  );
}

export function SaleCatalogScreen() {
  const { isAuthenticated, backendUser } = useAuth();
  const { library, isBootstrapping, isLibraryLoaded, isLibraryLoading, libraryError, ensureLibraryLoaded, updateLibraryItem } =
    useAppState();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!isAuthenticated || !backendUser) return;
    void ensureLibraryLoaded();
  }, [isAuthenticated, backendUser, ensureLibraryLoaded]);

  const forSale = useMemo(
    () =>
      library
        .filter((game) => game.forSale && game.status === 'owned')
        .map((game) => ({ game, title: saleGameTitle(game.name, game.nameEs, game.language) }))
        .sort((a, b) => a.title.localeCompare(b.title, 'es')),
    [library],
  );

  const candidates = useMemo(() => {
    const query = normalize(pickerQuery.trim());
    return library
      .filter((game) => game.status === 'owned' && !game.forSale)
      .filter((game) => !query || normalize(`${game.name} ${game.nameEs ?? ''}`).includes(query))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [library, pickerQuery]);

  const totals = useMemo(() => {
    const byCurrency = new Map<string, number>();
    for (const { game } of forSale) {
      if (game.salePrice == null) continue;
      const currency = game.saleCurrency ?? 'ARS';
      byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + game.salePrice);
    }
    return Array.from(byCurrency.entries())
      .map(([currency, total]) => formatPrice(total, currency))
      .filter(Boolean)
      .join(' + ');
  }, [forSale]);

  const editing: LibraryGameItem | null = editingId ? (library.find((game) => game.id === editingId) ?? null) : null;
  const wasListed = Boolean(editing?.forSale);

  const loadingLibrary =
    isBootstrapping || (!isLibraryLoaded && !libraryError && library.length === 0) || (isLibraryLoading && library.length === 0);

  return (
    <View className="flex-1 bg-canvas">
      <Page
        className="gap-5"
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void ensureLibraryLoaded(true).finally(() => setRefreshing(false));
        }}
      >
        <LibrarySectionNav />

        <View className="gap-3">
          <View className="gap-1">
            <Text accessibilityRole="header" className="font-display text-3xl font-semibold tracking-tight text-ink">
              Catálogo de venta
            </Text>
            <Text className="text-sm text-ink-muted">
              {forSale.length === 0
                ? 'Elegí juegos de tu colección para ofrecerlos.'
                : `${forSale.length} ${forSale.length === 1 ? 'juego publicado' : 'juegos publicados'}${totals ? ` · ${totals} en total` : ''}`}
            </Text>
          </View>
          <Press
            onPress={() => {
              setPickerQuery('');
              setPickerOpen(true);
            }}
            className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-fill-forest px-4"
          >
            <Icon icon={Plus} className="h-4 w-4 text-white" />
            <Text className="text-sm font-bold text-white">Poner un juego en venta</Text>
          </Press>
        </View>

        <ShareLinkPanel
          kind="sale"
          title="Tu link de venta"
          description="Compartilo por WhatsApp o redes: muestra los juegos publicados con su estado y precio, sin necesidad de cuenta."
          shareText="Estos son los juegos que estoy vendiendo 🎲"
        />

        {loadingLibrary ? (
          <PageLoadingSkeleton variant="library" />
        ) : libraryError && library.length === 0 ? (
          <View accessibilityRole="alert" className="flex-row flex-wrap items-center gap-2 rounded-2xl border border-terracotta-200 bg-terracotta-50 px-4 py-3">
            <Icon icon={AlertCircle} className="h-4 w-4 text-terracotta-700" />
            <Text className="flex-1 text-sm font-semibold text-terracotta-700">{libraryError}</Text>
            <Press
              onPress={() => void ensureLibraryLoaded(true)}
              className="min-h-11 flex-row items-center gap-1.5 rounded-xl bg-fill-terracotta px-4"
            >
              <Icon icon={RefreshCw} className="h-3.5 w-3.5 text-white" />
              <Text className="text-xs font-bold text-white">Reintentar</Text>
            </Press>
          </View>
        ) : forSale.length === 0 ? (
          <View className="items-center gap-3 rounded-3xl border border-dashed border-border-strong bg-surface/80 px-6 py-12">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-forest-50">
              <Icon icon={Tag} className="h-6 w-6 text-forest-700" />
            </View>
            <Text className="font-display text-xl font-semibold text-ink">Todavía no publicaste juegos</Text>
            <Text className="text-center text-sm text-ink-muted">
              Tocá <Text className="text-sm font-bold text-ink-muted">Poner un juego en venta</Text>, elegí uno de tu colección
              y cargale precio y estado. También podés hacerlo desde la ficha de cada juego en Mis juegos.
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            {forSale.map(({ game, title }) => {
              const price = formatPrice(game.salePrice, game.saleCurrency);
              const condition = saleConditionLabel(game.saleCondition);
              return (
                <View key={game.id} className="flex-row gap-3 rounded-2xl border border-border bg-surface p-3 shadow-sm">
                  <Thumb src={game.thumbnailUrl || game.imageUrl} className="h-20 w-20 rounded-xl" />
                  <View className="min-w-0 flex-1 gap-1">
                    <Text numberOfLines={2} className="text-sm font-bold leading-snug text-ink">
                      {title}
                    </Text>
                    {condition || isGameLanguage(game.language) ? (
                      <View className="flex-row flex-wrap gap-x-3 gap-y-0.5">
                        {condition ? <Text className="text-xs text-ink-muted">{condition}</Text> : null}
                        <SaleLanguageDetail language={game.language} />
                      </View>
                    ) : null}
                    {price ? (
                      <Text className="text-base font-extrabold text-ink">{price}</Text>
                    ) : (
                      <Text className="text-sm font-semibold text-ink-muted">Consultar precio</Text>
                    )}
                  </View>
                  <Press
                    onPress={() => setEditingId(game.id)}
                    accessibilityLabel={`Editar publicación de ${title}`}
                    className="h-10 w-10 items-center justify-center self-start rounded-xl"
                  >
                    <Icon icon={Pencil} className="h-4 w-4 text-ink-muted" />
                  </Press>
                </View>
              );
            })}
          </View>
        )}
      </Page>

      <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} eyebrow="Catálogo de venta" title="¿Qué juego querés vender?" tall>
        <View className="relative justify-center">
          <View className="absolute left-3.5 z-10" pointerEvents="none">
            <Icon icon={Search} className="h-4 w-4 text-ink-subtle" />
          </View>
          <Input
            value={pickerQuery}
            onChangeText={setPickerQuery}
            placeholder="Buscar en tus juegos…"
            accessibilityLabel="Buscar en tus juegos"
            returnKeyType="search"
            className="min-h-11 rounded-xl border border-border bg-canvas/70 pl-10 pr-3 text-base"
          />
        </View>
        {candidates.length === 0 ? (
          <Text className="py-6 text-center text-sm text-ink-muted">
            {library.some((game) => game.status === 'owned')
              ? 'No hay juegos que coincidan (los que ya están en venta no aparecen acá).'
              : 'No tenés juegos marcados como "Lo tengo" en tu ludoteca.'}
          </Text>
        ) : (
          <View className="gap-1.5">
            {candidates.slice(0, 80).map((game) => (
              <Press
                key={game.id}
                onPress={() => {
                  setPickerOpen(false);
                  setEditingId(game.id);
                }}
                className="flex-row items-center gap-3 rounded-xl border border-border bg-canvas/50 p-2"
              >
                <Thumb src={game.thumbnailUrl || game.imageUrl} className="h-11 w-11 rounded-lg" />
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="text-sm font-bold text-ink">
                    {game.name}
                  </Text>
                  <Text numberOfLines={1} className="text-xs text-ink-subtle">
                    {game.nameEs ? `${game.nameEs} · ` : ''}
                    {game.yearPublished > 0 ? game.yearPublished : 'Sin año'}
                  </Text>
                </View>
                <Icon icon={Tag} className="h-4 w-4 text-forest-600" />
              </Press>
            ))}
          </View>
        )}
      </Sheet>

      <SaleEditorSheet
        game={editing}
        onClose={() => setEditingId(null)}
        onSave={async (gameId, patch) => {
          await updateLibraryItem(gameId, patch);
          toast.show({
            text:
              patch.forSale === false
                ? 'Se quitó el juego de tu catálogo.'
                : wasListed
                  ? 'Publicación actualizada.'
                  : '¡Juego publicado en tu catálogo!',
          });
        }}
      />
      <Toast message={toast.message} />
    </View>
  );
}
