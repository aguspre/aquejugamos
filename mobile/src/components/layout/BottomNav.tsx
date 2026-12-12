import type { BottomTabBarProps } from 'expo-router/tabs';
import { CalendarDays, History, Library, Users, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppState } from '@/core/context/AppStateContext';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';

const ITEMS: Record<string, { label: string; icon: LucideIcon }> = {
  index: { label: 'Juntadas', icon: CalendarDays },
  ludoteca: { label: 'Ludoteca', icon: Library },
  historial: { label: 'Historial', icon: History },
  grupos: { label: 'Grupos', icon: Users },
};

/** Menú inferior de la web mobile: ícono en una píldora verde cuando está activo. */
export function BottomNav({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { sessions, activeGroup, isBootstrapping } = useAppState();
  const votingCount = isBootstrapping
    ? 0
    : sessions.filter((s) => s.status === 'voting' && (!activeGroup || s.groupId === activeGroup.id || s.groupId === null)).length;

  return (
    <View
      accessibilityRole="tablist"
      className="border-t border-border bg-surface shadow-lg"
      style={{ paddingBottom: Math.max(8, insets.bottom), paddingLeft: Math.max(8, insets.left), paddingRight: Math.max(8, insets.right) }}
    >
      <View className="w-full max-w-md flex-row gap-1 self-center pt-1.5">
        {state.routes.map((route, index) => {
          const item = ITEMS[route.name];
          if (!item) return null;
          const focused = state.index === index;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Press
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={item.label}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              className="min-h-12 flex-1 items-center justify-center gap-0.5 rounded-xl px-1 py-1"
            >
              <View className={cx('relative h-7 w-12 items-center justify-center rounded-full', focused && 'bg-forest-100')}>
                <Icon icon={item.icon} className={cx('h-4.5 w-4.5', focused ? 'text-forest-700' : 'text-ink-subtle')} />
                {route.name === 'index' && votingCount > 0 ? (
                  <View className="absolute right-2.5 top-1 h-2 w-2 rounded-full border-2 border-surface bg-terracotta-500" />
                ) : null}
              </View>
              <Text className={cx('text-[11px] font-semibold', focused ? 'text-forest-700' : 'text-ink-subtle')}>{item.label}</Text>
            </Press>
          );
        })}
      </View>
    </View>
  );
}
