import { Check, Clock, Dices, ExternalLink, Info, Loader2, Plus, Search, Tag, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { publicApi } from '../api/endpoints';
import { mapUserSummary } from '../api/mappers';
import { PublicPageShell, PublicState } from '../components/public/PublicPageShell';
import { SaleCartFab } from '../components/public/SaleCartFab';
import { SaleCartSheet, type SaleCartEntry } from '../components/public/SaleCartSheet';
import { SaleLanguageDetail } from '../components/library/SaleLanguageDetail';
import { UserAvatar } from '../components/ui/UserAvatar';
import type { PublicOwner, PublicSaleContact, PublicSaleItem } from '../types/domain';
import {
  buildPublicShareUrl,
  buildSaleCartMessage,
  buildSaleGreetingMessage,
  buildWhatsAppUrl,
  formatPrice,
  saleConditionLabel,
  saleGameTitle,
} from '../utils/sale';
import { SALE_CART_MAX_ITEMS, useSaleCart } from '../utils/saleCart';

function Cover({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? (
    <img
      src={src}
      alt={`Portada de ${name}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center">
      <Dices className="h-8 w-8 text-ink-subtle/60" aria-hidden="true" />
    </div>
  );
}

function normalize(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function PublicSalePage() {
  const { token = '' } = useParams<{ token: string }>();
  const [owner, setOwner] = useState<PublicOwner | null>(null);
  const [items, setItems] = useState<PublicSaleItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'not_found' | 'error'>('loading');
  const [contact, setContact] = useState<PublicSaleContact | null>(null);
  const [query, setQuery] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  /** Anuncio para lectores de pantalla al agregar/quitar (región siempre montada). */
  const [cartAnnouncement, setCartAnnouncement] = useState('');
  const cart = useSaleCart(token);
  const { prune } = cart;

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    void publicApi
      .sale(token)
      .then((data) => {
        if (cancelled) return;
        setOwner(data.owner);
        setItems(data.items);
        setContact(data.contact ?? null);
        setStatus('ready');
        // Lo que se guardó en otra visita y ya no está en venta sale del carrito.
        const removed = prune(new Set(data.items.map((item) => item.game.id)));
        if (removed > 0) {
          setCartNotice(
            removed === 1
              ? 'Un juego de tu carrito ya no está disponible y lo quitamos.'
              : `${removed} juegos de tu carrito ya no están disponibles y los quitamos.`,
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus(err instanceof ApiError && (err.status === 404 || err.status === 400) ? 'not_found' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [token, prune]);

  useEffect(() => {
    if (!owner) return;
    const previousTitle = document.title;
    document.title = `Juegos en venta de ${owner.displayName} · ¿A qué jugamos?`;
    return () => {
      document.title = previousTitle;
    };
  }, [owner]);

  const visible = useMemo(() => {
    const q = normalize(query.trim());
    const withTitles = items.map((item) => ({
      item,
      title: saleGameTitle(item.game.name, item.nameEs, item.language),
    })).sort((a, b) => a.title.localeCompare(b.title, 'es'));
    return q
      ? withTitles.filter(({ title, item }) =>
          normalize(`${title} ${item.game.name}`).includes(q),
        )
      : withTitles;
  }, [items, query]);

  const catalogUrl = useMemo(() => buildPublicShareUrl('sale', token), [token]);

  const cartEntries = useMemo<SaleCartEntry[]>(() => {
    const byId = new Map(items.map((item) => [item.game.id, item]));
    return cart.ids.flatMap((gameId) => {
      const item = byId.get(gameId);
      if (!item) return [];
      return [
        {
          gameId,
          title: saleGameTitle(item.game.name, item.nameEs, item.language),
          price: item.price,
          currency: item.currency,
          condition: item.condition,
          thumbnailUrl: item.game.thumbnailUrl ?? item.game.imageUrl,
        },
      ];
    });
  }, [cart.ids, items]);

  const cartMessage = useMemo(
    () =>
      owner ? buildSaleCartMessage({ ownerName: owner.displayName, lines: cartEntries, catalogUrl }) : '',
    [owner, cartEntries, catalogUrl],
  );
  const cartWhatsappUrl = contact ? buildWhatsAppUrl(contact.whatsapp, cartMessage) : null;
  const greetingUrl =
    contact && owner
      ? buildWhatsAppUrl(
          contact.whatsapp,
          buildSaleGreetingMessage({ ownerName: owner.displayName, catalogUrl }),
        )
      : null;

  const countLabel = (count: number) => `${count} ${count === 1 ? 'juego' : 'juegos'}`;

  const toggleCart = (gameId: string, title: string) => {
    if (cart.has(gameId)) {
      const count = cart.remove(gameId);
      setCartNotice(null);
      setCartAnnouncement(`Quitaste ${title} del carrito. Tenés ${countLabel(count)}.`);
      return;
    }
    const count = cart.add(gameId);
    if (count !== null) {
      setCartNotice(null);
      setCartAnnouncement(`Agregaste ${title} al carrito. Tenés ${countLabel(count)}.`);
    } else {
      const full = `Tu carrito llegó al máximo de ${SALE_CART_MAX_ITEMS} juegos. Quitá alguno para sumar ${title}.`;
      setCartNotice(full);
      // Vaciar primero para que el lector lo repita si se vuelve a intentar.
      setCartAnnouncement('');
      requestAnimationFrame(() => setCartAnnouncement(full));
    }
  };

  const closeCart = () => {
    setCartOpen(false);
    // Si el botón que abrió el carrito ya no existe (se vació), el foco no se pierde.
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      (
        document.querySelector<HTMLElement>('[data-sale-fab]') ??
        document.getElementById('sale-catalog-title')
      )?.focus();
    });
  };

  const showFab = status === 'ready' && (cartEntries.length > 0 || Boolean(greetingUrl));

  return (
    <PublicPageShell bottomInset={showFab}>
      {status === 'loading' ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm font-semibold text-ink-muted">
          <Loader2 className="h-5 w-5 animate-spin text-forest-600" aria-hidden="true" />
          Cargando catálogo…
        </div>
      ) : status === 'not_found' ? (
        <PublicState
          title="Este catálogo no está disponible"
          description="El link no existe o su dueño dejó de compartirlo. Pedile uno nuevo."
        />
      ) : status === 'error' || !owner ? (
        <PublicState
          title="No pudimos cargar el catálogo"
          description="Revisá tu conexión e intentá nuevamente en unos segundos."
        />
      ) : (
        <div className="space-y-5">
          <header className="flex items-center gap-3">
            <UserAvatar
              user={mapUserSummary({
                id: '',
                displayName: owner.displayName,
                avatarUrl: owner.avatarUrl,
                bggUsername: null,
              })}
              className="h-12 w-12 text-base"
            />
            <div className="min-w-0">
              <span className="text-xs font-bold text-forest-600">
                Catálogo de venta
              </span>
              <h1
                id="sale-catalog-title"
                tabIndex={-1}
                className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink focus:outline-none"
              >
                Juegos de {owner.displayName}
              </h1>
              <p className="text-sm text-ink-muted">
                {items.length === 0
                  ? 'Por ahora no hay juegos publicados.'
                  : `${items.length} ${items.length === 1 ? 'juego disponible' : 'juegos disponibles'}`}
              </p>
            </div>
          </header>

          {items.length > 6 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar un juego…"
                aria-label="Buscar un juego del catálogo"
                className="w-full min-h-11 rounded-xl border border-border bg-surface pl-10 pr-3 text-base sm:text-sm text-ink focus:border-forest-600 focus:outline-none"
              />
            </div>
          )}

          <p role="status" className="sr-only">
            {cartAnnouncement}
          </p>
          {cartNotice && (
            <p className="flex items-start gap-2 rounded-2xl border border-ochre-100 bg-ochre-50 px-4 py-3 text-xs font-semibold text-ochre-700">
              <Info className="mt-px h-4 w-4 shrink-0" aria-hidden="true" />
              {cartNotice}
            </p>
          )}

          {items.length > 0 && visible.length === 0 && (
            <p className="py-8 text-center text-sm text-ink-muted">No hay juegos que coincidan con “{query}”.</p>
          )}

          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map(({ item, title }) => {
              const { game } = item;
              const price = formatPrice(item.price, item.currency);
              const condition = saleConditionLabel(item.condition);
              const inCart = cart.has(game.id);
              const players =
                game.minPlayers && game.maxPlayers
                  ? game.minPlayers === game.maxPlayers
                    ? `${game.minPlayers}`
                    : `${game.minPlayers}–${game.maxPlayers}`
                  : null;
              return (
                <li key={game.id} className="tabletop-card flex flex-col overflow-hidden">
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-canvas-subtle">
                    <Cover src={game.imageUrl ?? game.thumbnailUrl} name={title} />
                    {condition && (
                      <span className="absolute left-2.5 top-2.5 rounded-full border border-forest-700/30 bg-forest-600/92 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                        {condition}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-2.5 p-4">
                    <div>
                      <h2 className="text-[15px] font-bold leading-snug text-ink">{title}</h2>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-xs text-ink-muted num-tabular">
                        {(game.yearPublished ?? 0) > 0 && <span>{game.yearPublished}</span>}
                        {players && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            {players} jug.
                          </span>
                        )}
                        {game.playingTimeMinutes && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {game.playingTimeMinutes} min
                          </span>
                        )}
                        {game.isExpansion && <span>Expansión</span>}
                        <SaleLanguageDetail language={item.language} />
                      </p>
                    </div>
                    {item.notes && (
                      <p className="text-sm text-ink-muted leading-relaxed whitespace-pre-line">{item.notes}</p>
                    )}
                    <div className="mt-auto flex items-end justify-between gap-2 border-t border-border/80 pt-3">
                      <p className="inline-flex items-center gap-1.5 text-lg font-extrabold text-ink num-tabular">
                        <Tag className="h-4 w-4 text-forest-600" aria-hidden="true" />
                        {price ?? <span className="text-sm font-semibold text-ink-muted">Consultar precio</span>}
                      </p>
                      <a
                        href={`https://boardgamegeek.com/boardgame/${game.bggId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-semibold text-ink-muted hover:bg-canvas-subtle hover:text-ink"
                      >
                        BGG
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCart(game.id, title)}
                      className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold transition ${
                        inCart
                          ? 'border-forest-200 bg-forest-50 text-forest-700 hover:bg-forest-100'
                          : 'border-forest-600 text-forest-700 hover:bg-forest-50'
                      }`}
                    >
                      {inCart ? (
                        <>
                          <Check className="h-4 w-4" aria-hidden="true" />
                          En el carrito
                          <span className="font-semibold text-ink-muted">· Quitar</span>
                          <span className="sr-only">: {title}</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          Agregar al carrito
                          <span className="sr-only">: {title}</span>
                        </>
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {items.length > 0 && (
            <p className="text-center text-xs text-ink-subtle">
              Agregá los juegos que te interesen al carrito y enviale el pedido a {owner.displayName}.
            </p>
          )}

          {showFab && (
            <SaleCartFab
              count={cartEntries.length}
              onOpenCart={() => setCartOpen(true)}
              greetingUrl={greetingUrl}
            />
          )}
          <SaleCartSheet
            open={cartOpen}
            onClose={closeCart}
            ownerName={owner.displayName}
            entries={cartEntries}
            message={cartMessage}
            whatsappUrl={cartWhatsappUrl}
            onRemove={cart.remove}
            onClear={cart.clear}
          />
        </div>
      )}
    </PublicPageShell>
  );
}
