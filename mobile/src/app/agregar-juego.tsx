import type { BggSearchResult } from '@aquejugamos/shared/api-types';
import type { LibraryStatus } from '@aquejugamos/shared/http';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { GameThumb } from '@/components/game-thumb';
import { MessageState } from '@/components/states';
import { api } from '@/lib/api';
import { addLibraryItem, LIBRARY_STATUSES, playersLabel, STATUS_LABEL } from '@/lib/library';
import { usePalette } from '@/lib/theme';

const MIN_QUERY = 3;

export default function AddGameScreen() {
  const c = usePalette();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<BggSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<LibraryStatus>('owned');
  const [adding, setAdding] = useState<number | null>(null);
  const [added, setAdded] = useState<Record<number, string>>({});
  const [searchedQuery, setSearchedQuery] = useState('');
  const searchId = useRef(0);

  // Busca en BGG medio segundo después de que se deja de escribir.
  useEffect(() => {
    const q = query.trim();
    const id = ++searchId.current; // invalida cualquier búsqueda anterior
    if (q.length < MIN_QUERY) {
      setResults([]);
      setError(null);
      setSearching(false);
      setSearchedQuery('');
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.bgg.search(q);
        if (id === searchId.current) {
          setResults(res.results);
          setError(null);
          setSearchedQuery(q);
        }
      } catch (e) {
        if (id === searchId.current) setError(e instanceof Error ? e.message : 'No se pudo buscar.');
      } finally {
        if (id === searchId.current) setSearching(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [query]);

  const add = async (result: BggSearchResult) => {
    if (adding !== null) return;
    setAdding(result.bggId);
    setError(null);
    try {
      const { item } = await api.bgg.importGame(result.bggId, { status });
      addLibraryItem(item);
      setAdded((prev) => ({ ...prev, [result.bggId]: STATUS_LABEL[status] ?? status }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo agregar.');
    } finally {
      setAdding(null);
    }
  };

  return (
    <FlatList
      data={results}
      keyExtractor={(r) => String(r.bggId)}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          <TextInput
            accessibilityLabel="Buscar en BoardGameGeek"
            placeholder="Nombre del juego en BGG"
            placeholderTextColor={c.muted}
            autoFocus
            value={query}
            onChangeText={setQuery}
            style={[styles.search, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]}
          />
          <Text style={{ color: c.muted }}>Agregar como:</Text>
          <View style={styles.chips}>
            {LIBRARY_STATUSES.map((s) => (
              <Chip key={s} label={STATUS_LABEL[s] ?? s} selected={status === s} onPress={() => setStatus(s)} />
            ))}
          </View>
          {searching ? <ActivityIndicator color={c.brand} /> : null}
          {error ? (
            <Text accessibilityRole="alert" style={{ color: c.danger }}>
              {error}
            </Text>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        query.trim().length < MIN_QUERY ? (
          <MessageState title={`Escribí al menos ${MIN_QUERY} letras para buscar`} />
        ) : !searching && !error && searchedQuery === query.trim() ? (
          <MessageState title="No encontramos ese juego en BGG" />
        ) : undefined
      }
      renderItem={({ item }) => {
        const already = added[item.bggId] ?? (item.inLibraryStatus ? STATUS_LABEL[item.inLibraryStatus] : null);
        return (
          <Card>
            <View style={styles.row}>
              <GameThumb uri={item.thumbnailUrl} name={item.name} size={48} />
              <View style={styles.rowText}>
                <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
                  {item.name}
                  {item.yearPublished ? ` (${item.yearPublished})` : ''}
                </Text>
                <Text style={{ color: c.muted }}>
                  {[playersLabel(item.minPlayers, item.maxPlayers), item.isExpansion ? 'Expansión' : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              {already ? (
                <Text style={{ color: c.brand, fontWeight: '600' }}>{already}</Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Agregar ${item.name}`}
                  accessibilityState={{ busy: adding === item.bggId, disabled: adding !== null }}
                  disabled={adding !== null}
                  onPress={() => void add(item)}
                  style={[styles.addButton, { backgroundColor: c.brand }]}
                >
                  {adding === item.bggId ? (
                    <ActivityIndicator color={c.brandText} />
                  ) : (
                    <Text style={{ color: c.brandText, fontWeight: '700' }}>Agregar</Text>
                  )}
                </Pressable>
              )}
            </View>
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12, flexGrow: 1 },
  header: { gap: 10 },
  search: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  rowText: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '700' },
  addButton: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, minWidth: 84, alignItems: 'center' },
});
