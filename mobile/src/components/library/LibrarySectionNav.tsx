import { router, usePathname } from 'expo-router';
import { Gift, Library, Tag } from 'lucide-react-native';
import { View } from 'react-native';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';

const SECTIONS = [
  { to: '/ludoteca', label: 'Mis juegos', icon: Library },
  { to: '/ludoteca/wishlist', label: 'Wishlist', icon: Gift },
  { to: '/ludoteca/venta', label: 'En venta', icon: Tag },
] as const;

/** Secciones de la ludoteca, como en la web. */
export function LibrarySectionNav() {
  const pathname = usePathname();
  return (
    <View accessibilityRole="tablist" className="flex-row gap-1 rounded-2xl border border-border bg-canvas-subtle p-1">
      {SECTIONS.map(({ to, label, icon }) => {
        const active = to === '/ludoteca' ? pathname === '/ludoteca' : pathname.startsWith(to);
        return (
          <Press
            key={to}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) router.replace(to);
            }}
            className={cx('min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl px-2', active && 'bg-surface shadow-xs')}
          >
            <Icon icon={icon} className={cx('h-4 w-4', active ? 'text-ink' : 'text-ink-muted')} />
            <Text className={cx('shrink text-xs font-bold', active ? 'text-ink' : 'text-ink-muted')} numberOfLines={1}>
              {label}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}
