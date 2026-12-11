import { Loader2, Tag } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import type { LibraryItemPatch } from '../../context/AppStateContext';
import type { LibraryGameItem, SaleCondition } from '../../types/domain';
import {
  GAME_LANGUAGES,
  GAME_LANGUAGE_META,
  isGameLanguage,
  type GameLanguage,
} from '../../utils/gameLanguage';
import {
  CURRENCY_OPTIONS,
  SALE_CONDITION_OPTIONS,
  formatPrice,
  parsePriceInput,
  saleGameTitle,
} from '../../utils/sale';
import { Sheet } from '../ui/Sheet';

interface SaleEditorSheetProps {
  game: LibraryGameItem | null;
  onClose: () => void;
  onSave: (gameId: string, patch: LibraryItemPatch) => Promise<void>;
}

function formatInputPrice(price: number | null | undefined): string {
  if (price === null || price === undefined) return '';
  return price.toLocaleString('es-AR', { maximumFractionDigits: 2 });
}

/** Poner en venta / editar la publicación de un juego de la ludoteca. */
export function SaleEditorSheet({ game, onClose, onSave }: SaleEditorSheetProps) {
  const [priceInput, setPriceInput] = useState('');
  const [currency, setCurrency] = useState('ARS');
  const [condition, setCondition] = useState<SaleCondition | null>('good');
  const [notes, setNotes] = useState('');
  const [language, setLanguage] = useState<GameLanguage | null>(null);
  const [nameEs, setNameEs] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!game) return;
    setPriceInput(formatInputPrice(game.salePrice));
    setCurrency(game.saleCurrency ?? 'ARS');
    setCondition(game.saleCondition ?? 'good');
    setNotes(game.saleNotes ?? '');
    setLanguage(isGameLanguage(game.language) ? game.language : null);
    setNameEs(game.nameEs ?? '');
    setError(null);
    // Solo al abrir otro juego: no pisar lo que se está escribiendo si la
    // ludoteca se actualiza (update optimista / rollback) con la hoja abierta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.id]);

  if (!game) return null;

  const isListed = Boolean(game.forSale);
  const parsedPrice = parsePriceInput(priceInput);
  const priceInvalid = priceInput.trim() !== '' && parsedPrice === null;
  const previewTitle = saleGameTitle(game.name, nameEs, language);

  const save = async (forSale: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(game.id, {
        forSale,
        ...(forSale
          ? {
              salePrice: parsedPrice,
              saleCurrency: currency,
              saleCondition: condition,
              saleNotes: notes.trim() || null,
              language,
              nameEs: nameEs.trim() || null,
            }
          : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la publicación.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (priceInvalid) return;
    void save(true);
  };

  return (
    <Sheet
      open
      onClose={onClose}
      locked={saving}
      eyebrow={isListed ? 'Editar publicación' : 'Catálogo de venta'}
      title={game.name}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
          {isListed ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void save(false)}
              className="min-h-11 rounded-xl border border-terracotta-200 bg-surface px-4 text-sm font-bold text-terracotta-700 hover:bg-terracotta-50 disabled:opacity-60"
            >
              Quitar de la venta
            </button>
          ) : (
            <span className="hidden sm:block" />
          )}
          <button
            type="submit"
            form="sale-editor-form"
            disabled={saving || priceInvalid}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-forest-600 px-5 text-sm font-bold text-white hover:bg-forest-700 disabled:opacity-60 transition"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Tag className="h-4 w-4" aria-hidden="true" />
            )}
            {isListed ? 'Guardar cambios' : 'Publicar en mi catálogo'}
          </button>
        </div>
      }
    >
      <form id="sale-editor-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-3">
          {(game.thumbnailUrl || game.imageUrl) && (
            <img
              src={game.thumbnailUrl || game.imageUrl}
              alt=""
              className="h-14 w-14 shrink-0 rounded-xl border border-border bg-canvas-subtle object-cover"
            />
          )}
          <p className="text-xs text-ink-muted">
            Aparece en tu link público de venta con sus datos básicos, el estado de la copia y el
            precio.
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="block text-xs font-bold text-ink">Nombre en español</span>
            <input
              value={nameEs}
              onChange={(e) => setNameEs(e.target.value)}
              maxLength={200}
              autoComplete="off"
              placeholder={game.name}
              className="w-full min-h-11 rounded-xl border border-border bg-canvas/70 px-3.5 text-base sm:text-sm font-semibold text-ink focus:border-forest-600 focus:bg-surface focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-xs font-bold text-ink">Idioma de tu copia</span>
            <select
              value={language ?? ''}
              onChange={(e) =>
                setLanguage(isGameLanguage(e.target.value) ? e.target.value : null)
              }
              className="w-full min-h-11 rounded-xl border border-border bg-canvas/70 px-3 text-base sm:text-sm font-semibold text-ink focus:border-forest-600 focus:outline-none"
            >
              <option value="">Sin especificar</option>
              {GAME_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {GAME_LANGUAGE_META[code].label} {GAME_LANGUAGE_META[code].flag}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="-mt-2 text-xs text-ink-subtle">
          Se verá como <strong className="font-bold text-ink">{previewTitle}</strong>. El idioma
          también se actualiza en tu ludoteca.
        </p>

        <div className="grid grid-cols-[1fr_auto] gap-2">
          <label className="space-y-1">
            <span className="block text-xs font-bold text-ink">Precio</span>
            <input
              inputMode="decimal"
              autoComplete="off"
              value={priceInput}
              onChange={(e) => setPriceInput(e.target.value)}
              placeholder="Ej. 45.000"
              aria-invalid={priceInvalid}
              aria-describedby="sale-price-hint"
              className="w-full min-h-11 rounded-xl border border-border bg-canvas/70 px-3.5 text-base sm:text-sm font-semibold text-ink num-tabular focus:border-forest-600 focus:bg-surface focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-xs font-bold text-ink">Moneda</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="min-h-11 rounded-xl border border-border bg-canvas/70 px-3 text-base sm:text-sm font-bold text-ink focus:border-forest-600 focus:outline-none"
            >
              {CURRENCY_OPTIONS.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p id="sale-price-hint" className={`-mt-2 text-xs ${priceInvalid ? 'font-semibold text-terracotta-700' : 'text-ink-subtle'}`}>
          {priceInvalid
            ? 'Escribí solo números, por ejemplo 45000 o 45.000.'
            : parsedPrice !== null
              ? `Se mostrará como ${formatPrice(parsedPrice, currency)}`
              : 'Podés dejarlo vacío y se mostrará “Consultar precio”.'}
        </p>

        <fieldset className="space-y-1.5">
          <legend className="text-xs font-bold text-ink">Estado de la copia</legend>
          <div className="grid grid-cols-2 gap-2">
            {SALE_CONDITION_OPTIONS.map((opt) => {
              const active = condition === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCondition(opt.id)}
                  className={`min-h-14 rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? 'border-forest-600 bg-forest-50 text-forest-900'
                      : 'border-border bg-surface text-ink hover:border-border-strong'
                  }`}
                >
                  <span className="block text-xs font-bold">{opt.label}</span>
                  <span className="block text-[11px] text-ink-muted leading-snug">{opt.hint}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="block space-y-1">
          <span className="block text-xs font-bold text-ink">Detalles para el comprador</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="Ej. Incluye sleeves e inserto. Entrega en CABA o envío a cargo del comprador."
            className="w-full rounded-xl border border-border bg-canvas/70 px-3.5 py-2.5 text-base sm:text-sm text-ink focus:border-forest-600 focus:bg-surface focus:outline-none"
          />
          <span className="block text-[11px] text-ink-subtle">Visible en el link público.</span>
        </label>

        {error && (
          <p role="alert" className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2 text-xs font-semibold text-terracotta-700">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
}
