import type { VotingMode } from '@aquejugamos/shared/domain';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { LoadingState, MessageState } from '@/components/states';
import { api } from '@/lib/api';
import { usePalette } from '@/lib/theme';
import { useRemoteData } from '@/lib/useRemoteData';

const VOTING_OPTIONS: { value: VotingMode; label: string; help: string; maxVotes: number }[] = [
  { value: 'multi_vote', label: 'Varios votos', help: 'Cada uno tiene 3 votos para repartir.', maxVotes: 3 },
  { value: 'single_choice', label: 'Un voto', help: 'Cada uno vota un solo juego.', maxVotes: 1 },
  { value: 'ranked_top3', label: 'Top 3', help: 'Cada uno ordena sus 3 favoritos.', maxVotes: 3 },
];

const MAX_DAYS_AHEAD = 120;
const STEP_MINUTES = 30;

/** Próximo sábado a las 20:00 como sugerencia inicial. */
function defaultDate(): Date {
  const d = new Date();
  const daysToSaturday = (6 - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + daysToSaturday);
  d.setHours(20, 0, 0, 0);
  return d;
}

/** Corre la fecha `days` días, o null si queda antes de hoy o pasa el máximo permitido. */
function withDays(d: Date, days: number): Date | null {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const limit = new Date(today);
  limit.setDate(limit.getDate() + MAX_DAYS_AHEAD);
  return next < today || next > limit ? null : next;
}

/** Corre la hora `minutes` minutos, o null si se pasaría al día anterior o siguiente. */
function withMinutes(d: Date, minutes: number): Date | null {
  const next = new Date(d);
  next.setMinutes(next.getMinutes() + minutes);
  return next.getDate() === d.getDate() ? next : null;
}

const DAY_FORMAT = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const TIME_FORMAT = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' });

export default function NewSessionScreen() {
  const c = usePalette();
  const groupsData = useRemoteData(async () => (await api.groups.list()).groups, [], { cacheKey: 'groups' });
  const groups = groupsData.data ?? [];
  const [groupId, setGroupId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [votingMode, setVotingMode] = useState<VotingMode>('multi_vote');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Frena el doble toque en "Crear juntada" antes de que `saving` llegue a renderizarse.
  const savingRef = useRef(false);

  useEffect(() => {
    if (!groupId && groups.length === 1) setGroupId(groups[0]!.id);
  }, [groups, groupId]);

  const shiftDays = (days: number) => setDate((d) => withDays(d, days) ?? d);
  const shiftMinutes = (minutes: number) => setDate((d) => withMinutes(d, minutes) ?? d);

  const submit = async () => {
    if (savingRef.current) return;
    if (!groupId) return setError('Elegí el grupo.');
    if (title.trim().length < 2) return setError('El título tiene que tener al menos 2 letras.');
    if (date.getTime() < Date.now()) return setError('La fecha ya pasó.');
    const option = VOTING_OPTIONS.find((o) => o.value === votingMode)!;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const { session } = await api.sessions.create({
        groupId,
        title: title.trim(),
        scheduledAt: date.toISOString(),
        location: location.trim() || null,
        votingMode,
        maxVotesPerUser: option.maxVotes,
      });
      router.replace({ pathname: '/juntada/[id]', params: { id: session.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la juntada.');
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (groupsData.loading) return <LoadingState />;
  if (groupsData.error && !groupsData.data) {
    return <MessageState title="No se pudieron cargar tus grupos" detail={groupsData.error} actionLabel="Reintentar" onAction={groupsData.refresh} />;
  }
  if (groups.length === 0) {
    return <MessageState title="Necesitás un grupo" detail="Las juntadas se arman dentro de un grupo. Creá uno o sumate desde la web." />;
  }

  const inputStyle = [styles.input, { borderColor: c.border, color: c.text, backgroundColor: c.surface }];
  const stepper = (label: string, onPress: () => void, text: string, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.stepper, { borderColor: c.border, opacity: disabled ? 0.35 : 1 }]}
    >
      <Text style={{ color: c.text, fontSize: 18 }}>{text}</Text>
    </Pressable>
  );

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

      <Card>
        <Text style={[styles.section, { color: c.text }]}>Juntada</Text>
        <TextInput
          accessibilityLabel="Título"
          placeholder="Título (ej.: Sábado de juegos)"
          placeholderTextColor={c.muted}
          maxLength={120}
          value={title}
          onChangeText={setTitle}
          style={inputStyle}
        />
        <TextInput
          accessibilityLabel="Lugar"
          placeholder="Lugar (opcional)"
          placeholderTextColor={c.muted}
          maxLength={200}
          value={location}
          onChangeText={setLocation}
          style={[inputStyle, { marginTop: 8 }]}
        />
      </Card>

      <Card>
        <Text style={[styles.section, { color: c.text }]}>Cuándo</Text>
        <View style={styles.stepRow}>
          {stepper('Día anterior', () => shiftDays(-1), '‹', !withDays(date, -1))}
          <Text style={[styles.stepValue, { color: c.text }]}>{DAY_FORMAT.format(date)}</Text>
          {stepper('Día siguiente', () => shiftDays(1), '›', !withDays(date, 1))}
        </View>
        <View style={styles.stepRow}>
          {stepper('Media hora antes', () => shiftMinutes(-STEP_MINUTES), '−', !withMinutes(date, -STEP_MINUTES))}
          <Text style={[styles.stepValue, { color: c.text }]}>{TIME_FORMAT.format(date)} h</Text>
          {stepper('Media hora después', () => shiftMinutes(STEP_MINUTES), '+', !withMinutes(date, STEP_MINUTES))}
        </View>
      </Card>

      <Card>
        <Text style={[styles.section, { color: c.text }]}>Votación</Text>
        <View style={styles.chips}>
          {VOTING_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} selected={votingMode === o.value} onPress={() => setVotingMode(o.value)} />
          ))}
        </View>
        <Text style={{ color: c.muted, marginTop: 6 }}>
          {VOTING_OPTIONS.find((o) => o.value === votingMode)?.help}
        </Text>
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
          <Text style={{ color: c.brandText, fontWeight: '700', fontSize: 16 }}>Crear juntada</Text>
        )}
      </Pressable>
      <Text style={{ color: c.muted, textAlign: 'center' }}>
        Se avisa a los miembros del grupo que tengan la app.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  section: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  stepper: { borderWidth: 1, borderRadius: 10, width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  stepValue: { fontSize: 16, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  primary: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
});
