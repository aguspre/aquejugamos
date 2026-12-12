import { router } from 'expo-router';
import { Check, ChevronDown, KeyRound, Plus, Settings2, Users } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '@/context/auth';
import { useAppState } from '@/core/context/AppStateContext';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';
import { Sheet } from '../ui/Sheet';

/** Selector del grupo activo del header (en la web es un menú desplegable; acá, una hoja). */
export function GroupSwitcher() {
  const { groups, activeGroup, isBootstrapping, setActiveGroupId } = useAppState();
  const { backendSyncStatus } = useAuth();
  const [open, setOpen] = useState(false);
  const isLoadingGroups = !activeGroup && (isBootstrapping || backendSyncStatus === 'idle' || backendSyncStatus === 'syncing');

  const go = (path: '/grupos' | '/grupos?action=create' | '/grupos?action=join') => {
    setOpen(false);
    router.navigate(path);
  };

  return (
    <>
      <Press
        onPress={() => setOpen(true)}
        hitSlop={6}
        accessibilityLabel={`Grupo activo: ${activeGroup?.name ?? 'ninguno'}. Cambiar de grupo`}
        className="min-h-8 max-w-[190px] flex-row items-center gap-1.5 rounded-full border border-border bg-surface/90 px-2.5 py-1"
      >
        <Icon icon={Users} className="h-3.5 w-3.5 text-forest-600" />
        <Text className="shrink text-xs font-bold text-ink" numberOfLines={1}>
          {activeGroup ? activeGroup.name : isLoadingGroups ? 'Cargando…' : 'Mis grupos'}
        </Text>
        <Icon icon={ChevronDown} className="h-3.5 w-3.5 text-ink-subtle" />
      </Press>

      <Sheet open={open} onClose={() => setOpen(false)} eyebrow="Grupo activo" title={`Tus grupos (${groups.length})`}>
        {groups.length === 0 ? (
          <Text className="text-sm text-ink-muted">Todavía no formás parte de ningún grupo.</Text>
        ) : (
          <View className="gap-0.5">
            {groups.map((group) => {
              const isSelected = group.id === activeGroup?.id;
              const members = group.members.filter((m) => !m.archived).length;
              return (
                <Press
                  key={group.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isSelected }}
                  haptic
                  onPress={() => {
                    setActiveGroupId(group.id);
                    setOpen(false);
                  }}
                  className={cx('min-h-12 flex-row items-center justify-between gap-2 rounded-xl px-2.5 py-2', isSelected && 'bg-forest-50')}
                >
                  <View className="min-w-0 flex-1">
                    <Text className={cx('text-sm font-bold', isSelected ? 'text-forest-900' : 'text-ink')} numberOfLines={1}>
                      {group.name}
                    </Text>
                    <Text className="text-xs text-ink-subtle">
                      {members} {members === 1 ? 'miembro' : 'miembros'} · {group.inviteCode}
                    </Text>
                  </View>
                  {isSelected ? <Icon icon={Check} className="h-4 w-4 text-forest-600" /> : null}
                </Press>
              );
            })}
          </View>
        )}
        <View className="border-t border-border" />
        <View className="gap-0.5">
          <Press onPress={() => go('/grupos?action=create')} className="min-h-11 flex-row items-center gap-2 rounded-xl px-2.5 py-2">
            <Icon icon={Plus} className="h-4 w-4 text-forest-700" />
            <Text className="text-sm font-bold text-forest-700">Crear nuevo grupo</Text>
          </Press>
          <Press onPress={() => go('/grupos?action=join')} className="min-h-11 flex-row items-center gap-2 rounded-xl px-2.5 py-2">
            <Icon icon={KeyRound} className="h-4 w-4 text-ink-muted" />
            <Text className="text-sm font-semibold text-ink">Unirme con código</Text>
          </Press>
          <Press onPress={() => go('/grupos')} className="min-h-11 flex-row items-center gap-2 rounded-xl px-2.5 py-2">
            <Icon icon={Settings2} className="h-4 w-4 text-ink-muted" />
            <Text className="text-sm font-semibold text-ink-muted">Gestionar grupos y miembros</Text>
          </Press>
        </View>
      </Sheet>
    </>
  );
}
