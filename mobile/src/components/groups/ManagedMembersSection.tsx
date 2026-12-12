import { Archive, ArchiveRestore, Check, ChevronDown, Pencil, Trash2, UserPlus, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { ApiError } from '@/core/api/client';
import { useAppState } from '@/core/context/AppStateContext';
import type { GroupMember } from '@/core/types/domain';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Input } from '@/ui/input';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

const MAX_NAME_LENGTH = 40;

interface ManagedMembersSectionProps {
  groupId: string;
  members: GroupMember[];
  isAdmin: boolean;
  onFeedback: (message: string) => void;
}

/** Badge para perfiles que no usan la app. */
export function NoAccountBadge() {
  return (
    <View className="rounded-full border border-border bg-canvas-deep px-2 py-0.5">
      <Text className="text-[10px] font-bold text-ink-muted">Sin cuenta</Text>
    </View>
  );
}

const inputClass = 'min-h-10 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 text-base';
const iconButtonClass = 'h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface';

/**
 * Miembros sin cuenta del grupo. Cualquier miembro puede agregarlos; solo admins
 * renombran, archivan o eliminan.
 */
export function ManagedMembersSection({ groupId, members, isAdmin, onFeedback }: ManagedMembersSectionProps) {
  const { createManagedMember, updateManagedMember, removeGroupMember } = useAppState();
  const active = members.filter((m) => m.isManaged && !m.archived);
  const archived = members.filter((m) => m.isManaged && m.archived);

  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const run = async (id: string, fn: () => Promise<unknown>, fallback: string) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fallback);
    } finally {
      setBusyId(null);
    }
  };

  const handleAdd = () => {
    const name = newName.trim();
    if (!name) return;
    void run(
      '__new__',
      async () => {
        await createManagedMember(groupId, name);
        setNewName('');
        setAdding(false);
        onFeedback(`Agregaste a "${name}" como miembro sin cuenta.`);
      },
      'No se pudo agregar el miembro.',
    );
  };

  const handleRename = (member: GroupMember) => {
    const name = editName.trim();
    if (!name || name === member.user.displayName) {
      setEditingId(null);
      return;
    }
    void run(
      member.user.id,
      async () => {
        await updateManagedMember(groupId, member.user.id, { displayName: name });
        setEditingId(null);
      },
      'No se pudo renombrar.',
    );
  };

  return (
    <View className="gap-3">
      <View className="gap-2">
        <View>
          <Text className="text-xs font-extrabold uppercase tracking-wider text-ink-subtle">Miembros sin cuenta</Text>
          <Text className="text-[11px] text-ink-subtle">
            Personas que juegan con ustedes pero no usan la app. Se pueden anotar en partidas; no votan ni confirman juntadas.
          </Text>
        </View>
        {!adding ? (
          <Press
            onPress={() => {
              setAdding(true);
              setError(null);
            }}
            className="min-h-9 flex-row items-center gap-1.5 self-start rounded-xl border border-border bg-surface px-3"
          >
            <Icon icon={UserPlus} className="h-3.5 w-3.5 text-ink" />
            <Text className="text-xs font-bold text-ink">Agregar miembro sin cuenta</Text>
          </Press>
        ) : null}
      </View>

      {adding ? (
        <View className="flex-row items-center gap-2">
          <Input
            autoFocus
            value={newName}
            maxLength={MAX_NAME_LENGTH}
            onChangeText={setNewName}
            placeholder="Ej: Abuela Marta"
            accessibilityLabel="Nombre del miembro sin cuenta"
            returnKeyType="done"
            onSubmitEditing={handleAdd}
            className={inputClass}
          />
          <Press
            onPress={handleAdd}
            disabled={!newName.trim() || busyId === '__new__'}
            className={cx('min-h-10 flex-row items-center gap-1.5 rounded-xl bg-fill-forest px-3.5', !newName.trim() && 'opacity-50')}
          >
            {busyId === '__new__' ? <Spinner className="h-3.5 w-3.5 text-white" /> : <Icon icon={Check} className="h-3.5 w-3.5 text-white" />}
            <Text className="text-xs font-bold text-white">Agregar</Text>
          </Press>
          <Press
            onPress={() => {
              setAdding(false);
              setNewName('');
            }}
            accessibilityLabel="Cancelar"
            className={iconButtonClass}
          >
            <Icon icon={X} className="h-3.5 w-3.5 text-ink-subtle" />
          </Press>
        </View>
      ) : null}

      {error ? (
        <Text accessibilityRole="alert" className="text-xs font-semibold text-terracotta-700">
          {error}
        </Text>
      ) : null}

      {active.length > 0 ? (
        <View className="rounded-2xl border border-border bg-canvas/40">
          {active.map((member, index) => {
            const busy = busyId === member.user.id;
            const isEditing = editingId === member.user.id;
            return (
              <View key={member.user.id} className={cx('flex-row flex-wrap items-center justify-between gap-3 p-3.5', index > 0 && 'border-t border-border')}>
                {isEditing ? (
                  <View className="w-full flex-row items-center gap-2">
                    <Input
                      autoFocus
                      value={editName}
                      maxLength={MAX_NAME_LENGTH}
                      onChangeText={setEditName}
                      accessibilityLabel="Nuevo nombre"
                      returnKeyType="done"
                      onSubmitEditing={() => handleRename(member)}
                      className={inputClass}
                    />
                    <Press
                      onPress={() => handleRename(member)}
                      disabled={!editName.trim() || busy}
                      accessibilityLabel="Guardar nombre"
                      className={iconButtonClass}
                    >
                      {busy ? <Spinner className="h-3.5 w-3.5 text-ink-subtle" /> : <Icon icon={Check} className="h-3.5 w-3.5 text-ink-subtle" />}
                    </Press>
                    <Press onPress={() => setEditingId(null)} accessibilityLabel="Cancelar" className={iconButtonClass}>
                      <Icon icon={X} className="h-3.5 w-3.5 text-ink-subtle" />
                    </Press>
                  </View>
                ) : (
                  <>
                    <View className="min-w-0 flex-1 flex-row items-center gap-3">
                      <UserAvatar user={member.user} className="h-10 w-10" textClassName="text-xs" />
                      <View className="min-w-0 flex-1 flex-row items-center gap-2">
                        <Text numberOfLines={1} className="shrink text-sm font-bold text-ink">
                          {member.user.displayName}
                        </Text>
                        <NoAccountBadge />
                      </View>
                    </View>
                    {isAdmin ? (
                      <View className="flex-row items-center gap-1.5">
                        <Press
                          disabled={busy}
                          onPress={() => {
                            setEditingId(member.user.id);
                            setEditName(member.user.displayName);
                            setError(null);
                          }}
                          accessibilityLabel={`Renombrar a ${member.user.displayName}`}
                          className={iconButtonClass}
                        >
                          <Icon icon={Pencil} className="h-3.5 w-3.5 text-ink-subtle" />
                        </Press>
                        <Press
                          disabled={busy}
                          onPress={() =>
                            void run(member.user.id, () => updateManagedMember(groupId, member.user.id, { archived: true }), 'No se pudo archivar.')
                          }
                          accessibilityLabel={`Archivar a ${member.user.displayName}`}
                          accessibilityHint="Se conserva en el historial"
                          className={iconButtonClass}
                        >
                          <Icon icon={Archive} className="h-3.5 w-3.5 text-ink-subtle" />
                        </Press>
                        <Press
                          disabled={busy}
                          onPress={() => void run(member.user.id, () => removeGroupMember(groupId, member.user.id), 'No se pudo eliminar.')}
                          accessibilityLabel={`Eliminar a ${member.user.displayName}`}
                          accessibilityHint="Solo si no tiene partidas"
                          className={iconButtonClass}
                        >
                          {busy ? <Spinner className="h-3.5 w-3.5 text-ink-subtle" /> : <Icon icon={Trash2} className="h-3.5 w-3.5 text-ink-subtle" />}
                        </Press>
                      </View>
                    ) : null}
                  </>
                )}
              </View>
            );
          })}
        </View>
      ) : null}

      {active.length === 0 && !adding ? (
        <View className="rounded-2xl border border-dashed border-border px-4 py-3">
          <Text className="text-xs text-ink-muted">Todavía no hay miembros sin cuenta. También podés agregarlos al registrar una partida.</Text>
        </View>
      ) : null}

      {archived.length > 0 ? (
        <View>
          <Press
            onPress={() => setShowArchived((v) => !v)}
            accessibilityState={{ expanded: showArchived }}
            className="min-h-8 flex-row items-center gap-1 self-start"
          >
            <View style={{ transform: [{ rotate: showArchived ? '180deg' : '0deg' }] }}>
              <Icon icon={ChevronDown} className="h-3.5 w-3.5 text-ink-muted" />
            </View>
            <Text className="text-xs font-bold text-ink-muted">Archivados ({archived.length})</Text>
          </Press>
          {showArchived ? (
            <View className="mt-2 rounded-2xl border border-border bg-canvas/40">
              {archived.map((member, index) => (
                <View key={member.user.id} className={cx('flex-row items-center justify-between gap-3 p-3', index > 0 && 'border-t border-border')}>
                  <Text numberOfLines={1} className="flex-1 text-sm text-ink-muted">
                    {member.user.displayName}
                  </Text>
                  {isAdmin ? (
                    <Press
                      disabled={busyId === member.user.id}
                      accessibilityLabel={`Restaurar a ${member.user.displayName}`}
                      onPress={() =>
                        void run(member.user.id, () => updateManagedMember(groupId, member.user.id, { archived: false }), 'No se pudo restaurar.')
                      }
                      className="min-h-8 flex-row items-center gap-1 rounded-lg border border-border bg-surface px-2.5"
                    >
                      <Icon icon={ArchiveRestore} className="h-3 w-3 text-ink-muted" />
                      <Text className="text-[11px] font-bold text-ink-muted">Restaurar</Text>
                    </Press>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
