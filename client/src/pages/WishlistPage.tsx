import {
  AlertCircle,
  Check,
  Clock,
  Dices,
  ExternalLink,
  Gift,
  Loader2,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { wishlistApi } from '../api/endpoints';
import { GuestLockedView } from '../components/auth/GuestLockedView';
import { LibrarySectionNav } from '../components/library/LibrarySectionNav';
import { ShareLinkPanel } from '../components/library/ShareLinkPanel';
import { WishlistItemSheet } from '../components/library/WishlistItemSheet';
import { useAppState } from '../context/AppStateContext';
import { useAuth } from '../context/AuthContext';
import type { WishlistItem } from '../types/domain';
import { formatPrice, wishlistPriorityMeta } from '../utils/sale';

function Cover({ src, title }: { src: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex h-20 w-20 sm:h-24 sm:w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-canvas-subtle">
      {src && !failed ? (
        <img
          src={src}
          alt={`Portada de ${title}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Dices className="h-6 w-6 text-ink-subtle/70" aria-hidden="true" />
      )}
    </div>
  );
}

export function WishlistPage() {
  const { isAuthenticated, backendUser, loading: authLoading } = useAuth();
  const { ensureLibraryLoaded } = useAppState();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<WishlistItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { items: data } = await wishlistApi.list();
      setItems(data);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'No pudimos cargar tu wishlist.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !backendUser) return;
    void load();
  }, [isAuthenticated, backendUser, load]);

  const showToast = (text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };

  const existingBggIds = useMemo(
    () => new Set(items.flatMap((item) => (item.game ? [item.game.bggId] : []))),
    [items],
  );

  if (!authLoading && !isAuthenticated) {
    return (
      <GuestLockedView
        eyebrow="Tu ludoteca"
        pageTitle="Wishlist"
        pageSubtitle="Anotá los juegos que querés conseguir y compartí la lista."
        icon={Gift}
        lockTitle="Tu wishlist requiere una cuenta"
        lockDescription="Creá tu cuenta gratis para guardar los juegos que querés y compartir tu lista con un link."
        benefits={[
          'Agregá juegos desde BoardGameGeek o pegando el link de una tienda.',
          'Ordená por prioridad y guardá el precio que viste.',
          'Compartí tu wishlist con un link propio (ideal para regalos).',
        ]}
      />
    );
  }

  const handleSaved = (saved: WishlistItem, created: boolean) => {
    setItems((prev) => {
      const next = created ? [saved, ...prev] : prev.map((it) => (it.id === saved.id ? saved : it));
      return [...next].sort(
        (a, b) => a.priority - b.priority || b.createdAt.localeCompare(a.createdAt),
      );
    });
    showToast(created ? `¡"${saved.title}" agregado a tu wishlist!` : 'Cambios guardados.');
  };

  const handleAcquire = async (item: WishlistItem) => {
    setBusyId(item.id);
    setActionError(null);
    try {
      await wishlistApi.acquire(item.id);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      void ensureLibraryLoaded(true);
      showToast(`¡Bien ahí! "${item.title}" ya está en Mis juegos.`);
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
      await wishlistApi.remove(item.id);
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'No se pudo quitar de la wishlist.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <LibrarySectionNav />

      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-[var(--font-display)] text-3xl font-bold tracking-tight text-ink">
            Wishlist
          </h1>
          <p className="text-sm text-ink-muted">
            Los juegos que querés conseguir, separados de tu colección.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setSheetOpen(true);
          }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-forest-600 px-4 text-sm font-bold text-white hover:bg-forest-700 transition"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Agregar juego
        </button>
      </header>

      <ShareLinkPanel
        kind="wishlist"
        title="Compartí tu wishlist"
        description="Un link propio para que tus amigos vean qué juegos querés (las notas privadas no se muestran)."
        shareText="Mirá los juegos que tengo en mi wishlist 🎲"
      />

      {toast && (
        <div role="status" className="flex items-center gap-2 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-3 text-sm font-semibold text-forest-900">
          <Check className="h-4 w-4 shrink-0 text-forest-600" aria-hidden="true" />
          {toast}
        </div>
      )}
      {actionError && (
        <div role="alert" className="flex items-center gap-2 rounded-2xl border border-terracotta-200 bg-terracotta-50 px-4 py-3 text-xs font-semibold text-terracotta-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-ink-muted">
          <Loader2 className="h-5 w-5 animate-spin text-forest-600" aria-hidden="true" />
          Cargando tu wishlist…
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-3xl border border-terracotta-200 bg-terracotta-50 px-6 py-10 text-center space-y-3">
          <p className="font-bold text-terracotta-700">{loadError}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-terracotta-500 px-4 text-xs font-bold text-white hover:bg-terracotta-600"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border-strong bg-surface/80 px-6 py-12 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-ochre-50 text-ochre-700">
            <Gift className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-[var(--font-display)] text-xl font-bold text-ink">Tu wishlist está vacía</h2>
          <p className="mx-auto max-w-md text-sm text-ink-muted">
            Buscá un juego en BoardGameGeek o pegá el link de una tienda (Mercado Libre, tu tienda
            favorita…) y guardamos el nombre, la foto y el precio.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {items.map((item) => {
            const priority = wishlistPriorityMeta(item.priority);
            const price = formatPrice(item.price, item.currency);
            const busy = busyId === item.id;
            return (
              <li key={item.id} className="tabletop-card flex flex-col gap-3 p-3 sm:p-4">
                <div className="flex gap-3">
                  <Cover src={item.imageUrl} title={item.title} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${priority.className}`}>
                        {priority.label}
                      </span>
                      {item.alreadyOwned && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-forest-200 bg-forest-50 px-2 py-0.5 text-[11px] font-bold text-forest-700">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Ya lo tenés
                        </span>
                      )}
                    </div>
                    <h3 className="text-[15px] font-bold leading-snug text-ink line-clamp-2">{item.title}</h3>
                    {item.game && (
                      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-muted num-tabular">
                        {(item.game.yearPublished ?? 0) > 0 && <span>{item.game.yearPublished}</span>}
                        {item.game.minPlayers && item.game.maxPlayers && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            {item.game.minPlayers === item.game.maxPlayers
                              ? item.game.minPlayers
                              : `${item.game.minPlayers}–${item.game.maxPlayers}`}
                          </span>
                        )}
                        {item.game.playingTimeMinutes && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {item.game.playingTimeMinutes} min
                          </span>
                        )}
                      </p>
                    )}
                    {(price || item.storeName) && (
                      <p className="text-sm">
                        {price && <strong className="font-extrabold text-ink num-tabular">{price}</strong>}
                        {item.storeName && (
                          <span className="text-xs text-ink-muted">
                            {price ? ' en ' : ''}
                            {item.storeName}
                          </span>
                        )}
                      </p>
                    )}
                    {item.notes && <p className="text-xs italic text-ink-subtle line-clamp-2">{item.notes}</p>}
                  </div>
                </div>

                {confirmDeleteId === item.id ? (
                  <div className="flex flex-wrap items-center justify-end gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 p-2.5">
                    <span className="mr-auto text-xs font-semibold text-terracotta-700">¿Quitar de la wishlist?</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-11 rounded-lg border border-border bg-surface px-3 text-xs font-semibold text-ink-muted"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(item)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-terracotta-600 px-3 text-xs font-bold text-white"
                    >
                      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                      Quitar
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border/80 pt-3">
                    {item.storeUrl && (
                      <a
                        href={item.storeUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-bold text-ink hover:bg-canvas-subtle"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        Ver en tienda
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={busy || !item.game}
                      onClick={() => void handleAcquire(item)}
                      title={item.game ? 'Pasarlo a Mis juegos' : 'Vinculalo con BGG (Editar) para pasarlo a tu ludoteca'}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-forest-600 px-3 text-xs font-bold text-white hover:bg-forest-700 disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      ¡Lo conseguí!
                    </button>
                    {!item.game && (
                      <span className="text-[11px] text-ink-subtle">
                        Vinculalo con BGG (Editar) para pasarlo a tu ludoteca
                      </span>
                    )}
                    <div className="ml-auto flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(item);
                          setSheetOpen(true);
                        }}
                        aria-label={`Editar ${item.title}`}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted hover:bg-canvas-subtle hover:text-ink"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label={`Quitar ${item.title} de la wishlist`}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted hover:bg-terracotta-50 hover:text-terracotta-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <WishlistItemSheet
        open={sheetOpen}
        item={editing}
        existingBggIds={existingBggIds}
        onClose={() => setSheetOpen(false)}
        onSaved={handleSaved}
      />
    </div>
  );
}
