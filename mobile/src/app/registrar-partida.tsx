import type { ApiGroup, ApiGroupGame } from '@aquejugamos/shared/api-types';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import {
  ActivityIndicator,
  Alert,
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
import { fetchWithCache } from '@/lib/offline/cache';
import { runOrQueue } from '@/lib/offline/outbox';
import { usePalette } from '@/lib/theme';
import { useRemoteData } from '@/lib/useRemoteData';

interface PlayerDraft {
  selected: boolean;
  score: string;
  isWinner: boolean;
}

function dateForOffset(daysAgo: number): Date {
  const d = new Date();
  if (daysAgo === 0) return d;
  d.setDate(d.getDate() - daysAgo);
  d.setHours(21, 0, 0, 0); // partida de una noche anterior: la hora exacta no importa
  return d;
}

const INTEGER_RE = /^-?\d+$/;
const POSITIVE_INTEGER_RE = /^\d+$/;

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

  const groupsData = useRemoteData(async () => (await api.groups.list()).groups, [], { cacheKey: 'groups' });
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
  // Frena el doble toque antes de que `saving` llegue a renderizarse.
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  // Con un solo grupo, se elige solo.
  useEffect(() => {
    if (!groupId && groups.length === 1) setGroupId(groups[0]!.id);
  }, [groups, groupId]);

  // Al elegir grupo: juegos del grupo y jugadores (vos marcado por defecto).
  // Solo cuando cambia el grupo elegido: una recarga de la lista no borra el formulario.
  const initializedGroup = useRef<string | null>(null);
  useEffect(() => {
    if (!group) return;
    const isNewGroup = initializedGroup.current !== group.id;
    if (isNewGroup) {
      const previousGroup = initializedGroup.current;
      initializedGroup.current = group.id;
      // El juego elegido era de otro grupo: se vuelve a elegir (salvo el que vino por parámetro).
      if (previousGroup !== null) setGameId(null);
      setGames(null);
      setGamesError(null);
      const requestedGroup = group.id;
      // Sin conexión se usan los juegos guardados la última vez que se abrió el grupo.
      fetchWithCache(`groupGames:${requestedGroup}`, async () => (await api.groups.listGames(requestedGroup)).games)
        .then((list) => {
          if (initializedGroup.current === requestedGroup) setGames(list);
        })
        .catch((e: unknown) => {
          if (initializedGroup.current === requestedGroup) {
            setGamesError(e instanceof Error ? e.message : 'No se pudieron cargar los juegos.');
          }
        });
    }
    // Jugadores: al cambiar de grupo se arma de cero; en una recarga solo se suman los nuevos.
    setPlayers((prev) => {
      const next: Record<string, PlayerDraft> = isNewGroup ? {} : { ...prev };
      for (const m of group.members) {
        if (m.archived || next[m.user.id]) continue;
        next[m.user.id] = { selected: m.user.id === profile?.id, score: '', isWinner: false };
      }
      return next;
    });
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
    if (savingRef.current) return;
    if (!group) return setError('Elegí el grupo.');
    if (!gameId || !selectedGameName) return setError('Elegí el juego.');
    if (selectedPlayers.length === 0) return setError('Marcá al menos un jugador.');
    const durationText = duration.trim();
    if (durationText && !POSITIVE_INTEGER_RE.test(durationText)) {
      return setError('La duración va en minutos enteros.');
    }
    const minutes = durationText ? Number.parseInt(durationText, 10) : null;
    if (minutes !== null && (minutes <= 0 || minutes > 1440)) {
      return setError('La duración tiene que estar entre 1 y 1440 minutos.');
    }
    const badScore = selectedPlayers.find(([, p]) => p.score.trim() && !INTEGER_RE.test(p.score.trim()));
    if (badScore) return setError('Los puntos tienen que ser números enteros.');
    const parsedPlayers = selectedPlayers.map(([userId, p]) => ({
      userId,
      score: p.score.trim() ? Number.parseInt(p.score.trim(), 10) : null,
      isWinner: p.isWinner,
    }));

    const names = new Map(group.members.map((m) => [m.user.id, m.user.displayName]));
    const thumbnailUrl =
      games?.find((g) => g.id === gameId)?.thumbnailUrl ??
      library.items?.find((i) => i.gameId === gameId)?.game.thumbnailUrl ??
      null;

    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      // El id se genera acá: si se reintenta sin conexión, el backend no la duplica.
      const result = await runOrQueue({
        kind: 'playLog.create',
        input: {
          id: randomUUID(),
          groupId: group.id,
          gameId,
          playedAt: dateForOffset(daysAgo).toISOString(),
          durationMinutes: minutes,
          notes: notes.trim() || null,
          players: parsedPlayers,
        },
        preview: {
          gameName: selectedGameName,
          thumbnailUrl,
          groupName: group.name,
          players: parsedPlayers.map((p) => ({
            displayName: names.get(p.userId) ?? 'Jugador',
            score: p.score,
            isWinner: p.isWinner,
          })),
        },
      });
      if (result === 'queued') {
        Alert.alert('Partida guardada', 'Quedó guardada en el celu y se manda sola cuando vuelva la conexión.');
      }
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar la partida.');
      savingRef.current = false;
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
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cambiar juego"
                  hitSlop={12}
                  onPress={() => setGameId(null)}
                >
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
                    accessibilityLabel={m.user.displayName}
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
                        style={[styles.score, { borderColor: c.border, color: c.text, backgroundColor: c.surface }]}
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
