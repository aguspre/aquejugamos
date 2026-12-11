import type { LibraryStatus } from '@aquejugamos/shared/http';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { LoadingState, MessageState } from '@/components/states';
import { api } from '@/lib/api';
import {
  displayName,
  LIBRARY_STATUSES,
  loadLibrary,
  patchLibraryItem,
  playersLabel,
  removeLibraryItem,
  STATUS_LABEL,
  useLibrary,
} from '@/lib/library';
import { usePalette } from '@/lib/theme';

function weightLabel(weight: number | null): string | null {
  if (!weight) return null;
  return `Complejidad ${weight.toFixed(1)}/5`;
}

export default function GameScreen() {
  const { gameId } = useLocalSearchParams<{ gameId: string }>();
  const c = usePalette();
  const { items, loading, error } = useLibrary();
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!items) void loadLibrary();
  }, [items]);

  const item = items?.find((i) => i.gameId === gameId);

  if (!item) {
    if (!items && loading) return <LoadingState />;
    if (!items && error) {
      return (
        <MessageState
          title="No se pudo cargar la ludoteca"
          detail={error}
          actionLabel="Reintentar"
          onAction={() => void loadLibrary()}
        />
      );
    }
    return (
      <MessageState
        title="Este juego no está en tu ludoteca"
        actionLabel="Volver"
        onAction={() => router.back()}
      />
    );
  }

  const { game } = item;
  const mechanics = (game.mechanics ?? []).map((m) => (typeof m === 'string' ? m : m.name));
  const facts = [
    playersLabel(game.minPlayers, game.maxPlayers),
    game.bestPlayers.length ? `Mejor con ${game.bestPlayers.join(', ')}` : null,
    game.playingTimeMinutes ? `${game.playingTimeMinutes} min` : null,
    weightLabel(game.weight),
    game.bggRating ? `BGG ${game.bggRating.toFixed(1)}` : null,
    game.yearPublished ? String(game.yearPublished) : null,
  ].filter(Boolean);

  const changeStatus = async (status: LibraryStatus) => {
    if (saving || status === item.status) return;
    setSaving(true);
    setActionError(null);
    try {
      await api.library.updateItem(item.gameId, { status });
      patchLibraryItem(item.gameId, { status });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    Alert.alert('Quitar de la ludoteca', `¿Quitás ${displayName(item)} de tu ludoteca?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          try {
            await api.library.removeItem(item.gameId);
            // Primero se vuelve, así no se ve "no está en tu ludoteca" durante la animación.
            router.back();
            setTimeout(() => removeLibraryItem(item.gameId), 400);
          } catch (e) {
            setActionError(e instanceof Error ? e.message : 'No se pudo quitar.');
            setSaving(false);
          }
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Stack.Screen options={{ title: displayName(item) }} />
      {game.imageUrl ? (
        <Image
          source={{ uri: game.imageUrl }}
          style={[styles.cover, { backgroundColor: c.border }]}
          resizeMode="contain"
          accessibilityLabel={`Portada de ${game.name}`}
        />
      ) : null}

      <Card>
        <Text style={[styles.title, { color: c.text }]}>{displayName(item)}</Text>
        {item.nameEs && item.nameEs !== game.name ? (
          <Text style={{ color: c.muted }}>{game.name}</Text>
        ) : null}
        {facts.length ? <Text style={{ color: c.muted }}>{facts.join(' · ')}</Text> : null}
        {game.isExpansion ? <Text style={{ color: c.accent }}>Expansión</Text> : null}
      </Card>

      <Card>
        <Text style={[styles.section, { color: c.text }]}>En tu ludoteca</Text>
        <View style={styles.chips}>
          {LIBRARY_STATUSES.map((s) => (
            <Chip
              key={s}
              label={STATUS_LABEL[s] ?? s}
              selected={item.status === s}
              disabled={saving}
              onPress={() => void changeStatus(s)}
            />
          ))}
        </View>
        {item.notes ? <Text style={{ color: c.muted }}>{item.notes}</Text> : null}
        {actionError ? (
          <Text accessibilityRole="alert" style={{ color: c.danger }}>
            {actionError}
          </Text>
        ) : null}
      </Card>

      {mechanics.length ? (
        <Card>
          <Text style={[styles.section, { color: c.text }]}>Mecánicas</Text>
          <Text style={{ color: c.muted }}>{mechanics.join(' · ')}</Text>
        </Card>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/registrar-partida', params: { gameId: item.gameId } })}
        style={[styles.primary, { backgroundColor: c.brand }]}
      >
        <Text style={{ color: c.brandText, fontWeight: '700', fontSize: 16 }}>Registrar partida</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: saving }}
        disabled={saving}
        onPress={remove}
        style={[styles.secondary, { borderColor: c.danger }]}
      >
        <Text style={{ color: c.danger, fontWeight: '700' }}>Quitar de la ludoteca</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  cover: { width: '100%', height: 220, borderRadius: 14 },
  title: { fontSize: 20, fontWeight: '800' },
  section: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  primary: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  secondary: { borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
});
