import { AlertCircle, Check, Gift, Link2, Loader2, Plus, Search, Unlink } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { wishlistApi, type BggSearchResult, type WishlistItemInput } from '../../api/endpoints';
import type { StoreLinkPreview, WishlistItem, WishlistPriority } from '../../types/domain';
import {
  CURRENCY_OPTIONS,
  WISHLIST_PRIORITY_OPTIONS,
  cleanStoreTitleForSearch,
  formatPrice,
  parsePriceInput,
} from '../../utils/sale';
import { Sheet } from '../ui/Sheet';
import { BggGamePicker } from './BggGamePicker';

type Mode = 'bgg' | 'link';

interface WishlistItemSheetProps {
  open: boolean;
  /** Ítem a editar; null para agregar uno nuevo. */
  item: WishlistItem | null;
  /** bggIds que ya están en la wishlist (para no duplicarlos). */
  existingBggIds: Set<number>;
  onClose: () => void;
  onSaved: (item: WishlistItem, created: boolean) => void;
}

interface LinkedGame {
  bggId: number;
  name: string;
  yearPublished: number | null;
}

function PrioritySelector({
  value,
  onChange,
}: {
  value: WishlistPriority;
  onChange: (value: WishlistPriority) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs font-bold text-ink">¿Cuánto lo querés?</legend>
      <div className="grid grid-cols-3 gap-1.5">
        {WISHLIST_PRIORITY_OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.id)}
              className={`min-h-10 rounded-xl border px-2 text-xs font-bold transition ${
                active ? opt.className + ' ring-2 ring-forest-600/40' : 'border-border bg-surface text-ink-muted'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const inputClass =
  'w-full min-h-11 rounded-xl border border-border bg-canvas/70 px-3.5 text-base sm:text-sm text-ink focus:border-forest-600 focus:bg-surface focus:outline-none';

/**
 * Alta y edición de ítems de la wishlist:
 * - "Buscar en BGG": se agrega con un toque.
 * - "Pegar link": se leen título, imagen y precio de la tienda y se puede
 *   vincular con la ficha de BGG.
 */
export function WishlistItemSheet({
  open,
  item,
  existingBggIds,
  onClose,
  onSaved,
}: WishlistItemSheetProps) {
  const isEdit = item !== null;
  const [mode, setMode] = useState<Mode>('bgg');
  const [priority, setPriority] = useState<WishlistPriority>(2);
  const [addingBggId, setAddingBggId] = useState<number | null>(null);

  // Formulario (link de tienda / edición)
  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState<StoreLinkPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [storeName, setStoreName] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [priceInput, setPriceInput] = useState('');
  const [currency, setCurrency] = useState('ARS');
  const [notes, setNotes] = useState('');
  const [linkedGame, setLinkedGame] = useState<LinkedGame | null>(null);
  const [pickingGame, setPickingGame] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPreview(null);
    setPickingGame(false);
    setAddingBggId(null);
    if (item) {
      setMode('link');
      setShowForm(true);
      setPriority(item.priority);
      setUrl(item.storeUrl ?? '');
      setTitle(item.title);
      setStoreName(item.storeName ?? '');
      setImageUrl(item.imageUrl);
      setPriceInput(item.price !== null ? item.price.toLocaleString('es-AR') : '');
      setCurrency(item.currency);
      setNotes(item.notes ?? '');
      setLinkedGame(
        item.game
          ? { bggId: item.game.bggId, name: item.game.name, yearPublished: item.game.yearPublished }
          : null,
      );
    } else {
      setMode('bgg');
      setShowForm(false);
      setPriority(2);
      setUrl('');
      setTitle('');
      setStoreName('');
      setImageUrl(null);
      setPriceInput('');
      setCurrency('ARS');
      setNotes('');
      setLinkedGame(null);
    }
  }, [open, item]);

  const parsedPrice = parsePriceInput(priceInput);
  const priceInvalid = priceInput.trim() !== '' && parsedPrice === null;
  const busy = saving || previewing || addingBggId !== null;

  const fail = (err: unknown, fallback: string) =>
    setError(err instanceof ApiError ? err.message : fallback);

  const addFromBgg = async (result: BggSearchResult) => {
    setAddingBggId(result.bggId);
    setError(null);
    try {
      const { item: created } = await wishlistApi.create({ bggId: result.bggId, priority });
      onSaved(created, true);
      onClose();
    } catch (err) {
      fail(err, 'No se pudo agregar a la wishlist.');
    } finally {
      setAddingBggId(null);
    }
  };

  const readLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setPreviewing(true);
    setError(null);
    try {
      const { preview: data } = await wishlistApi.previewLink(url.trim());
      setPreview(data);
      setUrl(data.url);
      setTitle(data.title ?? '');
      setStoreName(data.storeName ?? '');
      setImageUrl(data.imageUrl);
      setPriceInput(data.price !== null ? data.price.toLocaleString('es-AR') : '');
      setCurrency(data.currency && CURRENCY_OPTIONS.includes(data.currency as never) ? data.currency : 'ARS');
      setShowForm(true);
      setPickingGame(Boolean(data.title));
    } catch (err) {
      fail(err, 'No pudimos leer el link. Podés cargar los datos a mano.');
      setShowForm(true);
    } finally {
      setPreviewing(false);
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (priceInvalid) return;
    const finalTitle = title.trim() || linkedGame?.name || '';
    if (!finalTitle) {
      setError('Poné un nombre para el juego o vinculalo con BGG.');
      return;
    }
    const payload: WishlistItemInput = {
      title: finalTitle,
      priority,
      storeUrl: url.trim() || null,
      storeName: storeName.trim() || null,
      imageUrl,
      price: parsedPrice,
      currency,
      notes: notes.trim() || null,
    };
    if (isEdit) {
      if (linkedGame?.bggId !== item.game?.bggId) payload.bggId = linkedGame?.bggId ?? null;
    } else if (linkedGame) {
      payload.bggId = linkedGame.bggId;
    }

    setSaving(true);
    setError(null);
    try {
      const result = isEdit
        ? await wishlistApi.update(item.id, payload)
        : await wishlistApi.create(payload);
      onSaved(result.item, !isEdit);
      onClose();
    } catch (err) {
      fail(err, 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  };

  const searchSeed = cleanStoreTitleForSearch(preview?.title ?? title);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      locked={saving}
      eyebrow="Wishlist"
      title={isEdit ? 'Editar deseo' : 'Agregar a la wishlist'}
      footer={
        showForm && (isEdit || mode === 'link') ? (
          <button
            type="submit"
            form="wishlist-item-form"
            disabled={busy || priceInvalid}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-forest-600 px-5 text-sm font-bold text-white hover:bg-forest-700 disabled:opacity-60 transition"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Gift className="h-4 w-4" aria-hidden="true" />
            )}
            {isEdit ? 'Guardar cambios' : 'Guardar en mi wishlist'}
          </button>
        ) : undefined
      }
    >
      {!isEdit && (
        <div role="group" aria-label="Cómo agregar" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-canvas-subtle p-1">
          {(
            [
              { id: 'bgg', label: 'Buscar en BGG', icon: Search },
              { id: 'link', label: 'Pegar link', icon: Link2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => {
                setMode(id);
                setError(null);
              }}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                mode === id ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}

      <PrioritySelector value={priority} onChange={setPriority} />

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2 text-xs font-semibold text-terracotta-700">
          <AlertCircle className="mt-px h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {mode === 'bgg' && !isEdit ? (
        <BggGamePicker
          autoFocus
          renderAction={(result) =>
            existingBggIds.has(result.bggId) ? (
              <span className="inline-flex items-center gap-1 rounded-xl border border-forest-200 bg-forest-50 px-2.5 py-1.5 text-xs font-bold text-forest-700">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Ya está
              </span>
            ) : (
              <button
                type="button"
                disabled={addingBggId !== null}
                onClick={() => void addFromBgg(result)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-forest-600 px-3 text-xs font-bold text-white hover:bg-forest-700 disabled:opacity-70"
              >
                {addingBggId === result.bggId ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Sumar
              </button>
            )
          }
        />
      ) : (
        <>
          {!isEdit && (
            <form onSubmit={(e) => void readLink(e)} className="space-y-1.5">
              <label htmlFor="wishlist-store-url" className="block text-xs font-bold text-ink">
                Link de la tienda
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="wishlist-store-url"
                  type="url"
                  inputMode="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://www.tienda.com.ar/juego"
                  className={inputClass}
                />
                <button
                  type="submit"
                  disabled={previewing || !url.trim()}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-forest-600 px-4 text-xs font-bold text-white hover:bg-forest-700 disabled:opacity-60"
                >
                  {previewing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : 'Leer'}
                </button>
              </div>
              <p className="text-[11px] text-ink-subtle">
                Leemos el nombre, la foto y el precio publicados. Siempre podés corregirlos.
              </p>
              {!showForm && (
                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="min-h-11 text-xs font-semibold text-forest-700 underline-offset-2 hover:underline"
                >
                  Prefiero cargarlo a mano
                </button>
              )}
            </form>
          )}

          {showForm && (
            <form id="wishlist-item-form" onSubmit={(e) => void save(e)} className="space-y-3.5">
              <div className="flex items-start gap-3">
                {imageUrl && (
                  <img
                    src={imageUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 shrink-0 rounded-xl border border-border bg-canvas-subtle object-cover"
                  />
                )}
                <label className="block flex-1 space-y-1">
                  <span className="block text-xs font-bold text-ink">Nombre</span>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={200}
                    placeholder="Ej. Cascadia"
                    className={inputClass}
                  />
                </label>
              </div>

              {isEdit && (
                <label className="block space-y-1">
                  <span className="block text-xs font-bold text-ink">Link de la tienda</span>
                  <input
                    type="url"
                    inputMode="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://…"
                    className={inputClass}
                  />
                </label>
              )}

              <div className="grid grid-cols-[1fr_auto] gap-2">
                <label className="space-y-1">
                  <span className="block text-xs font-bold text-ink">Precio en la tienda</span>
                  <input
                    inputMode="decimal"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    placeholder="Opcional"
                    aria-invalid={priceInvalid}
                    aria-describedby="wishlist-price-hint"
                    className={`${inputClass} num-tabular`}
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
              {priceInvalid ? (
                <p id="wishlist-price-hint" className="-mt-2 text-xs font-semibold text-terracotta-700">
                  Escribí solo números, por ejemplo 45000 o 45.000.
                </p>
              ) : parsedPrice !== null ? (
                <p id="wishlist-price-hint" className="-mt-2 text-xs text-ink-subtle">
                  {formatPrice(parsedPrice, currency)}
                </p>
              ) : null}

              <label className="block space-y-1">
                <span className="block text-xs font-bold text-ink">Tienda</span>
                <input
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  maxLength={120}
                  placeholder="Opcional"
                  className={inputClass}
                />
              </label>

              <div className="space-y-2 rounded-xl border border-border bg-canvas/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-ink">Ficha de BoardGameGeek</span>
                    <span className="block truncate text-xs text-ink-muted">
                      {linkedGame
                        ? `${linkedGame.name}${linkedGame.yearPublished ? ` (${linkedGame.yearPublished})` : ''}`
                        : 'Sin vincular: vinculalo para ver sus datos y pasarlo a tu ludoteca cuando lo consigas.'}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {linkedGame && (
                      <button
                        type="button"
                        onClick={() => setLinkedGame(null)}
                        aria-label="Desvincular de BGG"
                        className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink-muted hover:bg-canvas-subtle"
                      >
                        <Unlink className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPickingGame((v) => !v)}
                      className="min-h-11 rounded-lg border border-border bg-surface px-3 text-xs font-bold text-ink"
                    >
                      {pickingGame ? 'Cerrar' : linkedGame ? 'Cambiar' : 'Vincular'}
                    </button>
                  </div>
                </div>
                {pickingGame && (
                  <BggGamePicker
                    initialQuery={searchSeed}
                    autoSearch={searchSeed.length >= 2}
                    selectedBggId={linkedGame?.bggId ?? null}
                    renderAction={(result) => (
                      <button
                        type="button"
                        onClick={() => {
                          setLinkedGame({
                            bggId: result.bggId,
                            name: result.name,
                            yearPublished: result.yearPublished,
                          });
                          if (!title.trim()) setTitle(result.name);
                          setPickingGame(false);
                        }}
                        className="min-h-11 rounded-xl bg-forest-600 px-3 text-xs font-bold text-white hover:bg-forest-700"
                      >
                        {linkedGame?.bggId === result.bggId ? 'Elegido' : 'Es este'}
                      </button>
                    )}
                  />
                )}
              </div>

              <label className="block space-y-1">
                <span className="block text-xs font-bold text-ink">Notas privadas</span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={2000}
                  rows={2}
                  placeholder="Ej. Esperar a que baje de precio"
                  className="w-full rounded-xl border border-border bg-canvas/70 px-3.5 py-2.5 text-base sm:text-sm text-ink focus:border-forest-600 focus:bg-surface focus:outline-none"
                />
                <span className="block text-[11px] text-ink-subtle">No se muestran en el link público.</span>
              </label>
            </form>
          )}
        </>
      )}
    </Sheet>
  );
}
