import { AlertCircle, Check, Dices, Search } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { ApiError } from '@/core/api/client';
import type { BggSearchResult } from '@/core/api/endpoints';
import { useAppState } from '@/core/context/AppStateContext';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

interface BggGamePickerProps {
  initialQuery?: string;
  autoSearch?: boolean;
  selectedBggId?: number | null;
  renderAction: (result: BggSearchResult) => ReactNode;
  placeholder?: string;
  autoFocus?: boolean;
}

export function BggThumb({ src, name, className = 'h-12 w-12' }: { src: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <View className={cx('shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-canvas-subtle', className)}>
      {src && !failed ? (
        <Image
          source={{ uri: src }}
          accessibilityLabel={`Portada de ${name}`}
          onError={() => setFailed(true)}
          contentFit="cover"
          cachePolicy="disk"
          className="h-full w-full"
        />
      ) : (
        <Icon icon={Dices} className="h-5 w-5 text-ink-subtle/70" />
      )}
    </View>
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
      if (requestRef.current === requestId) setError(err instanceof ApiError ? err.message : 'No se pudo buscar en BGG.');
    } finally {
      if (requestRef.current === requestId) setSearching(false);
    }
  };

  useEffect(() => {
    setQuery(initialQuery);
    if (autoSearch && initialQuery.trim().length >= 2) void runSearch(initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery, autoSearch]);

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        <View className="relative flex-1 justify-center">
          <View className="absolute left-3.5 z-10" pointerEvents="none">
            <Icon icon={Search} className="h-4 w-4 text-ink-subtle" />
          </View>
          <Input
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void runSearch(query)}
            returnKeyType="search"
            placeholder={placeholder}
            accessibilityLabel="Buscar juego en BoardGameGeek"
            autoFocus={autoFocus}
            className="min-h-11 rounded-xl border border-border bg-canvas/70 pl-10 pr-3 text-base"
          />
        </View>
        <Press
          onPress={() => void runSearch(query)}
          disabled={searching || query.trim().length < 2}
          className="min-h-11 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-4"
        >
          {searching ? <Spinner className="h-4 w-4 text-white" /> : <Text className="text-xs font-bold text-white">Buscar</Text>}
        </Press>
      </View>

      {error ? (
        <View className="flex-row items-center gap-2 rounded-xl border border-terracotta-200 bg-terracotta-50 px-3 py-2">
          <Icon icon={AlertCircle} className="h-4 w-4 text-terracotta-700" />
          <Text className="flex-1 text-xs font-semibold text-terracotta-700">{error}</Text>
        </View>
      ) : null}

      {results.length > 0 ? (
        <View className="gap-2" accessibilityLiveRegion="polite">
          {results.map((item) => {
            const selected = selectedBggId === item.bggId;
            return (
              <View
                key={item.bggId}
                className={cx('flex-row items-center gap-3 rounded-xl border p-2.5', selected ? 'border-forest-600 bg-forest-50' : 'border-border bg-canvas/50')}
              >
                <BggThumb src={item.thumbnailUrl} name={item.name} />
                <View className="min-w-0 flex-1">
                  <View className="flex-row items-center gap-1">
                    {selected ? <Icon icon={Check} className="h-3.5 w-3.5 text-forest-600" /> : null}
                    <Text className="shrink text-sm font-bold text-ink" numberOfLines={1}>
                      {item.name}
                    </Text>
                  </View>
                  <Text className="text-xs text-ink-subtle">
                    {item.yearPublished ?? 'Sin año'} · BGG #{item.bggId}
                    {item.isExpansion ? ' · Expansión' : ''}
                  </Text>
                </View>
                <View className="shrink-0">{renderAction(item)}</View>
              </View>
            );
          })}
        </View>
      ) : (
        <Text className="py-4 text-center text-sm text-ink-muted">
          {searching
            ? 'Buscando en BoardGameGeek…'
            : searched
              ? 'No encontramos resultados. Probá con otro nombre (en inglés suele funcionar mejor).'
              : 'Escribí al menos 2 letras y tocá Buscar.'}
        </Text>
      )}
    </View>
  );
}
