import { AlertCircle, Check, Gift, Link2, Plus, Search, Unlink } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ApiError } from '@/core/api/client';
import { wishlistApi, type BggSearchResult, type WishlistItemInput } from '@/core/api/endpoints';
import { updateWishlistItem } from '@/lib/offline/wishlist';
import type { StoreLinkPreview, WishlistItem, WishlistPriority } from '@/core/types/domain';
import { CURRENCY_OPTIONS, WISHLIST_PRIORITY_OPTIONS, cleanStoreTitleForSearch, formatPrice, parsePriceInput } from '@/core/utils/sale';
import { cx, splitTextClasses } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';
import { Select } from '../ui/Select';
import { Sheet } from '../ui/Sheet';
import { BggGamePicker } from './BggGamePicker';

type Mode = 'bgg' | 'link';

interface WishlistItemSheetProps {
  open: boolean;
  item: WishlistItem | null;
  existingBggIds: Set<number>;
  onClose: () => void;
  onSaved: (item: WishlistItem, created: boolean) => void;
}

interface LinkedGame {
  bggId: number;
  name: string;
  yearPublished: number | null;
}

function FieldLabel({ children }: { children: ReactNode }) {
  return <Text className="text-xs font-bold text-ink">{children}</Text>;
}

const inputClass = 'min-h-11 rounded-xl border border-border bg-canvas/70 px-3.5 text-base';

function PrioritySelector({ value, onChange }: { value: WishlistPriority; onChange: (value: WishlistPriority) => void }) {
  return (
    <View className="gap-1.5">
      <FieldLabel>¿Cuánto lo querés?</FieldLabel>
      <View className="flex-row gap-1.5">
        {WISHLIST_PRIORITY_OPTIONS.map((opt) => {
          const active = value === opt.id;
          const parts = splitTextClasses(opt.className);
          return (
            <Press
              key={opt.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => onChange(opt.id)}
              className={cx('min-h-10 flex-1 items-center justify-center rounded-xl border px-2', active ? cx(parts.box, 'border-2') : 'border-border bg-surface')}
            >
              <Text className={cx('text-center text-xs font-bold', active ? parts.text : 'text-ink-muted')}>{opt.label}</Text>
            </Press>
          );
        })}
      </View>
    </View>
  );
}

/** Alta y edición de ítems de la wishlist (buscar en BGG o pegar el link de una tienda). */
export function WishlistItemSheet({ open, item, existingBggIds, onClose, onSaved }: WishlistItemSheetProps) {
  const isEdit = item !== null;
  const [mode, setMode] = useState<Mode>('bgg');
  const [priority, setPriority] = useState<WishlistPriority>(2);
  const [addingBggId, setAddingBggId] = useState<number | null>(null);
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
      setLinkedGame(item.game ? { bggId: item.game.bggId, name: item.game.name, yearPublished: item.game.yearPublished } : null);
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
  const fail = (err: unknown, fallback: string) => setError(err instanceof ApiError ? err.message : fallback);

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

  const readLink = async () => {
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

  const save = async () => {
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
      const saved = isEdit ? await updateWishlistItem(item, payload) : (await wishlistApi.create(payload)).item;
      onSaved(saved, !isEdit);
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
      tall
      eyebrow="Wishlist"
      title={isEdit ? 'Editar deseo' : 'Agregar a la wishlist'}
      footer={
        showForm && (isEdit || mode === 'link') ? (
          <Press
            disabled={busy || priceInvalid}
            onPress={() => void save()}
            className="min-h-11 w-full flex-row items-center justify-center gap-2 rounded-xl bg-fill-forest px-5"
          >
            {saving ? <Spinner className="h-4 w-4 text-white" /> : <Icon icon={Gift} className="h-4 w-4 text-white" />}
            <Text className="text-sm font-bold text-white">{isEdit ? 'Guardar cambios' : 'Guardar en mi wishlist'}</Text>
          </Press>
        ) : undefined
      }
    >
      {!isEdit ? (
        <View accessibilityLabel="Cómo agregar" className="flex-row gap-1 rounded-xl border border-border bg-canvas-subtle p-1">
          {(
            [
              { id: 'bgg', label: 'Buscar en BGG', icon: Search },
              { id: 'link', label: 'Pegar link', icon: Link2 },
            ] as const
          ).map(({ id, label, icon }) => (
            <Press
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === id }}
              onPress={() => {
                setMode(id);
                setError(null);
              }}
              className={cx('min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg', mode === id && 'bg-surface shadow-xs')}
            >
              <Icon icon={icon} className={cx('h-3.5 w-3.5', mode === id ? 'text-ink' : 'text-ink-muted')} />
              <Text className={cx('text-xs font-bold', mode === id ? 'text-ink' : 'text-ink-muted')}>{label}</Text>
            </Press>
          ))}
        </View>
      ) : null}

      <PrioritySelector value={priority} onChange={setPriority} />

      {error ? (
        <View accessibilityRole="alert" className="flex-row items-start gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2">
          <Icon icon={AlertCircle} className="mt-px h-4 w-4 text-terracotta-700" />
          <Text className="flex-1 text-xs font-semibold text-terracotta-700">{error}</Text>
        </View>
      ) : null}

      {mode === 'bgg' && !isEdit ? (
        <BggGamePicker
          autoFocus
          renderAction={(result) =>
            existingBggIds.has(result.bggId) ? (
              <View className="flex-row items-center gap-1 rounded-xl border border-forest-200 bg-forest-50 px-2.5 py-1.5">
                <Icon icon={Check} className="h-3.5 w-3.5 text-forest-700" />
                <Text className="text-xs font-bold text-forest-700">Ya está</Text>
              </View>
            ) : (
              <Press
                disabled={addingBggId !== null}
                onPress={() => void addFromBgg(result)}
                className="min-h-11 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-3"
              >
                {addingBggId === result.bggId ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={Plus} className="h-3.5 w-3.5 text-white" />}
                <Text className="text-xs font-bold text-white">Sumar</Text>
              </Press>
            )
          }
        />
      ) : (
        <>
          {!isEdit ? (
            <View className="gap-1.5">
              <FieldLabel>Link de la tienda</FieldLabel>
              <View className="flex-row items-center gap-2">
                <Input
                  value={url}
                  onChangeText={setUrl}
                  keyboardType="url"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onSubmitEditing={() => void readLink()}
                  placeholder="https://www.tienda.com.ar/juego"
                  className={cx(inputClass, 'flex-1')}
                />
                <Press
                  disabled={previewing || !url.trim()}
                  onPress={() => void readLink()}
                  className="min-h-11 shrink-0 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-4"
                >
                  {previewing ? <Spinner className="h-4 w-4 text-white" /> : <Text className="text-xs font-bold text-white">Leer</Text>}
                </Press>
              </View>
              <Text className="text-[11px] text-ink-subtle">Leemos el nombre, la foto y el precio publicados. Siempre podés corregirlos.</Text>
              {!showForm ? (
                <Press onPress={() => setShowForm(true)} className="min-h-11 justify-center">
                  <Text className="text-xs font-semibold text-forest-700">Prefiero cargarlo a mano</Text>
                </Press>
              ) : null}
            </View>
          ) : null}

          {showForm ? (
            <View className="gap-3.5">
              <View className="flex-row items-start gap-3">
                {imageUrl ? (
                  <Image source={{ uri: imageUrl }} className="h-16 w-16 shrink-0 rounded-xl border border-border bg-canvas-subtle" contentFit="cover" />
                ) : null}
                <View className="flex-1 gap-1">
                  <FieldLabel>Nombre</FieldLabel>
                  <Input value={title} onChangeText={setTitle} maxLength={200} placeholder="Ej. Cascadia" className={inputClass} />
                </View>
              </View>

              {isEdit ? (
                <View className="gap-1">
                  <FieldLabel>Link de la tienda</FieldLabel>
                  <Input value={url} onChangeText={setUrl} keyboardType="url" autoCapitalize="none" placeholder="https://…" className={inputClass} />
                </View>
              ) : null}

              <View className="flex-row gap-2">
                <View className="flex-1 gap-1">
                  <FieldLabel>Precio en la tienda</FieldLabel>
                  <Input keyboardType="decimal-pad" value={priceInput} onChangeText={setPriceInput} placeholder="Opcional" className={inputClass} />
                </View>
                <View className="gap-1">
                  <FieldLabel>Moneda</FieldLabel>
                  <Select
                    title="Moneda"
                    value={currency}
                    options={CURRENCY_OPTIONS.map((code) => ({ value: code, label: code }))}
                    onChange={setCurrency}
                    className="min-h-11 min-w-24 rounded-xl border border-border bg-canvas/70 px-3"
                    textClassName="text-base font-bold text-ink"
                  />
                </View>
              </View>
              {priceInvalid ? (
                <Text className="-mt-2 text-xs font-semibold text-terracotta-700">Escribí solo números, por ejemplo 45000 o 45.000.</Text>
              ) : parsedPrice !== null ? (
                <Text className="-mt-2 text-xs text-ink-subtle">{formatPrice(parsedPrice, currency)}</Text>
              ) : null}

              <View className="gap-1">
                <FieldLabel>Tienda</FieldLabel>
                <Input value={storeName} onChangeText={setStoreName} maxLength={120} placeholder="Opcional" className={inputClass} />
              </View>

              <View className="gap-2 rounded-xl border border-border bg-canvas/50 p-3">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="min-w-0 flex-1">
                    <Text className="text-xs font-bold text-ink">Ficha de BoardGameGeek</Text>
                    <Text className="text-xs text-ink-muted" numberOfLines={2}>
                      {linkedGame
                        ? `${linkedGame.name}${linkedGame.yearPublished ? ` (${linkedGame.yearPublished})` : ''}`
                        : 'Sin vincular: vinculalo para ver sus datos y pasarlo a tu ludoteca cuando lo consigas.'}
                    </Text>
                  </View>
                  <View className="shrink-0 flex-row items-center gap-1">
                    {linkedGame ? (
                      <Press onPress={() => setLinkedGame(null)} accessibilityLabel="Desvincular de BGG" className="h-11 w-11 items-center justify-center rounded-lg">
                        <Icon icon={Unlink} className="h-4 w-4 text-ink-muted" />
                      </Press>
                    ) : null}
                    <Press onPress={() => setPickingGame((v) => !v)} className="min-h-11 items-center justify-center rounded-lg border border-border bg-surface px-3">
                      <Text className="text-xs font-bold text-ink">{pickingGame ? 'Cerrar' : linkedGame ? 'Cambiar' : 'Vincular'}</Text>
                    </Press>
                  </View>
                </View>
                {pickingGame ? (
                  <BggGamePicker
                    initialQuery={searchSeed}
                    autoSearch={searchSeed.length >= 2}
                    selectedBggId={linkedGame?.bggId ?? null}
                    renderAction={(result) => (
                      <Press
                        onPress={() => {
                          setLinkedGame({ bggId: result.bggId, name: result.name, yearPublished: result.yearPublished });
                          if (!title.trim()) setTitle(result.name);
                          setPickingGame(false);
                        }}
                        className="min-h-11 items-center justify-center rounded-xl bg-fill-forest px-3"
                      >
                        <Text className="text-xs font-bold text-white">{linkedGame?.bggId === result.bggId ? 'Elegido' : 'Es este'}</Text>
                      </Press>
                    )}
                  />
                ) : null}
              </View>

              <View className="gap-1">
                <FieldLabel>Notas privadas</FieldLabel>
                <Input
                  multiline
                  numberOfLines={2}
                  value={notes}
                  onChangeText={setNotes}
                  maxLength={2000}
                  placeholder="Ej. Esperar a que baje de precio"
                  className="min-h-16 rounded-xl border border-border bg-canvas/70 px-3.5 py-2.5 text-base"
                />
                <Text className="text-[11px] text-ink-subtle">No se muestran en el link público.</Text>
              </View>
            </View>
          ) : null}
        </>
      )}
    </Sheet>
  );
}
