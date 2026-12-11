import { AlertCircle, Check, Dices, Loader2, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../../api/client';
import type { BggSearchResult } from '../../api/endpoints';
import { useAppState } from '../../context/AppStateContext';

interface BggGamePickerProps {
  /** Texto inicial (ej. título leído del link de la tienda). Si cambia, se busca solo. */
  initialQuery?: string;
  autoSearch?: boolean;
  selectedBggId?: number | null;
  /** Acción por resultado (botón a la derecha). */
  renderAction: (result: BggSearchResult) => ReactNode;
  placeholder?: string;
  autoFocus?: boolean;
}

function Thumb({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-canvas-subtle">
      {src && !failed ? (
        <img
          src={src}
          alt={`Portada de ${name}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <Dices className="h-5 w-5 text-ink-subtle/70" aria-hidden="true" />
      )}
    </div>
  );
}

/** Buscador de BoardGameGeek con una acción configurable por resultado. */
export function BggGamePicker({
  initialQuery = '',
  autoSearch = false,
  selectedBggId,
  renderAction,
  placeholder = 'Ej. Cascadia, Wingspan, Azul…',
  autoFocus,
}: BggGamePickerProps) {
  const { searchBgg } = useAppState();
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<BggSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const runSearch = async (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 2) return;
    const requestId = ++requestRef.current;
    setSearching(true);
    setError(null);
    try {
      const found = await searchBgg(trimmed);
      if (requestRef.current === requestId) {
        setResults(found.slice(0, 12));
        setSearched(true);
      }
    } catch (err) {
      if (requestRef.current === requestId) {
        setError(err instanceof ApiError ? err.message : 'No se pudo buscar en BGG.');
      }
    } finally {
      if (requestRef.current === requestId) setSearching(false);
    }
  };

  useEffect(() => {
    setQuery(initialQuery);
    if (autoSearch && initialQuery.trim().length >= 2) {
      void runSearch(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, autoSearch]);


  return (
    <div className="space-y-3">
      {/* Sin <form>: este buscador se usa dentro del formulario de la wishlist. */}
      <div className="flex items-center gap-2" role="search">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.stopPropagation();
                void runSearch(query);
              }
            }}
            placeholder={placeholder}
            aria-label="Buscar juego en BoardGameGeek"
            autoFocus={autoFocus}
            className="w-full min-h-11 rounded-xl border border-border bg-canvas/70 pl-10 pr-3 text-base sm:text-sm text-ink focus:border-forest-600 focus:bg-surface focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => void runSearch(query)}
          disabled={searching || query.trim().length < 2}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-forest-600 px-4 text-xs font-bold text-white hover:bg-forest-700 disabled:opacity-60"
        >
          {searching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : 'Buscar'}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2 text-xs font-semibold text-terracotta-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {results.length > 0 ? (
        <ul className="space-y-2" aria-live="polite">
          {results.map((item) => {
            const selected = selectedBggId === item.bggId;
            return (
              <li
                key={item.bggId}
                className={`flex items-center gap-3 rounded-xl border p-2.5 ${
                  selected ? 'border-forest-600 bg-forest-50' : 'border-border bg-canvas/50'
                }`}
              >
                <Thumb src={item.thumbnailUrl} name={item.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink">
                    {selected && (
                      <Check className="mr-1 inline h-3.5 w-3.5 text-forest-600" aria-hidden="true" />
                    )}
                    {item.name}
                  </p>
                  <p className="text-xs text-ink-subtle num-tabular">
                    {item.yearPublished ?? 'Sin año'} · BGG #{item.bggId}
                    {item.isExpansion ? ' · Expansión' : ''}
                  </p>
                </div>
                <div className="shrink-0">{renderAction(item)}</div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-4 text-center text-sm text-ink-muted">
          {searching
            ? 'Buscando en BoardGameGeek…'
            : searched
              ? 'No encontramos resultados. Probá con otro nombre (en inglés suele funcionar mejor).'
              : 'Escribí al menos 2 letras y tocá Buscar.'}
        </p>
      )}
    </div>
  );
}
