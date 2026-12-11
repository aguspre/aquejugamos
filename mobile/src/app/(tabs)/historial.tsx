import { FlatList, RefreshControl, StyleSheet, Text } from 'react-native';
import { Card } from '@/components/card';
import { ErrorBanner, LoadingState, MessageState } from '@/components/states';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { usePalette } from '@/lib/theme';
import { useRemoteData } from '@/lib/useRemoteData';

export default function HistoryScreen() {
  const c = usePalette();
  const { data, error, loading, refreshing, refresh } = useRemoteData(
    async () => (await api.playLogs.list({ limit: 50 })).playLogs,
  );

  if (loading) return <LoadingState />;
  if (error && !data) {
    return <MessageState title="No se pudo cargar el historial" detail={error} actionLabel="Reintentar" onAction={refresh} />;
  }

  return (
    <FlatList
      data={data ?? []}
      keyExtractor={(p) => p.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={error ? <ErrorBanner message={error} /> : undefined}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.brand} />}
      ListEmptyComponent={<MessageState title="Todavía no hay partidas registradas" />}
      renderItem={({ item }) => {
        const winners = item.players.filter((p) => p.isWinner).map((p) => p.user.displayName);
        return (
          <Card>
            <Text style={[styles.title, { color: c.text }]}>{item.game.name}</Text>
            <Text style={{ color: c.muted }}>
              {formatDate(item.playedAt)}
              {item.groupName ? ` · ${item.groupName}` : ''}
            </Text>
            <Text style={{ color: c.muted }}>
              {item.players.map((p) => p.user.displayName).join(', ')}
            </Text>
            {winners.length > 0 ? (
              <Text style={{ color: c.brand, fontWeight: '600' }}>Ganó: {winners.join(', ')}</Text>
            ) : null}
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12, flexGrow: 1 },
  title: { fontSize: 17, fontWeight: '700' },
});
