import { router } from 'expo-router';
import { Dices, LogOut } from 'lucide-react-native';
import { Alert, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/auth';
import { useAppState } from '@/core/context/AppStateContext';
import { getOutboxItems } from '@/lib/offline/outbox';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { GroupSwitcher } from '../groups/GroupSwitcher';
import { ThemeToggle } from '../ui/ThemeToggle';
import { UserAvatar } from '../ui/UserAvatar';

/** Header mobile de la web: logo, grupo activo, tema, perfil y salir. */
export function AppHeader() {
  const insets = useSafeAreaInsets();
  const { currentUser } = useAppState();
  const { signOut } = useAuth();

  const confirmSignOut = () => {
    const pending = getOutboxItems().length;
    Alert.alert(
      'Cerrar sesión',
      pending > 0
        ? `Tenés ${pending} ${pending === 1 ? 'cambio' : 'cambios'} sin enviar que se van a perder.`
        : '¿Querés cerrar sesión en este celular?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Cerrar sesión', style: 'destructive', onPress: () => void signOut() },
      ],
    );
  };

  return (
    <View className="border-b border-border/80 bg-canvas" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center justify-between gap-2 px-3.5 py-2.5">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <Press
            onPress={() => router.navigate('/')}
            accessibilityLabel="Inicio ¿A qué jugamos?"
            className="h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-fill-forest"
          >
            <Icon icon={Dices} className="h-4.5 w-4.5 text-white" />
          </Press>
          <GroupSwitcher />
        </View>
        <View className="shrink-0 flex-row items-center gap-2">
          <ThemeToggle variant="compact" />
          <Press onPress={() => router.push('/perfil')} accessibilityLabel={`Mi perfil (${currentUser.displayName})`} hitSlop={4}>
            <UserAvatar user={currentUser} className="h-8 w-8 border border-border" textClassName="text-[11px]" />
          </Press>
          <Press
            onPress={confirmSignOut}
            accessibilityLabel="Cerrar sesión"
            hitSlop={4}
            className="h-8 w-8 items-center justify-center rounded-full border border-border bg-surface"
          >
            <Icon icon={LogOut} className="h-3.5 w-3.5 text-ink-muted" />
          </Press>
        </View>
      </View>
    </View>
  );
}
