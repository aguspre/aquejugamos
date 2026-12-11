import type { ApiLibraryItem } from '@aquejugamos/shared/api-types';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from '@/components/card';
import { OfflineBanner } from '@/components/offline-banner';
import { Chip } from '@/components/chip';
import { GameThumb } from '@/components/game-thumb';
import { ErrorBanner, LoadingState, MessageState } from '@/components/states';
import { displayName, LIBRARY_STATUSES, loadLibrary, playersLabel, STATUS_LABEL, useLibrary } from '@/lib/library';
import { usePalette } from '@/lib/theme';

function matches(item: ApiLibraryItem, query: string): boolean {
  if (!query) return true;
  const q = query.toLocaleLowerCase('es');
  return [item.game.name, item.nameEs ?? ''].some((n) => n.toLocaleLowerCase('es').includes(q));
}

export default function LibraryScreen() {
  const c = usePalette();
  const { items, loading, error } = useLibrary();
  const [status, setStatus] = useState<string>('owned');
  const [query, setQuery] = useState('');
  const [showExpansions, setShowExpansions] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void loadLibrary();
  }, []);

  const visible = useMemo(
    () =>
      (items ?? [])
        .filter((i) => i.status === status)
        .filter((i) => showExpansions || !i.game.isExpansion)
        .filter((i) => matches(i, query.trim()))
        .sort((a, b) => displayName(a).localeCompare(displayName(b), 'es')),
    [items, status, showExpansions, query],
  );

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const i of items ?? []) out[i.status] = (out[i.status] ?? 0) + 1;
    return out;
  }, [items]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadLibrary();
    setRefreshing(false);
  };

  if (!items && loading) return <LoadingState />;
  if (!items) {
    return (
      <MessageState
        title="No se pudo cargar la ludoteca"
        detail={error ?? undefined}
        actionLabel="Reintentar"
        onAction={() => void loadLibrary()}
      />
    );
  }

  return (
      <FlatList
        data={visible}
        keyExtractor={(i) => i.gameId}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.brand} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <OfflineBanner />
            {error ? <ErrorBanner message={error} /> : null}
            <TextInput
              accessibilityLabel="Buscar en la ludoteca"
              placeholder="Buscar en esta sección"
              placeholderTextColor={c.muted}
              value={query}
              onChangeText={setQuery}
              style={[styles.search, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {LIBRARY_STATUSES.map((s) => (
                <Chip
                  key={s}
                  label={`${STATUS_LABEL[s]} (${counts[s] ?? 0})`}
                  selected={status === s}
                  onPress={() => setStatus(s)}
                />
              ))}
              <Chip
                label="Expansiones"
                selected={showExpansions}
                onPress={() => setShowExpansions((v) => !v)}
              />
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/agregar-juego')}
              style={[styles.add, { borderColor: c.brand }]}
            >
              <Text style={{ color: c.brand, fontWeight: '700' }}>+ Agregar juego desde BGG</Text>
            </Pressable>
          </View>
        }
        ListEmptyComponent={
          <MessageState
            title={query ? 'No hay juegos con ese nombre' : 'No hay juegos en esta sección'}
          />
        }
        renderItem={({ item }) => {
          const players = playersLabel(item.game.minPlayers, item.game.maxPlayers);
          return (
            <Card onPress={() => router.push({ pathname: '/juego/[gameId]', params: { gameId: item.gameId } })}>
              <View style={styles.row}>
                <GameThumb uri={item.game.thumbnailUrl} name={displayName(item)} />
                <View style={styles.rowText}>
                  <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
                    {displayName(item)}
                  </Text>
                  <Text style={{ color: c.muted }}>
                    {[players, item.game.playingTimeMinutes ? `${item.game.playingTimeMinutes} min` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  {item.game.isExpansion ? <Text style={{ color: c.accent }}>Expansión</Text> : null}
                </View>
              </View>
            </Card>
          );
        }}
      />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12, flexGrow: 1 },
  header: { gap: 12 },
  search: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  chips: { gap: 8 },
  add: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  rowText: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '700' },
});
