import { Stack, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text } from 'react-native';
import { Card } from '@/components/card';
import { ErrorBanner, LoadingState, MessageState } from '@/components/states';
import { api } from '@/lib/api';
import { formatDateTime, SESSION_STATUS_LABEL } from '@/lib/format';
import { usePalette } from '@/lib/theme';
import { useRemoteData } from '@/lib/useRemoteData';

const RSVP_LABEL: Record<string, string> = { going: 'Va', maybe: 'Tal vez', not_going: 'No va' };

export default function SessionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const { data: session, error, loading, refreshing, refresh } = useRemoteData(
    async () => (await api.sessions.getDetail(id)).session,
    [id],
  );

  if (loading) return <LoadingState />;
  if (!session) {
    return <MessageState title="No se pudo cargar la juntada" detail={error ?? undefined} actionLabel="Reintentar" onAction={refresh} />;
  }

  const accepted = session.proposals.filter((p) => p.status === 'accepted');
  const proposals = [...session.proposals].sort((a, b) => b.voteCount - a.voteCount);

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.brand} />}
    >
      <Stack.Screen options={{ title: session.title }} />
      <ErrorBanner message={error} />
      <Card>
        <Text style={[styles.meta, { color: c.accent }]}>
          {SESSION_STATUS_LABEL[session.status] ?? session.status} · {session.groupName}
        </Text>
        <Text style={[styles.title, { color: c.text }]}>{session.title}</Text>
        <Text style={{ color: c.muted }}>{formatDateTime(session.scheduledAt)}</Text>
        {session.location ? <Text style={{ color: c.muted }}>{session.location}</Text> : null}
        <Text style={{ color: c.muted }}>Organiza {session.host.displayName}</Text>
      </Card>

      {accepted.length > 0 ? (
        <Card>
          <Text style={[styles.section, { color: c.text }]}>Se juega</Text>
          {accepted.map((p) => (
            <Text key={p.id} style={{ color: c.brand, fontWeight: '600' }}>
              {p.game.name}
            </Text>
          ))}
        </Card>
      ) : null}

      <Card>
        <Text style={[styles.section, { color: c.text }]}>Propuestas</Text>
        {proposals.length === 0 ? <Text style={{ color: c.muted }}>Todavía no hay propuestas.</Text> : null}
        {proposals.map((p) => (
          <Text key={p.id} style={{ color: c.text }}>
            {p.game.name} · {p.voteCount} {p.voteCount === 1 ? 'voto' : 'votos'}
          </Text>
        ))}
      </Card>

      <Card>
        <Text style={[styles.section, { color: c.text }]}>
          Participantes ({session.confirmedCount} confirmados)
        </Text>
        {session.participants.map((p) => (
          <Text key={p.user.id} style={{ color: c.muted }}>
            {p.user.displayName} · {RSVP_LABEL[p.rsvp] ?? p.rsvp}
          </Text>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  meta: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  title: { fontSize: 20, fontWeight: '800' },
  section: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
});
