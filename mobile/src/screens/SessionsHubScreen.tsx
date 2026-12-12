import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Crown,
  Link2,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  Vote,
  X,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Page } from '@/components/layout/Page';
import { CancelOrDeleteSessionSheet } from '@/components/sessions/CancelOrDeleteSessionSheet';
import { CreateSessionSheet } from '@/components/sessions/CreateSessionSheet';
import { EditSessionSheet } from '@/components/sessions/EditSessionSheet';
import { OwnerAvatarStack } from '@/components/ui/OwnerAvatarStack';
import { PageLoadingSkeleton } from '@/components/ui/PageLoadingSkeleton';
import { useAuth } from '@/context/auth';
import { useAppState } from '@/core/context/AppStateContext';
import type { GameSession, SessionStatus, VotingMode } from '@/core/types/domain';
import { formatSessionDate } from '@/core/utils/formatDate';
import { getSessionShareUrl, RECURRENCE_LABEL } from '@/core/utils/recurrence';
import { cx, splitTextClasses } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Image } from '@/ui/image';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';

export const SESSION_STATUS_META: Record<SessionStatus, { label: string; className: string }> = {
  planning: { label: 'Planificando', className: 'bg-teal-50 text-teal-700 border-teal-100' },
  voting: { label: 'Votación abierta', className: 'bg-terracotta-50 text-terracotta-700 border-terracotta-100' },
  locked: { label: 'Votación cerrada', className: 'bg-forest-50 text-forest-700 border-forest-200' },
  completed: { label: 'Finalizada', className: 'bg-canvas-subtle text-ink-muted border-border' },
  cancelled: { label: 'Cancelada', className: 'bg-terracotta-50 text-terracotta-700 border-terracotta-200' },
};

export const VOTING_MODE_LABEL: Record<VotingMode, string> = {
  single_choice: 'Voto simple (1)',
  multi_vote: 'Multi-voto',
  ranked_top3: 'Top 3 Rankeado',
};

export function openSession(id: string) {
  router.push({ pathname: '/juntada/[id]', params: { id } });
}

function ScopeButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Press
      onPress={onPress}
      accessibilityState={{ selected: active }}
      className={cx('min-h-9 justify-center rounded-lg px-3', active && 'bg-forest-50')}
    >
      <Text className={cx('text-xs font-bold', active ? 'text-forest-700' : 'text-ink-muted')}>{label}</Text>
    </Press>
  );
}

function Thumb({ src }: { src: string }) {
  return <Image source={{ uri: src }} contentFit="cover" cachePolicy="disk" className="h-11 w-14 shrink-0 rounded-lg bg-canvas-subtle" />;
}

function Badge({ className, textClassName, icon, children }: { className: string; textClassName?: string; icon?: typeof Vote; children: string }) {
  const { box, text } = splitTextClasses(className);
  return (
    <View className={cx('flex-row items-center gap-1 rounded-full border px-2 py-0.5', box)}>
      {icon ? <Icon icon={icon} className={cx('h-3 w-3', text)} /> : null}
      <Text className={cx(text, textClassName ?? 'text-[11px] font-semibold')}>{children}</Text>
    </View>
  );
}

export function SessionsHubScreen() {
  const { isAuthenticated } = useAuth();
  const { currentUser, isBootstrapping, activeGroup, sessions, createSession, updateSession, cancelSession, deleteSession, refreshAll } =
    useAppState();
  const params = useLocalSearchParams<{ notice?: string }>();
  const [createOpen, setCreateOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<GameSession | null>(null);
  const [managingDeleteSession, setManagingDeleteSession] = useState<GameSession | null>(null);
  const [hubNotice, setHubNotice] = useState<string | null>(null);
  const [scope, setScope] = useState<'group' | 'direct' | 'all'>('group');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  useEffect(() => {
    if (params.notice) {
      setHubNotice(params.notice);
      router.setParams({ notice: undefined });
    }
  }, [params.notice]);

  const activeGroupSessionsCount = activeGroup ? sessions.filter((s) => s.groupId === activeGroup.id).length : 0;
  const directSessionsCount = sessions.filter((s) => s.groupId === null).length;
  const effectiveScope =
    scope === 'direct' && directSessionsCount === 0
      ? activeGroup
        ? 'group'
        : 'all'
      : scope === 'group' && !activeGroup
        ? 'all'
        : scope;

  const visibleSessions =
    effectiveScope === 'all'
      ? sessions
      : effectiveScope === 'direct'
        ? sessions.filter((s) => s.groupId === null)
        : sessions.filter((s) => s.groupId === activeGroup!.id);

  const upcoming = visibleSessions.filter((s) => s.status === 'planning' || s.status === 'voting' || s.status === 'locked');
  const past = visibleSessions.filter((s) => s.status === 'completed' || s.status === 'cancelled');

  const handleCopyInvite = (session: GameSession) => {
    void Clipboard.setStringAsync(getSessionShareUrl(session)).catch(() => undefined);
    setCopiedId(session.id);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <View className="flex-1 bg-canvas">
      <Page
        className="gap-8"
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void refreshAll().finally(() => setRefreshing(false));
        }}
      >
        <View className="gap-4">
          <View className="gap-1">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="text-xs font-bold text-forest-600">
                {effectiveScope === 'direct'
                  ? 'Sin grupo (invitación directa)'
                  : effectiveScope === 'group' && activeGroup
                    ? activeGroup.name
                    : 'Todas tus juntadas'}
              </Text>
              {isAuthenticated ? (
                <Press onPress={() => router.navigate('/grupos')} hitSlop={8}>
                  <Text className="text-xs font-semibold text-ink-subtle underline">Gestionar grupos</Text>
                </Press>
              ) : null}
            </View>
            <Text accessibilityRole="header" className="font-display text-3xl font-semibold tracking-tight text-ink">
              Juntadas
            </Text>
            <Text className="text-sm text-ink-muted">
              Confirmá asistencia, cruzá las colecciones de quienes van y votá qué sale a la mesa.
            </Text>
          </View>

          <View className="flex-row flex-wrap items-center gap-2.5">
            {activeGroup || directSessionsCount > 0 ? (
              <View className="flex-row flex-wrap rounded-xl border border-border bg-surface p-0.5">
                {activeGroup ? (
                  <ScopeButton
                    label={`Grupo activo (${activeGroupSessionsCount})`}
                    active={effectiveScope === 'group'}
                    onPress={() => setScope('group')}
                  />
                ) : null}
                {directSessionsCount > 0 ? (
                  <ScopeButton label={`Sin grupo (${directSessionsCount})`} active={effectiveScope === 'direct'} onPress={() => setScope('direct')} />
                ) : null}
                <ScopeButton label={`Todas (${sessions.length})`} active={effectiveScope === 'all'} onPress={() => setScope('all')} />
              </View>
            ) : null}
            <Press
              onPress={() => setCreateOpen(true)}
              className="min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-4 shadow-xs"
            >
              <Icon icon={Plus} className="h-4.5 w-4.5 text-white" />
              <Text className="text-sm font-bold text-white">Nueva juntada</Text>
            </Press>
          </View>
        </View>

        {hubNotice ? (
          <View accessibilityRole="summary" className="flex-row items-center justify-between gap-2 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-3">
            <View className="flex-1 flex-row items-center gap-2">
              <Icon icon={Check} className="h-4 w-4 text-forest-600" />
              <Text className="flex-1 text-xs font-semibold text-forest-700">{hubNotice}</Text>
            </View>
            <Press onPress={() => setHubNotice(null)} accessibilityLabel="Cerrar aviso" className="h-8 w-8 items-center justify-center rounded-lg">
              <Icon icon={X} className="h-4 w-4 text-forest-700" />
            </Press>
          </View>
        ) : null}

        {isBootstrapping ? (
          <PageLoadingSkeleton variant="sessions" />
        ) : upcoming.length === 0 ? (
          <View className="items-center gap-4 rounded-3xl border border-dashed border-border-strong bg-surface/80 px-6 py-14">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-forest-50">
              <Icon icon={CalendarDays} className="h-6 w-6 text-forest-700" />
            </View>
            <View className="gap-1">
              <Text className="text-center font-display text-2xl font-semibold text-ink">Todavía no hay juntadas programadas</Text>
              <Text className="text-center text-sm text-ink-muted">
                Creá una juntada para tu grupo o generá un link directo para que tus amigos confirmen asistencia y voten qué jugar.
              </Text>
            </View>
            <Press onPress={() => setCreateOpen(true)} className="min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-5">
              <Icon icon={Plus} className="h-4 w-4 text-white" />
              <Text className="text-sm font-bold text-white">Crear primera juntada</Text>
            </Press>
          </View>
        ) : (
          <View className="gap-4">
            <Text className="text-xs font-bold text-ink-subtle">Próximas y en votación ({upcoming.length})</Text>
            <View className="gap-4">
              {upcoming.map((session) => {
                const going = session.participants.filter((p) => p.rsvp === 'going');
                const acceptedProposals = session.proposals.filter((p) => p.status === 'accepted');
                const openTopProposal = [...session.proposals.filter((p) => p.status !== 'accepted')].sort(
                  (a, b) => b.score - a.score || b.voteCount - a.voteCount,
                )[0];
                const statusMeta = SESSION_STATUS_META[session.status];
                const statusCls = splitTextClasses(statusMeta.className);
                const canManage = Boolean(isAuthenticated && (session.canManageSession ?? session.host.id === currentUser.id));
                const pts = session.votingMode === 'ranked_top3' ? ' pts' : '';

                return (
                  <View key={session.id} className="gap-4 rounded-2xl border border-border bg-surface p-5 shadow-sm">
                    <View className="gap-3">
                      <View className="gap-2">
                        <View className="flex-row flex-wrap items-center gap-1.5">
                          <View className={cx('flex-row items-center gap-1.5 rounded-full border px-2.5 py-0.5', statusCls.box)}>
                            <Icon icon={session.status === 'voting' ? Vote : Lock} className={cx('h-3.5 w-3.5', statusCls.text)} />
                            <Text className={cx('text-xs font-bold', statusCls.text)}>{statusMeta.label}</Text>
                          </View>
                          <Badge
                            className={
                              session.groupId === null
                                ? 'border-border bg-canvas-subtle text-ink-muted'
                                : 'border-forest-200/80 bg-forest-50/70 text-forest-700'
                            }
                          >
                            {session.groupId === null ? 'Sin grupo' : session.groupName}
                          </Badge>
                          {session.series ? (
                            <Badge
                              icon={Repeat}
                              className={
                                session.series.isActive
                                  ? 'border-teal-100 bg-teal-50 text-teal-700'
                                  : 'border-border bg-canvas-subtle text-ink-muted'
                              }
                            >
                              {`${RECURRENCE_LABEL[session.series.frequency]}${!session.series.isActive ? ' · Pausada' : ''}`}
                            </Badge>
                          ) : null}
                        </View>
                        <Text className="text-[11px] font-semibold text-ink-subtle">
                          {VOTING_MODE_LABEL[session.votingMode]}
                          {session.votingMode === 'multi_vote' ? ` (hasta ${session.maxVotesPerUser})` : ''}
                          {session.maxProposalsPerUser != null
                            ? ` · Máx. ${session.maxProposalsPerUser} ${session.maxProposalsPerUser === 1 ? 'prop.' : 'props.'}/pers.`
                            : ''}
                        </Text>
                      </View>

                      <Press onPress={() => openSession(session.id)} accessibilityRole="link">
                        <Text className="font-display text-xl font-semibold leading-snug text-ink">{session.title}</Text>
                        <View className="mt-2 flex-row flex-wrap items-center gap-x-4 gap-y-1">
                          <View className="flex-row items-center gap-1.5">
                            <Icon icon={CalendarDays} className="h-3.5 w-3.5 text-forest-600" />
                            <Text className="text-xs font-medium text-ink-muted">{formatSessionDate(session.scheduledAt)}</Text>
                          </View>
                          <View className="flex-row items-center gap-1.5">
                            <Icon icon={MapPin} className="h-3.5 w-3.5 text-terracotta-500" />
                            <Text className="text-xs text-ink-muted">{session.location}</Text>
                          </View>
                        </View>
                      </Press>

                      {acceptedProposals.length > 0 ? (
                        <View className="gap-2">
                          <View className="flex-row items-center gap-3 rounded-xl border border-forest-200 bg-forest-50/75 p-2.5">
                            <Thumb src={acceptedProposals[0]!.game.thumbnailUrl} />
                            <View className="min-w-0 flex-1">
                              <View className="flex-row items-center gap-1">
                                <Icon icon={CheckCircle2} className="h-3.5 w-3.5 text-forest-600" />
                                <Text className="text-xs font-bold text-forest-700">
                                  {acceptedProposals.length === 1
                                    ? 'Confirmado para la mesa'
                                    : `Confirmados para la mesa (${acceptedProposals.length})`}
                                </Text>
                              </View>
                              <Text numberOfLines={1} className="text-sm font-bold text-ink">
                                {acceptedProposals.map((p) => p.game.name).join(' · ')}
                              </Text>
                            </View>
                          </View>
                          {session.status !== 'locked' && openTopProposal ? (
                            <View className="flex-row items-center justify-between gap-2 rounded-xl border border-border/80 bg-canvas/70 px-3 py-2">
                              <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
                                <Icon icon={Crown} className="h-3.5 w-3.5 text-ochre-500" />
                                <Text className="text-xs font-semibold text-ochre-700">En votación:</Text>
                                <Text numberOfLines={1} className="flex-1 text-xs font-bold text-ink">
                                  {openTopProposal.game.name}
                                </Text>
                              </View>
                              <Text className="text-xs font-extrabold text-forest-700">
                                {openTopProposal.score}
                                {pts}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      ) : openTopProposal ? (
                        <View className="flex-row items-center gap-3 rounded-xl border border-border/80 bg-canvas/70 p-2.5">
                          <Thumb src={openTopProposal.game.thumbnailUrl} />
                          <View className="min-w-0 flex-1">
                            <View className="flex-row items-center gap-1">
                              <Icon icon={Crown} className="h-3 w-3 text-ochre-500" />
                              <Text className="text-xs font-bold text-ochre-700">
                                {session.status === 'locked' ? 'Elegido para jugar' : 'Liderando'}
                              </Text>
                            </View>
                            <Text numberOfLines={1} className="text-sm font-bold text-ink">
                              {openTopProposal.game.name}
                            </Text>
                          </View>
                          <Text className="pr-1 text-sm font-extrabold text-forest-700">
                            {openTopProposal.score}
                            {pts}
                          </Text>
                        </View>
                      ) : (
                        <View className="rounded-xl border border-dashed border-border-strong bg-canvas/50 px-3.5 py-2.5">
                          <Text className="text-xs text-ink-muted">
                            Todavía no hay juegos propuestos. ¡Entrá a la sala para proponer el primero!
                          </Text>
                        </View>
                      )}
                    </View>

                    <View className="gap-3 border-t border-border/80 pt-3">
                      <OwnerAvatarStack
                        owners={going.map((p) => p.user)}
                        prefix={`${going.length} ${going.length === 1 ? 'confirmado' : 'confirmados'}`}
                        maxVisible={4}
                      />
                      <View className="flex-row flex-wrap items-center justify-end gap-1.5">
                        {canManage ? (
                          <>
                            <Press
                              onPress={() => setEditingSession(session)}
                              accessibilityLabel={`Editar ${session.title}`}
                              className="h-9 w-9 items-center justify-center rounded-lg border border-border bg-canvas"
                            >
                              <Icon icon={Pencil} className="h-3.5 w-3.5 text-ink-muted" />
                            </Press>
                            <Press
                              onPress={() => setManagingDeleteSession(session)}
                              accessibilityLabel={`Cancelar o eliminar ${session.title}`}
                              className="h-9 w-9 items-center justify-center rounded-lg border border-border bg-canvas"
                            >
                              <Icon icon={Trash2} className="h-3.5 w-3.5 text-ink-muted" />
                            </Press>
                          </>
                        ) : null}
                        <Press
                          onPress={() => handleCopyInvite(session)}
                          accessibilityLabel={session.series ? 'Copiar link fijo de la serie recurrente' : 'Copiar link de invitación'}
                          className="min-h-9 flex-row items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5"
                        >
                          {copiedId === session.id ? (
                            <>
                              <Icon icon={Check} className="h-3.5 w-3.5 text-forest-600" />
                              <Text className="text-xs font-semibold text-forest-700">Copiado</Text>
                            </>
                          ) : (
                            <>
                              <Icon icon={Link2} className="h-3.5 w-3.5 text-ink-muted" />
                              <Text className="text-xs font-semibold text-ink-muted">{session.series ? 'Link fijo' : 'Invitar'}</Text>
                            </>
                          )}
                        </Press>
                        <Press
                          onPress={() => openSession(session.id)}
                          className="min-h-9 flex-row items-center gap-1 rounded-lg bg-fill-forest px-3"
                        >
                          <Text className="text-xs font-bold text-white">Abrir sala</Text>
                          <Icon icon={ArrowRight} className="h-3.5 w-3.5 text-white" />
                        </Press>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {past.length > 0 ? (
          <View className="gap-3">
            <Text className="text-xs font-bold text-ink-subtle">Juntadas pasadas ({past.length})</Text>
            <View className="gap-2.5">
              {past.map((session) => {
                const statusMeta = SESSION_STATUS_META[session.status];
                const canManage = Boolean(isAuthenticated && (session.canManageSession ?? session.host.id === currentUser.id));
                return (
                  <View key={session.id} className="flex-row flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface/80 px-4 py-3">
                    <View className="min-w-0 flex-1 gap-0.5">
                      <View className="flex-row flex-wrap items-center gap-2">
                        <Text className="text-sm font-bold text-ink">{session.title}</Text>
                        <Badge className={statusMeta.className} textClassName="text-[10px] font-bold">
                          {statusMeta.label}
                        </Badge>
                        {session.series ? (
                          <Badge icon={Repeat} className="border-teal-100 bg-teal-50 text-teal-700" textClassName="text-[10px] font-semibold">
                            {RECURRENCE_LABEL[session.series.frequency]}
                          </Badge>
                        ) : null}
                      </View>
                      <Text className="text-xs text-ink-subtle">
                        {formatSessionDate(session.scheduledAt)} · {session.location}
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-2">
                      {canManage ? (
                        <Press
                          onPress={() => setManagingDeleteSession(session)}
                          accessibilityLabel={`Eliminar ${session.title}`}
                          className="h-9 w-9 items-center justify-center rounded-lg border border-border bg-canvas"
                        >
                          <Icon icon={Trash2} className="h-3.5 w-3.5 text-ink-muted" />
                        </Press>
                      ) : null}
                      <Press onPress={() => openSession(session.id)} hitSlop={8} className="min-h-9 justify-center">
                        <Text className="text-xs font-bold text-forest-600">Ver resumen</Text>
                      </Press>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </Page>

      <CreateSessionSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={async (input) => {
          const created = await createSession(input);
          openSession(created.id);
        }}
      />
      <EditSessionSheet
        session={editingSession}
        onClose={() => setEditingSession(null)}
        onSave={async (sessionId, input) => {
          const updated = await updateSession(sessionId, input);
          setHubNotice(`Se actualizaron los datos de “${updated.title}”.`);
        }}
      />
      <CancelOrDeleteSessionSheet
        session={managingDeleteSession}
        onClose={() => setManagingDeleteSession(null)}
        onCancelSession={async (target) => {
          await cancelSession(target.id);
          setHubNotice(`Se canceló la juntada “${target.title}”.`);
        }}
        onDeleteSession={async (target) => {
          await deleteSession(target.id);
          setHubNotice(`Se eliminó la juntada “${target.title}”.`);
        }}
      />
    </View>
  );
}
