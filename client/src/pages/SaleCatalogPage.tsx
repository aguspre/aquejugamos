import { AlertCircle, Check, Dices, Pencil, Plus, RefreshCw, Search, Tag } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GuestLockedView } from '../components/auth/GuestLockedView';
import { LibrarySectionNav } from '../components/library/LibrarySectionNav';
import { SaleEditorSheet } from '../components/library/SaleEditorSheet';
import { ShareLinkPanel } from '../components/library/ShareLinkPanel';
import { SaleLanguageDetail } from '../components/library/SaleLanguageDetail';
import { PageLoadingSkeleton } from '../components/ui/PageLoadingSkeleton';
import { Sheet } from '../components/ui/Sheet';
import { useAppState } from '../context/AppStateContext';
import { useAuth } from '../context/AuthContext';
import type { LibraryGameItem } from '../types/domain';
import { isGameLanguage } from '../utils/gameLanguage';
import { formatPrice, saleConditionLabel, saleGameTitle } from '../utils/sale';

function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function SaleCatalogPage() {
  const { isAuthenticated, backendUser, loading: authLoading } = useAuth();
  const {
    library,
    isBootstrapping,
    isLibraryLoaded,
    isLibraryLoading,
    libraryError,
    ensureLibraryLoaded,
    updateLibraryItem,
  } = useAppState();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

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

  if (!authLoading && !isAuthenticated) {
    return (
      <GuestLockedView
        eyebrow="Tu ludoteca"
        pageTitle="Catálogo de venta"
        pageSubtitle="Publicá los juegos que querés vender y compartilos con un link."
        icon={Tag}
        lockTitle="El catálogo de venta requiere una cuenta"
        lockDescription="Creá tu cuenta gratis para marcar los juegos que vendés, ponerles precio y compartir tu catálogo."
        benefits={[
          'Elegí juegos de tu colección y ponele precio y estado a cada copia.',
          'Compartí un link público con tu catálogo, sin que tengan que registrarse.',
          'Actualizá precios o retirá juegos cuando quieras.',
        ]}
      />
    );
  }

  const editing: LibraryGameItem | null = editingId
    ? (library.find((game) => game.id === editingId) ?? null)
    : null;
  const wasListed = Boolean(editing?.forSale);

  const loadingLibrary =
    isBootstrapping ||
    (!isLibraryLoaded && !libraryError && library.length === 0) ||
    (isLibraryLoading && library.length === 0);

  return (
    <div className="space-y-5">
      <LibrarySectionNav />

      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">
            Catálogo de venta
          </h1>
          <p className="text-sm text-ink-muted">
            {forSale.length === 0
              ? 'Elegí juegos de tu colección para ofrecerlos.'
              : `${forSale.length} ${forSale.length === 1 ? 'juego publicado' : 'juegos publicados'}${totals ? ` · ${totals} en total` : ''}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setPickerQuery('');
            setPickerOpen(true);
          }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-forest-600 px-4 text-sm font-bold text-white hover:bg-forest-700 transition"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Poner un juego en venta
        </button>
      </header>

      <ShareLinkPanel
        kind="sale"
        title="Tu link de venta"
        description="Compartilo por WhatsApp o redes: muestra los juegos publicados con su estado y precio, sin necesidad de cuenta."
        shareText="Estos son los juegos que estoy vendiendo 🎲"
      />

      {toast && (
        <div role="status" className="flex items-center gap-2 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-3 text-sm font-semibold text-forest-900">
          <Check className="h-4 w-4 shrink-0 text-forest-600" aria-hidden="true" />
          {toast}
        </div>
      )}

      {loadingLibrary ? (
        <PageLoadingSkeleton variant="library" />
      ) : libraryError && library.length === 0 ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-2xl border border-terracotta-200 bg-terracotta-50 px-4 py-3 text-sm font-semibold text-terracotta-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{libraryError}</span>
          <button
            type="button"
            onClick={() => void ensureLibraryLoaded(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-terracotta-500 px-4 text-xs font-bold text-white hover:bg-terracotta-600"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      ) : forSale.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border-strong bg-surface/80 px-6 py-12 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-50 text-forest-700">
            <Tag className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-xl font-semibold text-ink">Todavía no publicaste juegos</h2>
          <p className="mx-auto max-w-md text-sm text-ink-muted">
            Tocá <strong>Poner un juego en venta</strong>, elegí uno de tu colección y cargale precio y
            estado. También podés hacerlo desde la ficha de cada juego en Mis juegos.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {forSale.map(({ game, title }) => {
            const price = formatPrice(game.salePrice, game.saleCurrency);
            const condition = saleConditionLabel(game.saleCondition);
            return (
              <li key={game.id} className="tabletop-card flex gap-3 p-3">
                {game.thumbnailUrl || game.imageUrl ? (
                  <img
                    src={game.thumbnailUrl || game.imageUrl}
                    alt={`Portada de ${title}`}
                    loading="lazy"
                    className="h-20 w-20 shrink-0 rounded-xl border border-border bg-canvas-subtle object-cover"
                  />
                ) : (
                  <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-border bg-canvas-subtle">
                    <Dices className="h-6 w-6 text-ink-subtle/70" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="text-sm font-bold leading-snug text-ink line-clamp-2">{title}</h3>
                  {(condition || isGameLanguage(game.language)) && (
                    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-muted">
                      {condition && <span>{condition}</span>}
                      <SaleLanguageDetail language={game.language} />
                    </p>
                  )}
                  <p className="text-base font-extrabold text-ink num-tabular">
                    {price ?? <span className="text-sm font-semibold text-ink-muted">Consultar precio</span>}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingId(game.id)}
                  aria-label={`Editar publicación de ${title}`}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center self-start rounded-xl text-ink-muted hover:bg-canvas-subtle hover:text-ink"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        eyebrow="Catálogo de venta"
        title="¿Qué juego querés vender?"
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
          <input
            type="search"
            value={pickerQuery}
            onChange={(e) => setPickerQuery(e.target.value)}
            placeholder="Buscar en tus juegos…"
            aria-label="Buscar en tus juegos"
            className="w-full min-h-11 rounded-xl border border-border bg-canvas/70 pl-10 pr-3 text-base sm:text-sm text-ink focus:border-forest-600 focus:bg-surface focus:outline-none"
          />
        </div>
        {candidates.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-muted">
            {library.some((game) => game.status === 'owned')
              ? 'No hay juegos que coincidan (los que ya están en venta no aparecen acá).'
              : 'No tenés juegos marcados como "Lo tengo" en tu ludoteca.'}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {candidates.slice(0, 80).map((game) => (
              <li key={game.id}>
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    setEditingId(game.id);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-border bg-canvas/50 p-2 text-left hover:border-forest-600 hover:bg-forest-50/60 transition"
                >
                  {game.thumbnailUrl || game.imageUrl ? (
                    <img
                      src={game.thumbnailUrl || game.imageUrl}
                      alt=""
                      loading="lazy"
                      className="h-11 w-11 shrink-0 rounded-lg border border-border object-cover"
                    />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-canvas-subtle">
                      <Dices className="h-4 w-4 text-ink-subtle" aria-hidden="true" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ink">{game.name}</span>
                    <span className="block truncate text-xs text-ink-subtle num-tabular">
                      {game.nameEs ? `${game.nameEs} · ` : ''}
                      {game.yearPublished > 0 ? game.yearPublished : 'Sin año'}
                    </span>
                  </span>
                  <Tag className="h-4 w-4 shrink-0 text-forest-600" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      <SaleEditorSheet
        game={editing}
        onClose={() => setEditingId(null)}
        onSave={async (gameId, patch) => {
          await updateLibraryItem(gameId, patch);
          setToast(
            patch.forSale === false
              ? 'Se quitó el juego de tu catálogo.'
              : wasListed
                ? 'Publicación actualizada.'
                : '¡Juego publicado en tu catálogo!',
          );
          if (toastTimer.current) clearTimeout(toastTimer.current);
          toastTimer.current = setTimeout(() => setToast(null), 4000);
        }}
      />
    </div>
  );
}
