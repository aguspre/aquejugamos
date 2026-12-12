import * as WebBrowser from 'expo-web-browser';
import {
  Check,
  Clock,
  Dices,
  ExternalLink,
  Gift,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Page } from '@/components/layout/Page';
import { LibrarySectionNav } from '@/components/library/LibrarySectionNav';
import { ShareLinkPanel } from '@/components/library/ShareLinkPanel';
import { WishlistItemSheet } from '@/components/library/WishlistItemSheet';
import { ErrorNotice } from '@/components/ui/Notice';
import { Toast, useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/auth';
import { ApiError } from '@/core/api/client';
import { wishlistApi } from '@/core/api/endpoints';
import { onOutboxSynced } from '@/lib/offline/outbox';
import { loadWishlist, removeWishlistItem } from '@/lib/offline/wishlist';
import { useAppState } from '@/core/context/AppStateContext';
import type { WishlistItem } from '@/core/types/domain';
import { formatPrice, wishlistPriorityMeta } from '@/core/utils/sale';
import { cx, splitTextClasses } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

/** Solo abrimos links http(s): el link de la tienda lo escribe el usuario. */
export function openExternalUrl(url: string | null | undefined) {
  if (!url || !/^https?:\/\//i.test(url)) return;
  void WebBrowser.openBrowserAsync(url).catch(() => undefined);
}

function Cover({ src, title }: { src: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <View className="h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-canvas-subtle">
      {src && !failed ? (
        <Image
          source={{ uri: src }}
          accessibilityLabel={`Portada de ${title}`}
          onError={() => setFailed(true)}
          contentFit="cover"
          cachePolicy="disk"
          className="h-full w-full"
        />
      ) : (
        <Icon icon={Dices} className="h-6 w-6 text-ink-subtle/70" />
      )}
    </View>
  );
}

export function WishlistScreen() {
  const { isAuthenticated, backendUser } = useAuth();
  const { ensureLibraryLoaded } = useAppState();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const toast = useToast();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<WishlistItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Solo vale la respuesta del último pedido, y ninguna pedida antes de un cambio local.
  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoadError(null);
    try {
      await loadWishlist((data) => {
        if (seq !== loadSeqRef.current) return;
        setItems(data);
        setLoading(false);
      });
    } catch (err) {
      if (seq === loadSeqRef.current) setLoadError(err instanceof ApiError ? err.message : 'No pudimos cargar tu wishlist.');
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !backendUser) return;
    void load();
  }, [isAuthenticated, backendUser, load]);

  // Al mandarse los cambios hechos sin conexión, se recarga con lo que guardó el servidor.
  useEffect(
    () =>
      onOutboxSynced((ops) => {
        if (ops.some((op) => op.kind.startsWith('wishlist.'))) void load();
      }),
    [load],
  );

  const existingBggIds = useMemo(
    () => new Set(items.flatMap((item) => (item.game ? [item.game.bggId] : []))),
    [items],
  );

  const handleSaved = (saved: WishlistItem, created: boolean) => {
    loadSeqRef.current += 1;
    setItems((prev) => {
      const next = created ? [saved, ...prev] : prev.map((it) => (it.id === saved.id ? saved : it));
      return [...next].sort((a, b) => a.priority - b.priority || b.createdAt.localeCompare(a.createdAt));
    });
    toast.show({ text: created ? `¡"${saved.title}" agregado a tu wishlist!` : 'Cambios guardados.' });
  };

  const handleAcquire = async (item: WishlistItem) => {
    setBusyId(item.id);
    setActionError(null);
    try {
      await wishlistApi.acquire(item.id);
      loadSeqRef.current += 1;
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      void ensureLibraryLoaded(true);
      toast.show({ text: `¡Bien ahí! "${item.title}" ya está en Mis juegos.` });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'No se pudo mover a tu ludoteca.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: WishlistItem) => {
    setBusyId(item.id);
    setActionError(null);
    try {
      await removeWishlistItem(item);
      loadSeqRef.current += 1;
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'No se pudo quitar de la wishlist.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View className="flex-1 bg-canvas">
      <Page
        className="gap-5"
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void load().finally(() => setRefreshing(false));
        }}
      >
        <LibrarySectionNav />

        <View className="gap-3">
          <View className="gap-1">
            <Text accessibilityRole="header" className="font-display text-3xl font-semibold tracking-tight text-ink">
              Wishlist
            </Text>
            <Text className="text-sm text-ink-muted">Los juegos que querés conseguir, separados de tu colección.</Text>
          </View>
          <Press
            onPress={() => {
              setEditing(null);
              setSheetOpen(true);
            }}
            className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-fill-forest px-4"
          >
            <Icon icon={Plus} className="h-4 w-4 text-white" />
            <Text className="text-sm font-bold text-white">Agregar juego</Text>
          </Press>
        </View>

        <ShareLinkPanel
          kind="wishlist"
          title="Compartí tu wishlist"
          description="Un link propio para que tus amigos vean qué juegos querés (las notas privadas no se muestran)."
          shareText="Mirá los juegos que tengo en mi wishlist 🎲"
        />

        {actionError ? <ErrorNotice message={actionError} onDismiss={() => setActionError(null)} /> : null}

        {loading ? (
          <View className="flex-row items-center justify-center gap-2 py-12">
            <Spinner className="h-5 w-5 text-forest-600" />
            <Text className="text-sm font-semibold text-ink-muted">Cargando tu wishlist…</Text>
          </View>
        ) : loadError ? (
          <View accessibilityRole="alert" className="items-center gap-3 rounded-3xl border border-terracotta-200 bg-terracotta-50 px-6 py-10">
            <Text className="text-center font-bold text-terracotta-700">{loadError}</Text>
            <Press onPress={() => void load()} className="min-h-10 flex-row items-center gap-2 rounded-xl bg-fill-terracotta px-4">
              <Icon icon={RefreshCw} className="h-3.5 w-3.5 text-white" />
              <Text className="text-xs font-bold text-white">Reintentar</Text>
            </Press>
          </View>
        ) : items.length === 0 ? (
          <View className="items-center gap-3 rounded-3xl border border-dashed border-border-strong bg-surface/80 px-6 py-12">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-ochre-50">
              <Icon icon={Gift} className="h-6 w-6 text-ochre-700" />
            </View>
            <Text className="font-display text-xl font-semibold text-ink">Tu wishlist está vacía</Text>
            <Text className="text-center text-sm text-ink-muted">
              Buscá un juego en BoardGameGeek o pegá el link de una tienda (Mercado Libre, tu tienda favorita…) y guardamos
              el nombre, la foto y el precio.
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            {items.map((item) => {
              const priority = wishlistPriorityMeta(item.priority);
              const priorityCls = splitTextClasses(priority.className);
              const price = formatPrice(item.price, item.currency);
              const busy = busyId === item.id;
              const players =
                item.game?.minPlayers && item.game.maxPlayers
                  ? item.game.minPlayers === item.game.maxPlayers
                    ? String(item.game.minPlayers)
                    : `${item.game.minPlayers}–${item.game.maxPlayers}`
                  : null;
              return (
                <View key={item.id} className="gap-3 rounded-2xl border border-border bg-surface p-3 shadow-sm">
                  <View className="flex-row gap-3">
                    <Cover src={item.imageUrl} title={item.title} />
                    <View className="min-w-0 flex-1 gap-1.5">
                      <View className="flex-row flex-wrap items-center gap-1.5">
                        <View className={cx('rounded-full border px-2 py-0.5', priorityCls.box)}>
                          <Text className={cx('text-[11px] font-bold', priorityCls.text)}>{priority.label}</Text>
                        </View>
                        {item.alreadyOwned ? (
                          <View className="flex-row items-center gap-1 rounded-full border border-forest-200 bg-forest-50 px-2 py-0.5">
                            <Icon icon={Check} className="h-3 w-3 text-forest-700" />
                            <Text className="text-[11px] font-bold text-forest-700">Ya lo tenés</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text numberOfLines={2} className="text-[15px] font-bold leading-snug text-ink">
                        {item.title}
                      </Text>
                      {item.game ? (
                        <View className="flex-row flex-wrap items-center gap-x-2.5 gap-y-0.5">
                          {(item.game.yearPublished ?? 0) > 0 ? (
                            <Text className="text-xs text-ink-muted">{item.game.yearPublished}</Text>
                          ) : null}
                          {players ? (
                            <View className="flex-row items-center gap-1">
                              <Icon icon={Users} className="h-3 w-3 text-ink-muted" />
                              <Text className="text-xs text-ink-muted">{players}</Text>
                            </View>
                          ) : null}
                          {item.game.playingTimeMinutes ? (
                            <View className="flex-row items-center gap-1">
                              <Icon icon={Clock} className="h-3 w-3 text-ink-muted" />
                              <Text className="text-xs text-ink-muted">{item.game.playingTimeMinutes} min</Text>
                            </View>
                          ) : null}
                        </View>
                      ) : null}
                      {price || item.storeName ? (
                        <Text className="text-sm">
                          {price ? <Text className="font-extrabold text-ink">{price}</Text> : null}
                          {item.storeName ? (
                            <Text className="text-xs text-ink-muted">
                              {price ? ' en ' : ''}
                              {item.storeName}
                            </Text>
                          ) : null}
                        </Text>
                      ) : null}
                      {item.notes ? (
                        <Text numberOfLines={2} className="text-xs italic text-ink-subtle">
                          {item.notes}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  {confirmDeleteId === item.id ? (
                    <View className="flex-row flex-wrap items-center justify-end gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 p-2.5">
                      <Text className="mr-auto text-xs font-semibold text-terracotta-700">¿Quitar de la wishlist?</Text>
                      <Press
                        disabled={busy}
                        onPress={() => setConfirmDeleteId(null)}
                        className="min-h-11 justify-center rounded-lg border border-border bg-surface px-3"
                      >
                        <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
                      </Press>
                      <Press
                        disabled={busy}
                        onPress={() => void handleDelete(item)}
                        className="min-h-11 flex-row items-center gap-1.5 rounded-lg bg-fill-terracotta px-3"
                      >
                        {busy ? <Spinner className="h-3.5 w-3.5 text-white" /> : null}
                        <Text className="text-xs font-bold text-white">Quitar</Text>
                      </Press>
                    </View>
                  ) : (
                    <View className="flex-row flex-wrap items-center gap-2 border-t border-border/80 pt-3">
                      {item.storeUrl ? (
                        <Press
                          onPress={() => openExternalUrl(item.storeUrl)}
                          accessibilityRole="link"
                          className="min-h-11 flex-row items-center gap-1.5 rounded-xl border border-border bg-surface px-3"
                        >
                          <Icon icon={ExternalLink} className="h-3.5 w-3.5 text-ink" />
                          <Text className="text-xs font-bold text-ink">Ver en tienda</Text>
                        </Press>
                      ) : null}
                      <Press
                        disabled={busy || !item.game}
                        haptic
                        onPress={() => void handleAcquire(item)}
                        accessibilityHint={item.game ? 'Pasarlo a Mis juegos' : 'Vinculalo con BGG (Editar) para pasarlo a tu ludoteca'}
                        className={cx(
                          'min-h-11 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-3',
                          (busy || !item.game) && 'opacity-50',
                        )}
                      >
                        {busy ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={PackageCheck} className="h-3.5 w-3.5 text-white" />}
                        <Text className="text-xs font-bold text-white">¡Lo conseguí!</Text>
                      </Press>
                      <View className="ml-auto flex-row items-center gap-1">
                        <Press
                          onPress={() => {
                            setEditing(item);
                            setSheetOpen(true);
                          }}
                          accessibilityLabel={`Editar ${item.title}`}
                          className="h-11 w-11 items-center justify-center rounded-xl"
                        >
                          <Icon icon={Pencil} className="h-4 w-4 text-ink-muted" />
                        </Press>
                        <Press
                          onPress={() => setConfirmDeleteId(item.id)}
                          accessibilityLabel={`Quitar ${item.title} de la wishlist`}
                          className="h-11 w-11 items-center justify-center rounded-xl"
                        >
                          <Icon icon={Trash2} className="h-4 w-4 text-ink-muted" />
                        </Press>
                      </View>
                      {!item.game ? (
                        <Text className="w-full text-[11px] text-ink-subtle">
                          Vinculalo con BGG (Editar) para pasarlo a tu ludoteca
                        </Text>
                      ) : null}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </Page>

      <WishlistItemSheet
        open={sheetOpen}
        item={editing}
        existingBggIds={existingBggIds}
        onClose={() => setSheetOpen(false)}
        onSaved={handleSaved}
      />
      <Toast message={toast.message} />
    </View>
  );
}
