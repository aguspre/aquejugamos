import { Tag } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ApiError } from '@/core/api/client';
import type { LibraryItemPatch } from '@/core/context/AppStateContext';
import type { LibraryGameItem, SaleCondition } from '@/core/types/domain';
import { GAME_LANGUAGES, GAME_LANGUAGE_META, isGameLanguage, type GameLanguage } from '@/core/utils/gameLanguage';
import { CURRENCY_OPTIONS, SALE_CONDITION_OPTIONS, formatPrice, parsePriceInput, saleGameTitle } from '@/core/utils/sale';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';
import { Select } from '../ui/Select';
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

const LANGUAGE_OPTIONS = [
  { value: '', label: 'Sin especificar' },
  ...GAME_LANGUAGES.map((code) => ({ value: code as string, label: `${GAME_LANGUAGE_META[code].label} ${GAME_LANGUAGE_META[code].flag}` })),
];

function FieldLabel({ children }: { children: ReactNode }) {
  return <Text className="text-xs font-bold text-ink">{children}</Text>;
}

const inputClass = 'min-h-11 rounded-xl border border-border bg-canvas/70 px-3.5 text-base font-semibold';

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
    // Solo al abrir otro juego, como en la web.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.id]);

  if (!game) return null;
  const isListed = Boolean(game.forSale);
  const parsedPrice = parsePriceInput(priceInput);
  const priceInvalid = priceInput.trim() !== '' && parsedPrice === null;
  const previewTitle = saleGameTitle(game.name, nameEs, language);

  const save = async (forSale: boolean) => {
    if (forSale && priceInvalid) return;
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

  return (
    <Sheet
      open
      onClose={onClose}
      locked={saving}
      tall
      eyebrow={isListed ? 'Editar publicación' : 'Catálogo de venta'}
      title={game.name}
      footer={
        <View className="gap-2">
          <Press
            disabled={saving || priceInvalid}
            onPress={() => void save(true)}
            className="min-h-11 flex-row items-center justify-center gap-2 rounded-xl bg-fill-forest px-5"
          >
            {saving ? <Spinner className="h-4 w-4 text-white" /> : <Icon icon={Tag} className="h-4 w-4 text-white" />}
            <Text className="text-sm font-bold text-white">{isListed ? 'Guardar cambios' : 'Publicar en mi catálogo'}</Text>
          </Press>
          {isListed ? (
            <Press
              disabled={saving}
              onPress={() => void save(false)}
              className="min-h-11 items-center justify-center rounded-xl border border-terracotta-200 bg-surface px-4"
            >
              <Text className="text-sm font-bold text-terracotta-700">Quitar de la venta</Text>
            </Press>
          ) : null}
        </View>
      }
    >
      <View className="flex-row items-center gap-3">
        {game.thumbnailUrl || game.imageUrl ? (
          <Image
            source={{ uri: game.thumbnailUrl || game.imageUrl }}
            className="h-14 w-14 shrink-0 rounded-xl border border-border bg-canvas-subtle"
            contentFit="cover"
            cachePolicy="disk"
          />
        ) : null}
        <Text className="flex-1 text-xs text-ink-muted">
          Aparece en tu link público de venta con sus datos básicos, el estado de la copia y el precio.
        </Text>
      </View>

      <View className="gap-1">
        <FieldLabel>Nombre en español</FieldLabel>
        <Input value={nameEs} onChangeText={setNameEs} maxLength={200} autoComplete="off" placeholder={game.name} className={inputClass} />
      </View>
      <View className="gap-1">
        <FieldLabel>Idioma de tu copia</FieldLabel>
        <Select
          title="Idioma de tu copia"
          value={language ?? ''}
          options={LANGUAGE_OPTIONS}
          onChange={(value) => setLanguage(isGameLanguage(value) ? value : null)}
          className="min-h-11 rounded-xl border border-border bg-canvas/70 px-3"
        />
      </View>
      <Text className="-mt-2 text-xs text-ink-subtle">
        Se verá como <Text className="text-xs font-bold text-ink">{previewTitle}</Text>. El idioma también se actualiza en tu ludoteca.
      </Text>

      <View className="flex-row gap-2">
        <View className="flex-1 gap-1">
          <FieldLabel>Precio</FieldLabel>
          <Input
            keyboardType="decimal-pad"
            autoComplete="off"
            value={priceInput}
            onChangeText={setPriceInput}
            placeholder="Ej. 45.000"
            className={inputClass}
          />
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
      <Text className={cx('-mt-2 text-xs', priceInvalid ? 'font-semibold text-terracotta-700' : 'text-ink-subtle')}>
        {priceInvalid
          ? 'Escribí solo números, por ejemplo 45000 o 45.000.'
          : parsedPrice !== null
            ? `Se mostrará como ${formatPrice(parsedPrice, currency)}`
            : 'Podés dejarlo vacío y se mostrará “Consultar precio”.'}
      </Text>

      <View className="gap-1.5">
        <FieldLabel>Estado de la copia</FieldLabel>
        <View className="flex-row flex-wrap gap-2">
          {SALE_CONDITION_OPTIONS.map((opt) => {
            const active = condition === opt.id;
            return (
              <Press
                key={opt.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => setCondition(opt.id)}
                className={cx('min-h-14 w-[48%] grow rounded-xl border px-3 py-2', active ? 'border-forest-600 bg-forest-50' : 'border-border bg-surface')}
              >
                <Text className={cx('text-xs font-bold', active ? 'text-forest-900' : 'text-ink')}>{opt.label}</Text>
                <Text className="text-[11px] leading-snug text-ink-muted">{opt.hint}</Text>
              </Press>
            );
          })}
        </View>
      </View>

      <View className="gap-1">
        <FieldLabel>Detalles para el comprador</FieldLabel>
        <Input
          multiline
          numberOfLines={3}
          value={notes}
          onChangeText={setNotes}
          maxLength={1000}
          placeholder="Ej. Incluye sleeves e inserto. Entrega en CABA o envío a cargo del comprador."
          className="min-h-20 rounded-xl border border-border bg-canvas/70 px-3.5 py-2.5 text-base"
        />
        <Text className="text-[11px] text-ink-subtle">Visible en el link público.</Text>
      </View>

      {error ? (
        <Text accessibilityRole="alert" className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2 text-xs font-semibold text-terracotta-700">
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}
