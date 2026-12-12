import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  CalendarDays,
  Check,
  Copy,
  KeyRound,
  Library,
  Link2,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  UserMinus,
  Users,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { ManagedMembersSection } from '@/components/groups/ManagedMembersSection';
import { Page } from '@/components/layout/Page';
import { ErrorNotice, SuccessNotice } from '@/components/ui/Notice';
import { OwnerAvatarStack } from '@/components/ui/OwnerAvatarStack';
import { PageLoadingSkeleton } from '@/components/ui/PageLoadingSkeleton';
import { Sheet } from '@/components/ui/Sheet';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { ApiError } from '@/core/api/client';
import { useAppState } from '@/core/context/AppStateContext';
import { WEB_URL } from '@/lib/config';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

function Metric({ icon, label, value, valueClass }: { icon: typeof Users; label: string; value: number; valueClass: string }) {
  return (
    <View className="flex-1 rounded-2xl border border-border bg-canvas/70 p-3">
      <View className="flex-row items-center gap-1">
        <Icon icon={icon} className="h-3.5 w-3.5 text-ink-subtle" />
        <Text className="text-[11px] font-bold text-ink-subtle">{label}</Text>
      </View>
      <Text className={cx('mt-1 text-xl font-extrabold', valueClass)}>{value}</Text>
    </View>
  );
}

export function GroupsScreen() {
  const {
    currentUser,
    isBootstrapping,
    groups,
    activeGroupId,
    setActiveGroupId,
    sessions,
    createGroup,
    joinGroupByCode,
    regenerateInviteCode,
    toggleMemberRole,
    removeGroupMember,
    getUserOwnedGameCount,
    getGroupGameCount,
    refreshAll,
  } = useAppState();
  const params = useLocalSearchParams<{ action?: string; code?: string }>();

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(activeGroupId);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [joinModalOpen, setJoinModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmLeaveGroupId, setConfirmLeaveGroupId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (!selectedGroupId && activeGroupId) setSelectedGroupId(activeGroupId);
  }, [activeGroupId, selectedGroupId]);

  useEffect(() => {
    if (params.action === 'create') {
      setErrorMsg(null);
      setCreateModalOpen(true);
      router.setParams({ action: undefined });
    } else if (params.action === 'join') {
      setErrorMsg(null);
      if (params.code) setJoinCodeInput(params.code.toUpperCase());
      setJoinModalOpen(true);
      router.setParams({ action: undefined, code: undefined });
    }
  }, [params.action, params.code]);

  const selectedGroup = groups.find((g) => g.id === selectedGroupId) ?? groups.find((g) => g.id === activeGroupId) ?? groups[0] ?? null;

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };

  const showToast = (message: string) => {
    setErrorMsg(null);
    setFeedback(message);
    later(() => setFeedback(null), 3500);
  };

  const handleCopy = (type: 'code' | 'link') => {
    if (!selectedGroup) return;
    const text = type === 'code' ? selectedGroup.inviteCode : `${WEB_URL}/join/${selectedGroup.inviteCode}`;
    void Clipboard.setStringAsync(text).catch(() => undefined);
    setCopiedType(type);
    later(() => setCopiedType(null), 2000);
  };

  const handleCreateSubmit = async () => {
    if (newGroupName.trim().length < 2) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await createGroup(newGroupName.trim());
      setSelectedGroupId(created.id);
      setNewGroupName('');
      setCreateModalOpen(false);
      showToast(`¡Grupo "${created.name}" creado! Compartí el código ${created.inviteCode}.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo crear el grupo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinSubmit = async () => {
    if (!joinCodeInput.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const { group, alreadyMember } = await joinGroupByCode(joinCodeInput.trim());
      setSelectedGroupId(group.id);
      setJoinCodeInput('');
      setJoinModalOpen(false);
      showToast(
        alreadyMember ? `Ya eras parte de "${group.name}". Lo activamos para vos.` : `¡Te sumaste a "${group.name}"! Ya podés ver sus juntadas y pool.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Código de invitación inválido.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSafeAction = async (fn: () => Promise<unknown>) => {
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo completar la acción.');
    }
  };

  const myMembership = selectedGroup?.members.find((m) => m.user.id === currentUser.id);
  const isAdmin = myMembership?.role === 'admin';
  const isLastRealMember = selectedGroup?.members.filter((m) => !m.isManaged).length === 1;
  const managedMembersCount = selectedGroup?.members.filter((m) => m.isManaged).length ?? 0;
  const confirmingLeave = isLastRealMember && selectedGroup !== null && confirmLeaveGroupId === selectedGroup.id;

  const leaveSelectedGroup = () => {
    if (!selectedGroup) return;
    const { id, name } = selectedGroup;
    setConfirmLeaveGroupId(null);
    void handleSafeAction(async () => {
      await removeGroupMember(id, currentUser.id);
      showToast(isLastRealMember ? `Saliste y se eliminó el grupo "${name}".` : `Saliste del grupo "${name}".`);
    });
  };
  const groupSessionsCount = selectedGroup ? sessions.filter((s) => s.groupId === selectedGroup.id).length : 0;
  const groupGamesCount = selectedGroup ? getGroupGameCount(selectedGroup.id) : 0;

  return (
    <View className="flex-1 bg-canvas">
      <Page
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void refreshAll().finally(() => setRefreshing(false));
        }}
      >
        <View className="gap-4">
          <View className="gap-1">
            <Text className="text-xs font-bold text-forest-600">Mesas habituales</Text>
            <Text accessibilityRole="header" className="font-display text-3xl font-semibold tracking-tight text-ink">
              Mis Grupos
            </Text>
            <Text className="text-sm text-ink-muted">
              Armá tus grupos de juego, compartí el código de invitación por WhatsApp y cambiá de grupo activo cuando quieras.
            </Text>
          </View>
          <View className="flex-row flex-wrap items-center gap-2.5">
            <Press
              onPress={() => {
                setErrorMsg(null);
                setJoinModalOpen(true);
              }}
              className="min-h-11 flex-row items-center gap-2 rounded-xl border border-border bg-surface px-4"
            >
              <Icon icon={KeyRound} className="h-4 w-4 text-forest-600" />
              <Text className="text-sm font-bold text-ink">Unirme con código</Text>
            </Press>
            <Press
              onPress={() => {
                setErrorMsg(null);
                setCreateModalOpen(true);
              }}
              className="min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-4 shadow-xs"
            >
              <Icon icon={Plus} className="h-4.5 w-4.5 text-white" />
              <Text className="text-sm font-bold text-white">Crear grupo</Text>
            </Press>
          </View>
        </View>

        {feedback ? <SuccessNotice message={feedback} /> : null}
        {errorMsg && !createModalOpen && !joinModalOpen ? <ErrorNotice message={errorMsg} onDismiss={() => setErrorMsg(null)} /> : null}

        {isBootstrapping ? (
          <PageLoadingSkeleton variant="groups" />
        ) : !selectedGroup ? (
          <View className="items-center gap-4 rounded-3xl border border-dashed border-border-strong bg-surface/80 px-6 py-14">
            <View className="h-12 w-12 items-center justify-center rounded-2xl bg-forest-50">
              <Icon icon={Users} className="h-6 w-6 text-forest-700" />
            </View>
            <View className="gap-1">
              <Text className="text-center font-display text-2xl font-semibold text-ink">Todavía no estás en ningún grupo</Text>
              <Text className="text-center text-sm text-ink-muted">
                Creá tu primer grupo para invitar amigos con un código y cruzar sus ludotecas de BGG en cada juntada.
              </Text>
            </View>
            <View className="flex-row flex-wrap justify-center gap-2.5 pt-1">
              <Press onPress={() => setCreateModalOpen(true)} className="min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-5">
                <Icon icon={Plus} className="h-4 w-4 text-white" />
                <Text className="text-sm font-bold text-white">Crear mi primer grupo</Text>
              </Press>
              <Press onPress={() => setJoinModalOpen(true)} className="min-h-11 flex-row items-center gap-2 rounded-xl border border-border bg-surface px-4">
                <Icon icon={KeyRound} className="h-4 w-4 text-ink" />
                <Text className="text-sm font-bold text-ink">Tengo un código</Text>
              </Press>
            </View>
          </View>
        ) : (
          <View className="gap-5">
            <View accessibilityLabel="Lista de tus grupos" className="gap-3">
              <Text className="text-xs font-bold text-ink-subtle">Tus grupos ({groups.length})</Text>
              <View className="gap-2.5">
                {groups.map((group) => {
                  const isSelected = group.id === selectedGroup.id;
                  const isActive = group.id === activeGroupId;
                  const gamesCount = getGroupGameCount(group.id);
                  const realMembers = group.members.filter((m) => !m.isManaged);
                  const managedCount = group.members.filter((m) => m.isManaged && !m.archived).length;
                  const myRole = group.members.find((m) => m.user.id === currentUser.id)?.role;
                  return (
                    <Press
                      key={group.id}
                      haptic
                      onPress={() => setSelectedGroupId(group.id)}
                      accessibilityState={{ selected: isSelected }}
                      className={cx('rounded-2xl border p-4', isSelected ? 'border-forest-600 bg-surface shadow-md' : 'border-border bg-surface/80')}
                    >
                      <View className="flex-row items-start justify-between gap-2">
                        <View className="min-w-0 flex-1">
                          <View className="mb-1 flex-row flex-wrap items-center gap-1.5">
                            {isActive ? (
                              <View className="rounded-full bg-fill-forest px-2 py-0.5">
                                <Text className="text-[10px] font-bold text-white">Grupo activo</Text>
                              </View>
                            ) : null}
                            {myRole === 'admin' ? (
                              <View className="rounded-full border border-ochre-100 bg-ochre-50 px-2 py-0.5">
                                <Text className="text-[10px] font-bold text-ochre-700">Admin</Text>
                              </View>
                            ) : null}
                          </View>
                          <Text numberOfLines={1} className="font-display text-lg font-semibold text-ink">
                            {group.name}
                          </Text>
                        </View>
                        <View className="rounded-lg border border-border bg-canvas px-2 py-1">
                          <Text className="text-[11px] font-bold text-ink-muted">{group.inviteCode}</Text>
                        </View>
                      </View>
                      <View className="mt-3 flex-row items-center justify-between gap-3">
                        <OwnerAvatarStack owners={group.members.filter((m) => !m.archived).map((m) => m.user)} maxVisible={4} showNames={false} />
                        <Text className="shrink text-right text-xs font-semibold text-ink-muted">
                          {realMembers.length} {realMembers.length === 1 ? 'miembro' : 'miembros'}
                          {managedCount > 0 ? ` + ${managedCount} sin cuenta` : ''} · {gamesCount} juegos
                        </Text>
                      </View>
                    </Press>
                  );
                })}
              </View>
            </View>

            <View className="gap-6 rounded-3xl border border-border bg-surface p-5 shadow-sm">
              <View className="gap-3">
                <View>
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Text className="text-xs font-bold text-forest-600">Gestión del grupo</Text>
                    {selectedGroup.id === activeGroupId ? (
                      <View className="flex-row items-center gap-1 rounded-full border border-forest-200 bg-forest-50 px-2.5 py-0.5">
                        <Icon icon={Check} className="h-3 w-3 text-forest-700" />
                        <Text className="text-[11px] font-bold text-forest-700">Activo en la app</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text className="mt-1 font-display text-2xl font-semibold text-ink">{selectedGroup.name}</Text>
                </View>
                {selectedGroup.id !== activeGroupId ? (
                  <Press
                    haptic
                    onPress={() => {
                      setActiveGroupId(selectedGroup.id);
                      showToast(`Cambiaste el grupo activo a "${selectedGroup.name}".`);
                    }}
                    className="min-h-10 flex-row items-center gap-1.5 self-start rounded-xl bg-fill-forest px-4"
                  >
                    <Icon icon={Check} className="h-3.5 w-3.5 text-white" />
                    <Text className="text-xs font-bold text-white">Activar este grupo</Text>
                  </Press>
                ) : (
                  <Press
                    onPress={() => router.navigate('/')}
                    className="min-h-10 flex-row items-center gap-1.5 self-start rounded-xl border border-border bg-canvas px-3.5"
                  >
                    <Icon icon={CalendarDays} className="h-3.5 w-3.5 text-forest-600" />
                    <Text className="text-xs font-bold text-ink">Ver sus juntadas</Text>
                  </Press>
                )}
              </View>

              <View className="flex-row gap-2.5">
                <Metric icon={Users} label="Miembros" value={selectedGroup.members.filter((m) => !m.isManaged).length} valueClass="text-ink" />
                <Metric icon={Library} label="Ludoteca" value={groupGamesCount} valueClass="text-forest-700" />
                <Metric icon={CalendarDays} label="Juntadas" value={groupSessionsCount} valueClass="text-terracotta-600" />
              </View>

              <View className="gap-3 rounded-2xl border border-forest-200 bg-forest-50/60 p-4">
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1">
                    <Text className="text-xs font-bold text-forest-900">Invitar amigos al grupo</Text>
                    <Text className="text-xs text-forest-700">Quien ingrese con este código suma automáticamente su ludoteca de BGG al grupo.</Text>
                  </View>
                  {isAdmin ? (
                    <Press
                      onPress={() =>
                        void handleSafeAction(async () => {
                          const nextCode = await regenerateInviteCode(selectedGroup.id);
                          showToast(`Código actualizado a ${nextCode}.`);
                        })
                      }
                      className="min-h-8 flex-row items-center gap-1 rounded-lg px-2 py-1"
                    >
                      <Icon icon={RefreshCw} className="h-3 w-3 text-forest-700" />
                      <Text className="text-[11px] font-bold text-forest-700">Regenerar</Text>
                    </Press>
                  ) : null}
                </View>
                <View className="gap-2.5">
                  <View className="rounded-xl border border-forest-200 bg-surface px-4 py-2.5">
                    <Text selectable className="font-mono text-base font-extrabold tracking-widest text-forest-900">
                      {selectedGroup.inviteCode}
                    </Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <Press
                      onPress={() => handleCopy('code')}
                      className="min-h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-forest-200 bg-surface px-3.5"
                    >
                      <Icon icon={copiedType === 'code' ? Check : Copy} className="h-3.5 w-3.5 text-forest-800" />
                      <Text className="text-xs font-bold text-forest-800">{copiedType === 'code' ? 'Copiado' : 'Código'}</Text>
                    </Press>
                    <Press
                      onPress={() => handleCopy('link')}
                      className="min-h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-fill-forest px-3.5"
                    >
                      <Icon icon={copiedType === 'link' ? Check : Link2} className="h-3.5 w-3.5 text-white" />
                      <Text className="text-xs font-bold text-white">{copiedType === 'link' ? 'Link copiado' : 'Copiar link'}</Text>
                    </Press>
                  </View>
                </View>
              </View>

              <View className="gap-3">
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs font-bold text-ink-subtle">Miembros y aporte a la ludoteca</Text>
                  <Text className="text-[11px] text-ink-subtle">{isAdmin ? 'Podés gestionar roles' : 'Vista de miembro'}</Text>
                </View>
                <View className="rounded-2xl border border-border bg-canvas/40">
                  {selectedGroup.members
                    .filter((m) => !m.isManaged)
                    .map((member, index) => {
                      const isMe = member.user.id === currentUser.id;
                      const ownedCount = getUserOwnedGameCount(member.user.id);
                      return (
                        <View
                          key={member.user.id}
                          className={cx('flex-row flex-wrap items-center justify-between gap-3 p-3.5', index > 0 && 'border-t border-border')}
                        >
                          <View className="min-w-0 flex-1 flex-row items-center gap-3">
                            <UserAvatar user={member.user} className="h-10 w-10" textClassName="text-xs" />
                            <View className="min-w-0 flex-1">
                              <View className="flex-row flex-wrap items-center gap-2">
                                <Text numberOfLines={1} className="shrink text-sm font-bold text-ink">
                                  {member.user.displayName}
                                  {isMe ? <Text className="text-xs font-medium text-ink-subtle"> (vos)</Text> : null}
                                </Text>
                                <View
                                  className={cx(
                                    'flex-row items-center gap-1 rounded-full px-2 py-0.5',
                                    member.role === 'admin' ? 'border border-ochre-100 bg-ochre-50' : 'bg-canvas-deep',
                                  )}
                                >
                                  <Icon
                                    icon={member.role === 'admin' ? ShieldCheck : Shield}
                                    className={cx('h-3 w-3', member.role === 'admin' ? 'text-ochre-700' : 'text-ink-muted')}
                                  />
                                  <Text className={cx('text-[10px] font-bold', member.role === 'admin' ? 'text-ochre-700' : 'text-ink-muted')}>
                                    {member.role === 'admin' ? 'Admin' : 'Miembro'}
                                  </Text>
                                </View>
                              </View>
                              <Text className="text-xs text-ink-subtle">
                                {member.user.bggUsername ? `@${member.user.bggUsername} · ` : ''}Aporta{' '}
                                <Text className="text-xs font-bold text-ink-muted">{ownedCount}</Text> juegos
                              </Text>
                            </View>
                          </View>
                          <View className="flex-row items-center gap-1.5">
                            {isAdmin && !isMe ? (
                              <>
                                <Press
                                  onPress={() => void handleSafeAction(() => toggleMemberRole(selectedGroup.id, member.user.id))}
                                  className="min-h-9 justify-center rounded-lg border border-border bg-surface px-2.5"
                                >
                                  <Text className="text-[11px] font-bold text-ink-muted">{member.role === 'admin' ? 'Quitar admin' : 'Hacer admin'}</Text>
                                </Press>
                                <Press
                                  onPress={() => void handleSafeAction(() => removeGroupMember(selectedGroup.id, member.user.id))}
                                  accessibilityLabel={`Quitar a ${member.user.displayName}`}
                                  className="h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface"
                                >
                                  <Icon icon={UserMinus} className="h-3.5 w-3.5 text-ink-subtle" />
                                </Press>
                              </>
                            ) : null}
                            {isMe ? (
                              <Press
                                onPress={() => (isLastRealMember ? setConfirmLeaveGroupId(selectedGroup.id) : leaveSelectedGroup())}
                                accessibilityState={isLastRealMember ? { expanded: confirmingLeave } : undefined}
                                className="min-h-9 flex-row items-center gap-1 rounded-lg border border-border bg-surface px-2.5"
                              >
                                <Icon icon={LogOut} className="h-3 w-3 text-terracotta-600" />
                                <Text className="text-[11px] font-bold text-terracotta-600">Salir</Text>
                              </Press>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                </View>

                {confirmingLeave ? (
                  <View accessibilityRole="alert" className="gap-3 rounded-2xl border border-terracotta-200 bg-terracotta-50 p-4">
                    <View className="flex-row items-start gap-2">
                      <Icon icon={AlertCircle} className="mt-0.5 h-4 w-4 text-terracotta-600" />
                      <View className="flex-1 gap-1">
                        <Text className="text-xs font-bold text-terracotta-700">
                          Sos la última persona con cuenta en "{selectedGroup.name}". Si salís, el grupo se elimina.
                        </Text>
                        <Text className="text-xs text-terracotta-700">
                          {managedMembersCount > 0
                            ? `También se borran sus ${managedMembersCount} ${managedMembersCount === 1 ? 'miembro sin cuenta' : 'miembros sin cuenta'}. Las partidas en las que participaste quedan en tu historial como personales, pero sin esos jugadores (ni sus puntajes o victorias). Las juntadas recurrentes del grupo dejan de repetirse.`
                            : 'Las partidas en las que participaste quedan en tu historial como personales. Las juntadas recurrentes del grupo dejan de repetirse.'}
                        </Text>
                      </View>
                    </View>
                    <View className="flex-row flex-wrap justify-end gap-2">
                      <Press onPress={() => setConfirmLeaveGroupId(null)} className="min-h-9 justify-center rounded-xl border border-border bg-surface px-3.5">
                        <Text className="text-xs font-bold text-ink">Cancelar</Text>
                      </Press>
                      <Press onPress={leaveSelectedGroup} className="min-h-9 flex-row items-center gap-1.5 rounded-xl bg-fill-terracotta px-3.5">
                        <Icon icon={LogOut} className="h-3.5 w-3.5 text-white" />
                        <Text className="text-xs font-bold text-white">Salir y eliminar el grupo</Text>
                      </Press>
                    </View>
                  </View>
                ) : null}
              </View>

              <ManagedMembersSection
                key={selectedGroup.id}
                groupId={selectedGroup.id}
                members={selectedGroup.members}
                isAdmin={isAdmin}
                onFeedback={showToast}
              />
            </View>
          </View>
        )}
      </Page>

      <Sheet open={createModalOpen} onClose={() => setCreateModalOpen(false)} locked={submitting} eyebrow="Nuevo espacio compartido" title="Crear grupo de juegos">
        {errorMsg ? <ErrorNotice message={errorMsg} /> : null}
        <View className="gap-1.5">
          <Text className="text-xs font-bold text-ink-muted">Nombre del grupo</Text>
          <Input
            value={newGroupName}
            onChangeText={setNewGroupName}
            placeholder="Ej. Los Meeples del Viernes"
            autoFocus
            maxLength={80}
            returnKeyType="done"
            onSubmitEditing={() => void handleCreateSubmit()}
            className="min-h-11 rounded-xl border border-border bg-canvas/70 px-3.5 text-sm"
          />
          <Text className="text-xs text-ink-subtle">Generaremos un código único y un link de invitación apenas lo crees.</Text>
        </View>
        <View className="flex-row items-center justify-end gap-2 pt-2">
          <Press onPress={() => setCreateModalOpen(false)} className="min-h-10 justify-center rounded-xl border border-border px-4">
            <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
          </Press>
          <Press
            onPress={() => void handleCreateSubmit()}
            disabled={submitting || newGroupName.trim().length < 2}
            className="min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-4"
          >
            {submitting ? <Spinner className="h-3.5 w-3.5 text-white" /> : null}
            <Text className="text-xs font-bold text-white">Crear grupo</Text>
          </Press>
        </View>
      </Sheet>

      <Sheet open={joinModalOpen} onClose={() => setJoinModalOpen(false)} locked={submitting} eyebrow="Invitación" title="Unirme con código">
        {errorMsg ? <ErrorNotice message={errorMsg} /> : null}
        <View className="gap-2">
          <Text className="text-xs font-bold text-ink-muted">Código del grupo</Text>
          <Input
            value={joinCodeInput}
            onChangeText={(v) => setJoinCodeInput(v.toUpperCase())}
            placeholder="Ej. MEEPLE-7K4Q"
            autoFocus
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={32}
            returnKeyType="go"
            onSubmitEditing={() => void handleJoinSubmit()}
            className="min-h-11 rounded-xl border border-border bg-canvas/70 px-3.5 font-mono text-base font-bold tracking-wider"
          />
        </View>
        <View className="flex-row items-center justify-end gap-2 pt-2">
          <Press onPress={() => setJoinModalOpen(false)} className="min-h-10 justify-center rounded-xl border border-border px-4">
            <Text className="text-xs font-semibold text-ink-muted">Cancelar</Text>
          </Press>
          <Press
            onPress={() => void handleJoinSubmit()}
            disabled={submitting || !joinCodeInput.trim()}
            className="min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-4"
          >
            {submitting ? <Spinner className="h-3.5 w-3.5 text-white" /> : null}
            <Text className="text-xs font-bold text-white">Unirme al grupo</Text>
          </Press>
        </View>
      </Sheet>
    </View>
  );
}
