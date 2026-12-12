import { Check, ChevronDown, Clock, Dices, Layers, RotateCcw, Search, SlidersHorizontal, Users, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { GameFilterState, WeightTier } from '@/core/types/domain';
import { countActiveFilters, DEFAULT_GAME_FILTERS } from '@/core/utils/filterGames';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';
import { Sheet } from './Sheet';

interface FilterChipBarProps {
  value: GameFilterState;
  onChange: (next: GameFilterState) => void;
  availableMechanics: string[];
  resultCount?: number;
  totalCount?: number;
  smartPlayerCount?: number;
  placeholder?: string;
}

const PLAYER_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'Todos' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 4, label: '4' },
  { value: 5, label: '5+' },
];

const TIME_OPTIONS: { value: number; label: string }[] = [
  { value: 30, label: '≤ 30m' },
  { value: 60, label: '≤ 60m' },
  { value: 120, label: '≤ 120m' },
];

const WEIGHT_OPTIONS: { value: WeightTier; label: string; dot: string }[] = [
  { value: 'light', label: 'Liviano', dot: 'bg-forest-500' },
  { value: 'medium', label: 'Medio', dot: 'bg-ochre-500' },
  { value: 'heavy', label: 'Pesado', dot: 'bg-terracotta-500' },
];

function Chip({ active, onPress, children, label }: { active: boolean; onPress: () => void; children: React.ReactNode; label?: string }) {
  return (
    <Press
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={onPress}
      haptic
      className={cx(
        'min-h-8 flex-row items-center gap-1 rounded-full border px-3',
        active ? 'border-forest-600 bg-fill-forest' : 'border-border bg-canvas/60',
      )}
    >
      {children}
    </Press>
  );
}

function chipText(active: boolean) {
  return cx('text-xs font-semibold', active ? 'text-white' : 'text-ink-muted');
}

export function FilterChipBar({
  value,
  onChange,
  availableMechanics,
  resultCount,
  totalCount,
  smartPlayerCount,
  placeholder = 'Buscar por título o mecánica...',
}: FilterChipBarProps) {
  const [mechanicsOpen, setMechanicsOpen] = useState(false);
  const [mechanicSearch, setMechanicSearch] = useState('');
  const activeCount = countActiveFilters(value);

  const filteredMechanics = useMemo(() => {
    const q = mechanicSearch.trim().toLowerCase();
    if (!q) return availableMechanics;
    return availableMechanics.filter((m) => m.toLowerCase().includes(q));
  }, [availableMechanics, mechanicSearch]);

  const toggleMechanic = (mechanic: string) => {
    const exists = value.mechanics.includes(mechanic);
    onChange({ ...value, mechanics: exists ? value.mechanics.filter((m) => m !== mechanic) : [...value.mechanics, mechanic] });
  };

  return (
    <View accessibilityLabel="Filtros de juegos" className="gap-3 rounded-2xl border border-border bg-surface p-3.5 shadow-sm">
      {/* Búsqueda */}
      <View className="relative justify-center">
        <View className="absolute left-3.5 z-10" pointerEvents="none">
          <Icon icon={Search} className="h-4 w-4 text-ink-subtle" />
        </View>
        <Input
          value={value.query}
          onChangeText={(query) => onChange({ ...value, query })}
          placeholder={placeholder}
          accessibilityLabel="Buscar juego"
          returnKeyType="search"
          className="min-h-11 rounded-xl border border-border bg-canvas/70 pl-10 pr-9 text-sm"
        />
        {value.query ? (
          <Press
            onPress={() => onChange({ ...value, query: '' })}
            accessibilityLabel="Borrar búsqueda"
            hitSlop={8}
            className="absolute right-2 h-7 w-7 items-center justify-center rounded-lg"
          >
            <Icon icon={X} className="h-4 w-4 text-ink-subtle" />
          </Press>
        ) : null}
      </View>

      <View className="flex-row flex-wrap items-center gap-2">
        <Press
          onPress={() => setMechanicsOpen(true)}
          className={cx(
            'min-h-11 flex-row items-center gap-2 rounded-xl border px-3.5',
            value.mechanics.length > 0 ? 'border-forest-600 bg-forest-50' : 'border-border bg-surface',
          )}
        >
          <Icon icon={SlidersHorizontal} className={cx('h-4 w-4', value.mechanics.length > 0 ? 'text-forest-700' : 'text-ink')} />
          <Text className={cx('text-sm font-semibold', value.mechanics.length > 0 ? 'text-forest-700' : 'text-ink')}>Mecánicas</Text>
          {value.mechanics.length > 0 && (
            <View className="h-5 min-w-5 items-center justify-center rounded-full bg-fill-forest px-1.5">
              <Text className="text-[11px] font-bold text-white">{value.mechanics.length}</Text>
            </View>
          )}
          <Icon icon={ChevronDown} className={cx('h-4 w-4 opacity-60', value.mechanics.length > 0 ? 'text-forest-700' : 'text-ink')} />
        </Press>

        <Press
          accessibilityRole="switch"
          accessibilityState={{ checked: value.includeExpansions }}
          onPress={() => onChange({ ...value, includeExpansions: !value.includeExpansions })}
          className={cx(
            'min-h-11 flex-row items-center gap-2 rounded-xl border px-3.5',
            value.includeExpansions ? 'border-forest-600 bg-forest-50' : 'border-border bg-surface',
          )}
        >
          <Icon icon={Layers} className={cx('h-4 w-4', value.includeExpansions ? 'text-forest-700' : 'text-ink-muted')} />
          <Text className={cx('text-sm font-semibold', value.includeExpansions ? 'text-forest-700' : 'text-ink-muted')}>Expansiones</Text>
          <View className={cx('h-4 w-7 flex-row items-center rounded-full p-0.5', value.includeExpansions ? 'justify-end bg-fill-forest' : 'justify-start bg-canvas-deep')}>
            <View className="h-3 w-3 rounded-full bg-white" />
          </View>
        </Press>
      </View>

      {/* Chips rápidos: en una tira horizontal para no ocupar media pantalla */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="items-center gap-4 pr-2">
        <View className="flex-row items-center gap-1.5">
          <View className="mr-0.5 flex-row items-center gap-1">
            <Icon icon={Users} className="h-3.5 w-3.5 text-ink-subtle" />
            <Text className="text-xs font-bold text-ink-subtle">Jug.</Text>
          </View>
          {PLAYER_OPTIONS.map((opt) => {
            const active = value.exactPlayers === opt.value;
            const matchesHint =
              smartPlayerCount !== undefined && opt.value !== null && (opt.value === 5 ? smartPlayerCount >= 5 : opt.value === smartPlayerCount);
            return (
              <Chip
                key={opt.label}
                active={active}
                label={`Jugadores: ${opt.label}`}
                onPress={() => onChange({ ...value, exactPlayers: active && opt.value !== null ? null : opt.value })}
              >
                <Text className={chipText(active)}>{opt.label}</Text>
                {matchesHint && !active ? <View className="h-1.5 w-1.5 rounded-full bg-terracotta-500" /> : null}
              </Chip>
            );
          })}
        </View>

        <View className="h-5 w-px bg-border" />

        <View className="flex-row items-center gap-1.5">
          <View className="mr-0.5 flex-row items-center gap-1">
            <Icon icon={Clock} className="h-3.5 w-3.5 text-ink-subtle" />
            <Text className="text-xs font-bold text-ink-subtle">Tiempo</Text>
          </View>
          {TIME_OPTIONS.map((opt) => {
            const active = value.maxPlayingTime === opt.value;
            return (
              <Chip key={opt.value} active={active} onPress={() => onChange({ ...value, maxPlayingTime: active ? null : opt.value })}>
                <Text className={chipText(active)}>{opt.label}</Text>
              </Chip>
            );
          })}
        </View>

        <View className="h-5 w-px bg-border" />

        <View className="flex-row items-center gap-1.5">
          <View className="mr-0.5 flex-row items-center gap-1">
            <Icon icon={Dices} className="h-3.5 w-3.5 text-ink-subtle" />
            <Text className="text-xs font-bold text-ink-subtle">Peso</Text>
          </View>
          {WEIGHT_OPTIONS.map((opt) => {
            const active = value.weightTier === opt.value;
            return (
              <Chip key={opt.value} active={active} onPress={() => onChange({ ...value, weightTier: active ? null : opt.value })}>
                <View className={cx('h-2 w-2 rounded-full', active ? 'bg-white' : opt.dot)} />
                <Text className={chipText(active)}>{opt.label}</Text>
              </Chip>
            );
          })}
        </View>
      </ScrollView>

      {(value.mechanics.length > 0 || activeCount > 0 || (resultCount !== undefined && totalCount !== undefined)) && (
        <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-2.5">
          <View className="flex-1 flex-row flex-wrap items-center gap-1.5">
            {resultCount !== undefined && totalCount !== undefined && (
              <Text className="mr-1 text-xs font-medium text-ink-muted">
                Mostrando <Text className="text-xs font-bold text-ink">{resultCount}</Text> de {totalCount} juegos
              </Text>
            )}
            {value.mechanics.map((mechanic) => (
              <View key={mechanic} className="flex-row items-center gap-1 rounded-full border border-forest-100 bg-forest-50 py-0.5 pl-2.5 pr-1">
                <Text className="text-[11px] font-semibold text-forest-700">{mechanic}</Text>
                <Press onPress={() => toggleMechanic(mechanic)} accessibilityLabel={`Quitar mecánica ${mechanic}`} hitSlop={8} className="rounded-full p-0.5">
                  <Icon icon={X} className="h-3 w-3 text-forest-700" />
                </Press>
              </View>
            ))}
          </View>
          {activeCount > 0 && (
            <Press onPress={() => onChange(DEFAULT_GAME_FILTERS)} className="flex-row items-center gap-1.5 rounded-lg px-2 py-1">
              <Icon icon={RotateCcw} className="h-3.5 w-3.5 text-terracotta-600" />
              <Text className="text-xs font-semibold text-terracotta-600">Limpiar filtros ({activeCount})</Text>
            </Press>
          )}
        </View>
      )}

      <Sheet
        open={mechanicsOpen}
        onClose={() => setMechanicsOpen(false)}
        title="Mecánicas"
        tall
        footer={
          <View className="flex-row items-center justify-between gap-3">
            {value.mechanics.length > 0 ? (
              <Press onPress={() => onChange({ ...value, mechanics: [] })}>
                <Text className="text-xs font-semibold text-terracotta-600">Quitar mecánicas ({value.mechanics.length})</Text>
              </Press>
            ) : (
              <View />
            )}
            <Press onPress={() => setMechanicsOpen(false)} className="min-h-11 items-center justify-center rounded-xl bg-fill-forest px-5">
              <Text className="text-sm font-bold text-white">Listo</Text>
            </Press>
          </View>
        }
      >
        <View className="relative justify-center">
          <View className="absolute left-3 z-10" pointerEvents="none">
            <Icon icon={Search} className="h-3.5 w-3.5 text-ink-subtle" />
          </View>
          <Input
            value={mechanicSearch}
            onChangeText={setMechanicSearch}
            placeholder="Filtrar mecánicas..."
            className="min-h-10 rounded-lg border border-border bg-canvas pl-8 pr-3 text-sm"
          />
        </View>
        <View className="gap-0.5">
          {filteredMechanics.length === 0 ? (
            <Text className="py-4 text-center text-xs text-ink-subtle">Sin coincidencias</Text>
          ) : (
            filteredMechanics.map((mechanic) => {
              const selected = value.mechanics.includes(mechanic);
              return (
                <Press
                  key={mechanic}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  onPress={() => toggleMechanic(mechanic)}
                  className={cx('min-h-11 flex-row items-center justify-between gap-2 rounded-lg px-2.5 py-2', selected && 'bg-forest-50')}
                >
                  <Text className={cx('flex-1 text-sm', selected ? 'font-semibold text-forest-700' : 'font-medium text-ink')} numberOfLines={1}>
                    {mechanic}
                  </Text>
                  <View
                    className={cx(
                      'h-5 w-5 items-center justify-center rounded border',
                      selected ? 'border-forest-600 bg-fill-forest' : 'border-border-strong bg-surface',
                    )}
                  >
                    {selected ? <Icon icon={Check} className="h-3.5 w-3.5 text-white" /> : null}
                  </View>
                </Press>
              );
            })
          )}
        </View>
      </Sheet>
    </View>
  );
}
