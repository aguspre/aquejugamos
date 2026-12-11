import type { ApiSessionDetail, ApiSessionProposal } from '@aquejugamos/shared/api-types';
import type { RsvpStatus, SessionStatus } from '@aquejugamos/shared/domain';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { GameThumb } from '@/components/game-thumb';
import { ErrorBanner, LoadingState, MessageState } from '@/components/states';
import { useAuth } from '@/context/auth';
import { api } from '@/lib/api';
import { formatDateTime, SESSION_STATUS_LABEL } from '@/lib/format';
import { usePalette } from '@/lib/theme';
import { useRemoteData } from '@/lib/useRemoteData';

const RSVP_LABEL: Record<string, string> = { going: 'Va', maybe: 'Tal vez', not_going: 'No va' };
const RSVP_OPTIONS: { value: RsvpStatus; label: string }[] = [
  { value: 'going', label: 'Voy' },
  { value: 'maybe', label: 'Tal vez' },
  { value: 'not_going', label: 'No voy' },
];

function isOpen(session: ApiSessionDetail): boolean {
  return session.status === 'planning' || session.status === 'voting';
}

function votingHint(session: ApiSessionDetail, hasLockedSingleVote: boolean): string {
  if (hasLockedSingleVote) return 'Tu voto ya quedó en un juego elegido.';
  if (session.votingMode === 'ranked_top3') return 'Elegí tu top 3: tocá 1°, 2° o 3° en cada juego.';
  if (session.votingMode === 'single_choice') return 'Tenés un voto.';
  return `Te quedan ${session.votesRemaining} de ${session.maxVotesPerUser} votos.`;
}

export default function SessionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const { profile } = useAuth();
  const { data: session, error, loading, refreshing, refresh, reload } = useRemoteData(
    async () => (await api.sessions.getDetail(id)).session,
    [id],
    { cacheKey: `session:${id}` },
  );
  const [busy, setBusy] = useState(false);
  // El estado tarda un render en llegar: el ref frena el doble toque en el mismo instante.
  const busyRef = useRef(false);

  /** Corre una acción y recarga el detalle; si el server la rechaza, muestra el motivo en un aviso. */
  const act = async (action: () => Promise<unknown>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
      await reload();
    } catch (e) {
      Alert.alert('No se pudo', e instanceof Error ? e.message : 'No se pudo completar la acción.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  if (loading) return <LoadingState />;
  if (!session) {
    return (
      <MessageState
        title="No se pudo cargar la juntada"
        detail={error ?? undefined}
        actionLabel="Reintentar"
        onAction={refresh}
      />
    );
  }

  const me = session.participants.find((p) => p.user.id === profile?.id);
  const open = isOpen(session);
  const closed = session.status === 'completed' || session.status === 'cancelled';
  const canManage = Boolean(session.canManageSession);
  // Elegir o deshacer un juego vale mientras la juntada no esté cerrada (también confirmada).
  const canAcceptOrRevert = canManage && !closed;
  const accepted = session.proposals.filter((p) => p.status === 'accepted');
  // Mismas reglas que la web: votos y puestos ya usados en juegos elegidos no se pueden mover.
  const lockedRanks = new Set<number>(
    session.lockedRanks ??
      accepted.filter((p) => p.userVoted && p.userRank != null).map((p) => p.userRank!),
  );
  const lockedVotesCount = session.lockedVotesCount ?? accepted.filter((p) => p.userVoted).length;
  const hasLockedSingleVote = session.votingMode === 'single_choice' && lockedVotesCount > 0;
  const reachedProposalLimit = session.proposalsRemaining === 0;
  const proposals = session.proposals
    .filter((p) => p.status !== 'accepted')
    .sort((a, b) => b.score - a.score || b.voteCount - a.voteCount);

  const toggleVote = (p: ApiSessionProposal, rank = 1) =>
    act(() =>
      p.userVoted && (session.votingMode !== 'ranked_top3' || p.userRank === rank)
        ? api.sessions.removeVote(session.id, p.id)
        : api.sessions.castVote(session.id, p.id, rank),
    );

  const changeStatus = (
    status: SessionStatus,
    confirm?: { title: string; message: string; destructive?: boolean },
  ) => {
    const run = () => void act(() => api.sessions.updateStatus(session.id, status));
    if (!confirm) return run();
    Alert.alert(confirm.title, confirm.message, [
      { text: 'Volver', style: 'cancel' },
      { text: 'Sí', style: confirm.destructive ? 'destructive' : 'default', onPress: run },
    ]);
  };

  const removeProposal = (p: ApiSessionProposal) =>
    Alert.alert('Quitar propuesta', `¿Quitás ${p.game.name} de las propuestas?`, [
      { text: 'Volver', style: 'cancel' },
      {
        text: 'Quitar',
        style: 'destructive',
        onPress: () => void act(() => api.sessions.removeProposal(session.id, p.id)),
      },
    ]);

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

      {session.status !== 'cancelled' && session.status !== 'completed' ? (
        <Card>
          <Text style={[styles.section, { color: c.text }]}>¿Vas?</Text>
          <View style={styles.chips}>
            {RSVP_OPTIONS.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                selected={me?.rsvp === o.value}
                disabled={busy}
                onPress={() => {
                  if (me?.rsvp !== o.value) void act(() => api.sessions.updateRsvp(session.id, o.value));
                }}
              />
            ))}
          </View>
        </Card>
      ) : null}

      {accepted.length > 0 ? (
        <Card>
          <Text style={[styles.section, { color: c.text }]}>Se juega</Text>
          {accepted.map((p) => (
            <View key={p.id} style={styles.proposalRow}>
              <GameThumb uri={p.game.thumbnailUrl} name={p.game.name} size={40} />
              <Text style={[styles.gameName, { color: c.brand }]}>{p.game.name}</Text>
              {canAcceptOrRevert ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Volver a abrir ${p.game.name}`}
                  disabled={busy}
                  hitSlop={8}
                  onPress={() => void act(() => api.sessions.updateProposalStatus(session.id, p.id, 'open'))}
                >
                  <Text style={{ color: c.muted }}>Deshacer</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}

      <Card>
        <View style={styles.sectionHeader}>
          <Text style={[styles.section, { color: c.text }]}>Propuestas</Text>
          {open && !reachedProposalLimit ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.push({ pathname: '/proponer/[id]', params: { id: session.id } })}
            >
              <Text style={{ color: c.brand, fontWeight: '700' }}>+ Proponer</Text>
            </Pressable>
          ) : null}
        </View>
        {open && reachedProposalLimit ? (
          <Text style={{ color: c.muted }}>Ya usaste todas tus propuestas.</Text>
        ) : null}
        {open && proposals.length > 0 ? (
          <Text style={{ color: c.muted }}>{votingHint(session, hasLockedSingleVote)}</Text>
        ) : null}
        {proposals.length === 0 ? <Text style={{ color: c.muted }}>Todavía no hay propuestas.</Text> : null}
        {proposals.map((p) => {
          const mine = p.proposedBy.id === profile?.id;
          const cannotAddVote =
            (!p.userVoted && session.votingMode === 'multi_vote' && session.votesRemaining === 0) ||
            hasLockedSingleVote;
          return (
            <View key={p.id} style={[styles.proposal, { borderColor: c.border }]}>
              <View style={styles.proposalRow}>
                <GameThumb uri={p.game.thumbnailUrl} name={p.game.name} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.gameName, { color: c.text }]}>{p.game.name}</Text>
                  <Text style={{ color: c.muted, fontSize: 13 }}>
                    {p.voteCount} {p.voteCount === 1 ? 'voto' : 'votos'} · propuso {p.proposedBy.displayName}
                  </Text>
                  {p.note ? <Text style={{ color: c.muted, fontSize: 13 }}>“{p.note}”</Text> : null}
                </View>
              </View>
              {open || canAcceptOrRevert ? (
                <View style={styles.actions}>
                  {open && session.votingMode === 'ranked_top3'
                    ? [1, 2, 3].map((rank) => {
                        const rankLocked = lockedRanks.has(rank);
                        return (
                          <Chip
                            key={rank}
                            label={`${rank}°`}
                            accessibilityLabel={
                              rankLocked
                                ? `Puesto ${rank} para ${p.game.name}: ya lo usaste en un juego elegido`
                                : `Puesto ${rank} para ${p.game.name}`
                            }
                            selected={p.userVoted && p.userRank === rank}
                            disabled={busy || rankLocked}
                            onPress={() => void toggleVote(p, rank)}
                          />
                        );
                      })
                    : null}
                  {open && session.votingMode !== 'ranked_top3' ? (
                    <Chip
                      label={p.userVoted ? 'Votado ✓' : 'Votar'}
                      accessibilityLabel={`${p.userVoted ? 'Quitar voto a' : 'Votar'} ${p.game.name}`}
                      selected={p.userVoted}
                      disabled={busy || cannotAddVote}
                      onPress={() => void toggleVote(p)}
                    />
                  ) : null}
                  {canAcceptOrRevert ? (
                    <Chip
                      label="Elegir"
                      accessibilityLabel={`Elegir ${p.game.name}`}
                      selected={false}
                      disabled={busy}
                      onPress={() => void act(() => api.sessions.updateProposalStatus(session.id, p.id, 'accepted'))}
                    />
                  ) : null}
                  {open && (mine || canManage) ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Quitar propuesta ${p.game.name}`}
                      disabled={busy}
                      hitSlop={8}
                      onPress={() => removeProposal(p)}
                    >
                      <Text style={{ color: c.danger }}>Quitar</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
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

      {canManage && session.status !== 'completed' ? (
        <Card>
          <Text style={[styles.section, { color: c.text }]}>Organizar</Text>
          <View style={styles.chips}>
            {open ? (
              <Chip
                label="Confirmar juntada"
                selected={false}
                disabled={busy}
                onPress={() =>
                  changeStatus('locked', {
                    title: 'Confirmar juntada',
                    message:
                      accepted.length > 0
                        ? 'Se cierra la votación y se avisa qué se juega.'
                        : 'Todavía no elegiste ningún juego. ¿Cerrás la votación igual?',
                  })
                }
              />
            ) : null}
            {session.status === 'locked' ? (
              <>
                <Chip label="Reabrir votación" selected={false} disabled={busy} onPress={() => changeStatus('voting')} />
                <Chip
                  label="Marcar como terminada"
                  selected={false}
                  disabled={busy}
                  onPress={() =>
                    changeStatus('completed', {
                      title: 'Terminar juntada',
                      message: 'Una juntada terminada ya no se puede cambiar.',
                      destructive: true,
                    })
                  }
                />
              </>
            ) : null}
            {session.status === 'cancelled' ? (
              <Chip label="Reabrir" selected={false} disabled={busy} onPress={() => changeStatus('voting')} />
            ) : null}
            {session.status !== 'cancelled' ? (
              <Chip
                label="Cancelar juntada"
                selected={false}
                disabled={busy}
                onPress={() =>
                  changeStatus('cancelled', {
                    title: 'Cancelar juntada',
                    message: 'Se avisa a quienes iban a ir.',
                    destructive: true,
                  })
                }
              />
            ) : null}
          </View>
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  meta: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  title: { fontSize: 20, fontWeight: '800' },
  section: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  proposal: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, marginTop: 6, gap: 8 },
  proposalRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  gameName: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
