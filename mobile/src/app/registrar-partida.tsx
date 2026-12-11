import type { ApiGroup, ApiGroupGame } from '@aquejugamos/shared/api-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { LoadingState, MessageState } from '@/components/states';
import { useAuth } from '@/context/auth';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { usePalette } from '@/lib/theme';
import { useRemoteData } from '@/lib/useRemoteData';

interface PlayerDraft {
  selected: boolean;
  score: string;
  isWinner: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dateForOffset(daysAgo: number): Date {
  if (daysAgo === 0) return new Date();
  const d = new Date(Date.now() - daysAgo * DAY_MS);
  d.setHours(21, 0, 0, 0); // partida de una noche anterior: la hora exacta no importa
  return d;
}

function dayLabel(daysAgo: number): string {
  if (daysAgo === 0) return 'Hoy';
  if (daysAgo === 1) return 'Ayer';
  return formatDate(dateForOffset(daysAgo).toISOString());
}

export default function LogPlayScreen() {
  const { gameId: initialGameId } = useLocalSearchParams<{ gameId?: string }>();
  const c = usePalette();
  const { profile } = useAuth();
  const library = useLibrary();

  const groupsData = useRemoteData(async () => (await api.groups.list()).groups);
  const groups = groupsData.data ?? [];
  const [groupId, setGroupId] = useState<string | null>(null);
  const group: ApiGroup | undefined = groups.find((g) => g.id === groupId);

  const [games, setGames] = useState<ApiGroupGame[] | null>(null);
  const [gamesError, setGamesError] = useState<string | null>(null);
  const [gameQuery, setGameQuery] = useState('');
  const [gameId, setGameId] = useState<string | null>(initialGameId ?? null);

  const [daysAgo, setDaysAgo] = useState(0);
  const [duration, setDuration] = useState('');
  const [notes, setNotes] = useState('');
  const [players, setPlayers] = useState<Record<string, PlayerDraft>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Con un solo grupo, se elige solo.
  useEffect(() => {
    if (!groupId && groups.length === 1) setGroupId(groups[0]!.id);
  }, [groups, groupId]);

  // Al elegir grupo: juegos del grupo y jugadores (vos marcado por defecto).
  // Solo cuando cambia el grupo elegido: una recarga de la lista no borra el formulario.
  const initializedGroup = useRef<string | null>(null);
  useEffect(() => {
    if (!group || initializedGroup.current === group.id) return;
    initializedGroup.current = group.id;
    setGames(null);
    setGamesError(null);
    api.groups
      .listGames(group.id)
      .then((res) => setGames(res.games))
      .catch((e: unknown) => setGamesError(e instanceof Error ? e.message : 'No se pudieron cargar los juegos.'));
    const initial: Record<string, PlayerDraft> = {};
    for (const m of group.members) {
      if (m.archived) continue;
      initial[m.user.id] = { selected: m.user.id === profile?.id, score: '', isWinner: false };
    }
    setPlayers(initial);
  }, [group, profile?.id]);

  const selectedGameName = useMemo(() => {
    if (!gameId) return null;
    const fromGroup = games?.find((g) => g.id === gameId);
    if (fromGroup) return fromGroup.name;
    const fromLibrary = library.items?.find((i) => i.gameId === gameId);
    return fromLibrary ? fromLibrary.nameEs?.trim() || fromLibrary.game.name : null;
  }, [gameId, games, library.items]);

  const gameMatches = useMemo(() => {
    const q = gameQuery.trim().toLocaleLowerCase('es');
    if (!games || !q) return [];
    return games.filter((g) => g.name.toLocaleLowerCase('es').includes(q)).slice(0, 8);
  }, [games, gameQuery]);

  const activeMembers = (group?.members ?? []).filter((m) => !m.archived);
  const selectedPlayers = Object.entries(players).filter(([, p]) => p.selected);

  const updatePlayer = (userId: string, patch: Partial<PlayerDraft>) =>
    setPlayers((prev) => {
      const current = prev[userId];
      return current ? { ...prev, [userId]: { ...current, ...patch } } : prev;
    });

  const submit = async () => {
    if (saving) return;
    if (!group) return setError('Elegí el grupo.');
    if (!gameId) return setError('Elegí el juego.');
    if (selectedPlayers.length === 0) return setError('Marcá al menos un jugador.');
    const minutes = duration.trim() ? Number.parseInt(duration, 10) : null;
    if (minutes !== null && (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440)) {
      return setError('La duración tiene que estar entre 1 y 1440 minutos.');
    }
    const parsedPlayers = selectedPlayers.map(([userId, p]) => {
      const score = p.score.trim() ? Number.parseInt(p.score, 10) : null;
      return { userId, score: score !== null && Number.isFinite(score) ? score : null, isWinner: p.isWinner };
    });

    setSaving(true);
    setError(null);
    try {
      await api.playLogs.create({
        groupId: group.id,
        gameId,
        playedAt: dateForOffset(daysAgo).toISOString(),
        durationMinutes: minutes,
        notes: notes.trim() || null,
        players: parsedPlayers,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar la partida.');
      setSaving(false);
    }
  };

  if (groupsData.loading) return <LoadingState />;
  if (groupsData.error && !groupsData.data) {
    return (
      <MessageState
        title="No se pudieron cargar tus grupos"
        detail={groupsData.error}
        actionLabel="Reintentar"
        onAction={groupsData.refresh}
      />
    );
  }
  if (groups.length === 0) {
    return (
      <MessageState
        title="Necesitás un grupo"
        detail="Las partidas se registran dentro de un grupo. Creá uno o sumate desde la web."
      />
    );
  }

  const inputStyle = [styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }];

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={[styles.section, { color: c.text }]}>Grupo</Text>
        <View style={styles.chips}>
          {groups.map((g) => (
            <Chip key={g.id} label={g.name} selected={g.id === groupId} onPress={() => setGroupId(g.id)} />
          ))}
        </View>
      </Card>

      {group ? (
        <>
          <Card>
            <Text style={[styles.section, { color: c.text }]}>Juego</Text>
            {selectedGameName ? (
              <View style={styles.selectedGame}>
                <Text style={[styles.gameName, { color: c.brand }]}>{selectedGameName}</Text>
                <Pressable accessibilityRole="button" onPress={() => setGameId(null)}>
                  <Text style={{ color: c.muted }}>Cambiar</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <TextInput
                  accessibilityLabel="Buscar juego del grupo"
                  placeholder="Buscar entre los juegos del grupo"
                  placeholderTextColor={c.muted}
                  value={gameQuery}
                  onChangeText={setGameQuery}
                  style={inputStyle}
                />
                {!games && !gamesError ? <ActivityIndicator color={c.brand} /> : null}
                {gamesError ? <Text style={{ color: c.danger }}>{gamesError}</Text> : null}
                {gameMatches.map((g) => (
                  <Pressable
                    key={g.id}
                    accessibilityRole="button"
                    onPress={() => {
                      setGameId(g.id);
                      setGameQuery('');
                    }}
                    style={[styles.option, { borderColor: c.border }]}
                  >
                    <Text style={{ color: c.text }}>{g.name}</Text>
                  </Pressable>
                ))}
              </>
            )}
          </Card>

          <Card>
            <Text style={[styles.section, { color: c.text }]}>Cuándo</Text>
            <View style={styles.dayRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Un día antes"
                onPress={() => setDaysAgo((d) => Math.min(d + 1, 365))}
                style={[styles.stepper, { borderColor: c.border }]}
              >
                <Text style={{ color: c.text, fontSize: 18 }}>‹</Text>
              </Pressable>
              <Text style={[styles.day, { color: c.text }]}>{dayLabel(daysAgo)}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Un día después"
                accessibilityState={{ disabled: daysAgo === 0 }}
                disabled={daysAgo === 0}
                onPress={() => setDaysAgo((d) => Math.max(d - 1, 0))}
                style={[styles.stepper, { borderColor: c.border, opacity: daysAgo === 0 ? 0.4 : 1 }]}
              >
                <Text style={{ color: c.text, fontSize: 18 }}>›</Text>
              </Pressable>
            </View>
            <TextInput
              accessibilityLabel="Duración en minutos"
              placeholder="Duración en minutos (opcional)"
              placeholderTextColor={c.muted}
              keyboardType="number-pad"
              value={duration}
              onChangeText={setDuration}
              style={inputStyle}
            />
          </Card>

          <Card>
            <Text style={[styles.section, { color: c.text }]}>Jugadores</Text>
            {activeMembers.map((m) => {
              const p = players[m.user.id];
              if (!p) return null;
              return (
                <View key={m.user.id} style={[styles.player, { borderColor: c.border }]}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: p.selected }}
                    onPress={() => updatePlayer(m.user.id, { selected: !p.selected, ...(p.selected ? { isWinner: false } : {}) })}
                    style={styles.playerName}
                  >
                    <Text style={{ color: p.selected ? c.brand : c.muted, fontSize: 18 }}>{p.selected ? '☑' : '☐'}</Text>
                    <Text style={{ color: c.text, flexShrink: 1 }}>{m.user.displayName}</Text>
                  </Pressable>
                  {p.selected ? (
                    <View style={styles.playerExtras}>
                      <TextInput
                        accessibilityLabel={`Puntos de ${m.user.displayName}`}
                        placeholder="Pts"
                        placeholderTextColor={c.muted}
                        keyboardType="numbers-and-punctuation"
                        value={p.score}
                        onChangeText={(score) => updatePlayer(m.user.id, { score })}
                        style={[styles.score, { borderColor: c.border, color: c.text }]}
                      />
                      <Text style={{ color: c.muted }}>Ganó</Text>
                      <Switch
                        accessibilityLabel={`Ganó ${m.user.displayName}`}
                        value={p.isWinner}
                        onValueChange={(isWinner) => updatePlayer(m.user.id, { isWinner })}
                        trackColor={{ true: c.brand }}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>

          <Card>
            <Text style={[styles.section, { color: c.text }]}>Notas</Text>
            <TextInput
              accessibilityLabel="Notas"
              placeholder="Opcional"
              placeholderTextColor={c.muted}
              multiline
              maxLength={2000}
              value={notes}
              onChangeText={setNotes}
              style={[inputStyle, styles.notes]}
            />
          </Card>

          {error ? (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: c.danger }}>
              {error}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: saving, busy: saving }}
            disabled={saving}
            onPress={() => void submit()}
            style={[styles.primary, { backgroundColor: c.brand, opacity: saving ? 0.7 : 1 }]}
          >
            {saving ? (
              <ActivityIndicator color={c.brandText} />
            ) : (
              <Text style={{ color: c.brandText, fontWeight: '700', fontSize: 16 }}>Guardar partida</Text>
            )}
          </Pressable>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  section: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  selectedGame: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  gameName: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  option: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  stepper: { borderWidth: 1, borderRadius: 10, width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  day: { fontSize: 16, fontWeight: '600' },
  player: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8, gap: 6 },
  playerName: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  playerExtras: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 28 },
  score: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, width: 72 },
  notes: { minHeight: 80, textAlignVertical: 'top' },
  primary: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
});
