import type { ApiSessionListItem } from '@aquejugamos/shared/api-types';
import { router } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/card';
import { OfflineBanner } from '@/components/offline-banner';
import { ErrorBanner, LoadingState, MessageState } from '@/components/states';
import { api } from '@/lib/api';
import { formatDateTime, SESSION_STATUS_LABEL } from '@/lib/format';
import { usePalette } from '@/lib/theme';
import { useRemoteData } from '@/lib/useRemoteData';

/**
 * Próximas juntadas: las que no terminaron ni se cancelaron y son de hoy en
 * adelante, de la más cercana a la más lejana.
 */
function upcoming(sessions: ApiSessionListItem[]): ApiSessionListItem[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return sessions
    .filter((s) => s.status !== 'completed' && s.status !== 'cancelled')
    .filter((s) => new Date(s.scheduledAt) >= startOfToday)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
}

export default function SessionsScreen() {
  const c = usePalette();
  // Se guarda la lista completa: "próximas" se calcula al mostrar, así sirve también otro día sin conexión.
  const { data: all, error, loading, refreshing, refresh } = useRemoteData(
    async () => (await api.sessions.list()).sessions,
    [],
    { cacheKey: 'sessions' },
  );
  const data = all ? upcoming(all) : null;

  if (loading) return <LoadingState />;
  if (error && !data) {
    return <MessageState title="No se pudieron cargar las juntadas" detail={error} actionLabel="Reintentar" onAction={refresh} />;
  }

  return (
    <FlatList
      data={data ?? []}
      keyExtractor={(s) => s.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={styles.header}>
          <OfflineBanner />
          <ErrorBanner message={error} />
        </View>
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.brand} />}
      ListEmptyComponent={
        <MessageState title="No hay juntadas próximas" detail="Las que se armen en tus grupos van a aparecer acá." />
      }
      renderItem={({ item }) => {
        const game = item.acceptedProposals?.[0]?.game.name ?? item.topProposal?.game.name ?? null;
        return (
          <Card onPress={() => router.push({ pathname: '/juntada/[id]', params: { id: item.id } })}>
            <Text style={[styles.meta, { color: c.accent }]}>
              {SESSION_STATUS_LABEL[item.status] ?? item.status} · {item.groupName}
            </Text>
            <Text style={[styles.title, { color: c.text }]}>{item.title}</Text>
            <Text style={{ color: c.muted }}>{formatDateTime(item.scheduledAt)}</Text>
            <Text style={{ color: c.muted }}>
              {item.confirmedCount} confirmados{game ? ` · ${game}` : ''}
            </Text>
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12, flexGrow: 1 },
  header: { gap: 8 },
  meta: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  title: { fontSize: 17, fontWeight: '700' },
});
