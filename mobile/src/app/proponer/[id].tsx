import type { ApiPoolGame } from '@aquejugamos/shared/api-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { GameThumb } from '@/components/game-thumb';
import { ErrorBanner, LoadingState, MessageState } from '@/components/states';
import { api } from '@/lib/api';
import { playersLabel } from '@/lib/library';
import { usePalette } from '@/lib/theme';
import { useRemoteData } from '@/lib/useRemoteData';

export default function ProposeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const [onlyCompatible, setOnlyCompatible] = useState(true);
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const [proposing, setProposing] = useState<string | null>(null);
  // Frena el doble toque antes de que el estado `proposing` llegue a renderizarse.
  const proposingRef = useRef(false);
  const { data, error, loading, refreshing, refresh } = useRemoteData(
    async () => (await api.sessions.getPool(id, { onlyCompatible })).items,
    [id, onlyCompatible],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('es');
    return (data ?? [])
      .filter((g) => !q || g.name.toLocaleLowerCase('es').includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [data, query]);

  const propose = async (game: ApiPoolGame) => {
    if (proposingRef.current) return;
    proposingRef.current = true;
    setProposing(game.id);
    try {
      await api.sessions.propose(id, game.id, note);
      router.back();
    } catch (e) {
      Alert.alert('No se pudo proponer', e instanceof Error ? e.message : 'Probá de nuevo en un rato.');
      proposingRef.current = false;
      setProposing(null);
    }
  };

  if (loading && !data) return <LoadingState />;
  if (!data) {
    return <MessageState title="No se pudieron cargar los juegos" detail={error ?? undefined} actionLabel="Reintentar" onAction={refresh} />;
  }

  const inputStyle = [styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }];

  return (
    <FlatList
      data={visible}
      keyExtractor={(g) => g.id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.brand} />}
      ListHeaderComponent={
        <View style={styles.header}>
          {error ? <ErrorBanner message={error} /> : null}
          <TextInput
            accessibilityLabel="Buscar juego"
            placeholder="Buscar entre los juegos de los participantes"
            placeholderTextColor={c.muted}
            value={query}
            onChangeText={setQuery}
            style={inputStyle}
          />
          <TextInput
            accessibilityLabel="Comentario para la propuesta"
            placeholder="Comentario (opcional)"
            placeholderTextColor={c.muted}
            maxLength={500}
            value={note}
            onChangeText={setNote}
            style={inputStyle}
          />
          <View style={styles.chips}>
            <Chip
              label="Solo para los confirmados"
              selected={onlyCompatible}
              onPress={() => setOnlyCompatible((v) => !v)}
            />
            {loading ? <ActivityIndicator color={c.brand} accessibilityLabel="Cargando juegos" /> : null}
          </View>
        </View>
      }
      ListEmptyComponent={
        <MessageState
          title={query ? 'No hay juegos con ese nombre' : 'No hay juegos para proponer'}
          detail={onlyCompatible && !query ? 'Probá desmarcar "Solo para los confirmados".' : undefined}
        />
      }
      renderItem={({ item }) => (
        <Card>
          <View style={styles.row}>
            <GameThumb uri={item.thumbnailUrl} name={item.name} size={48} />
            <View style={styles.rowText}>
              <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
                {item.name}
              </Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>
                {[
                  playersLabel(item.minPlayers, item.maxPlayers),
                  item.playingTimeMinutes ? `${item.playingTimeMinutes} min` : null,
                  item.owners.length ? `de ${item.owners.map((o) => o.displayName).join(', ')}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            {item.isProposed ? (
              <Text style={{ color: c.muted }}>Propuesto</Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Proponer ${item.name}`}
                accessibilityState={{ busy: proposing === item.id, disabled: proposing !== null }}
                disabled={proposing !== null}
                onPress={() => void propose(item)}
                style={[styles.button, { backgroundColor: c.brand }]}
              >
                {proposing === item.id ? (
                  <ActivityIndicator color={c.brandText} />
                ) : (
                  <Text style={{ color: c.brandText, fontWeight: '700' }}>Proponer</Text>
                )}
              </Pressable>
            )}
          </View>
        </Card>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12, flexGrow: 1 },
  header: { gap: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  rowText: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '700' },
  button: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, minWidth: 92, alignItems: 'center' },
});
