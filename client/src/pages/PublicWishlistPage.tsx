import { Clock, Dices, ExternalLink, Gift, Loader2, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { publicApi } from '../api/endpoints';
import { mapUserSummary } from '../api/mappers';
import { PublicPageShell, PublicState } from '../components/public/PublicPageShell';
import { UserAvatar } from '../components/ui/UserAvatar';
import type { PublicOwner, PublicWishlistItem } from '../types/domain';
import { formatPrice, wishlistPriorityMeta } from '../utils/sale';

function Cover({ src, title }: { src: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-canvas-subtle">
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
        <Dices className="h-7 w-7 text-ink-subtle/60" aria-hidden="true" />
      )}
    </div>
  );
}

export function PublicWishlistPage() {
  const { token = '' } = useParams<{ token: string }>();
  const [owner, setOwner] = useState<PublicOwner | null>(null);
  const [items, setItems] = useState<PublicWishlistItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'not_found' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    void publicApi
      .wishlist(token)
      .then((data) => {
        if (cancelled) return;
        setOwner(data.owner);
        setItems(data.items);
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus(err instanceof ApiError && (err.status === 404 || err.status === 400) ? 'not_found' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!owner) return;
    const previousTitle = document.title;
    document.title = `Wishlist de ${owner.displayName} · ¿A qué jugamos?`;
    return () => {
      document.title = previousTitle;
    };
  }, [owner]);

  return (
    <PublicPageShell>
      {status === 'loading' ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm font-semibold text-ink-muted">
          <Loader2 className="h-5 w-5 animate-spin text-forest-600" aria-hidden="true" />
          Cargando wishlist…
        </div>
      ) : status === 'not_found' ? (
        <PublicState
          title="Esta wishlist no está disponible"
          description="El link no existe o su dueño dejó de compartirlo. Pedile uno nuevo."
        />
      ) : status === 'error' || !owner ? (
        <PublicState
          title="No pudimos cargar la wishlist"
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
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-ochre-700">
                <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                Wishlist
              </span>
              <h1 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                Lo que quiere {owner.displayName}
              </h1>
              <p className="text-sm text-ink-muted">
                {items.length === 0
                  ? 'La lista está vacía por ahora.'
                  : `${items.length} ${items.length === 1 ? 'juego' : 'juegos'}, ordenados por prioridad`}
              </p>
            </div>
          </header>

          <ul className="grid gap-3 md:grid-cols-2">
            {items.map((item) => {
              const priority = wishlistPriorityMeta(item.priority);
              const price = formatPrice(item.price, item.currency);
              const game = item.game;
              return (
                <li key={item.id} className="tabletop-card flex gap-3 p-3 sm:p-4">
                  <Cover src={item.imageUrl} title={item.title} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className={`self-start rounded-full border px-2 py-0.5 text-[11px] font-bold ${priority.className}`}>
                      {priority.label}
                    </span>
                    <h2 className="text-[15px] font-bold leading-snug text-ink line-clamp-2">{item.title}</h2>
                    {game && (
                      <p className="flex flex-wrap items-center gap-x-2.5 text-xs text-ink-muted num-tabular">
                        {(game.yearPublished ?? 0) > 0 && <span>{game.yearPublished}</span>}
                        {game.minPlayers && game.maxPlayers && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            {game.minPlayers === game.maxPlayers
                              ? game.minPlayers
                              : `${game.minPlayers}–${game.maxPlayers}`}
                          </span>
                        )}
                        {game.playingTimeMinutes && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {game.playingTimeMinutes} min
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
                    <div className="mt-auto flex flex-wrap gap-2 pt-1">
                      {item.storeUrl && (
                        <a
                          href={item.storeUrl}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-forest-600 px-3 text-xs font-bold text-white hover:bg-forest-700"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          Ver en tienda
                        </a>
                      )}
                      {game && (
                        <a
                          href={`https://boardgamegeek.com/boardgame/${game.bggId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-semibold text-ink-muted hover:bg-canvas-subtle hover:text-ink"
                        >
                          BGG
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </PublicPageShell>
  );
}
