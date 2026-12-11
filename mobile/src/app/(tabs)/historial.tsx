import { useEffect } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/card';
import { GameThumb } from '@/components/game-thumb';
import { OfflineBanner } from '@/components/offline-banner';
import { ErrorBanner, LoadingState, MessageState } from '@/components/states';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { onOutboxSynced, useOutbox, type OutboxItem } from '@/lib/offline/outbox';
import { usePalette } from '@/lib/theme';
import { useRemoteData } from '@/lib/useRemoteData';

type PendingPlay = OutboxItem & { op: Extract<OutboxItem['op'], { kind: 'playLog.create' }> };

export default function HistoryScreen() {
  const c = usePalette();
  const { data, error, loading, refreshing, refresh, reload } = useRemoteData(
    async () => (await api.playLogs.list({ limit: 50 })).playLogs,
    [],
    { cacheKey: 'playLogs' },
  );
  const { items } = useOutbox();
  const pending = items.filter((i): i is PendingPlay => i.op.kind === 'playLog.create');

  // Cuando se manda una partida que estaba pendiente, se recarga para verla como las demás.
  useEffect(
    () =>
      onOutboxSynced((ops) => {
        if (ops.some((op) => op.kind === 'playLog.create')) void reload();
      }),
    [reload],
  );

  if (loading && pending.length === 0) return <LoadingState />;
  if (error && !data && pending.length === 0) {
    return <MessageState title="No se pudo cargar el historial" detail={error} actionLabel="Reintentar" onAction={refresh} />;
  }

  return (
    <FlatList
      data={data ?? []}
      keyExtractor={(p) => p.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={styles.header}>
          <OfflineBanner />
          <ErrorBanner message={error} />
          {pending.map((item) => (
            <PendingPlayCard key={item.id} item={item} />
          ))}
        </View>
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.brand} />}
      ListEmptyComponent={
        pending.length === 0 ? <MessageState title="Todavía no hay partidas registradas" /> : undefined
      }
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

/** Partida registrada sin conexión que todavía no llegó al servidor. */
function PendingPlayCard({ item }: { item: PendingPlay }) {
  const c = usePalette();
  const { preview, input } = item.op;
  const winners = preview.players.filter((p) => p.isWinner).map((p) => p.displayName);
  const failed = item.status === 'failed';
  return (
    <Card>
      <View style={styles.pendingRow}>
        <GameThumb uri={preview.thumbnailUrl} name={preview.gameName} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: c.text }]}>{preview.gameName}</Text>
          <Text style={{ color: failed ? c.danger : c.accent, fontWeight: '600', fontSize: 13 }}>
            {failed ? 'No se pudo enviar (mirá Cuenta)' : 'Pendiente de envío'}
          </Text>
        </View>
      </View>
      <Text style={{ color: c.muted }}>
        {formatDate(input.playedAt)}
        {preview.groupName ? ` · ${preview.groupName}` : ''}
      </Text>
      <Text style={{ color: c.muted }}>{preview.players.map((p) => p.displayName).join(', ')}</Text>
      {winners.length > 0 ? (
        <Text style={{ color: c.brand, fontWeight: '600' }}>Ganó: {winners.join(', ')}</Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12, flexGrow: 1 },
  header: { gap: 12 },
  title: { fontSize: 17, fontWeight: '700' },
  pendingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
