import '../global.css';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { CloudOff, Dices, RefreshCw } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable, useUniwind } from 'uniwind';
import { LogPlaySheet } from '@/components/history/LogPlaySheet';
import { BggLogo } from '@/components/ui/BggBadge';
import { AuthProvider, useAuth } from '@/context/auth';
import { AppStateProvider } from '@/core/context/AppStateContext';
import { OfflinePrefetch } from '@/lib/offline/OfflinePrefetch';
import { registerForPush } from '@/lib/push';
import { loadThemePreference } from '@/lib/theme-preference';
import { useNotificationNavigation } from '@/lib/useNotificationNavigation';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Spinner } from '@/ui/spinner';
import { Text } from '@/ui/text';

void SplashScreen.preventAutoHideAsync();

/** Tiempo mínimo del splash con la marca y el "Powered by BGG", para que se llegue a ver. */
const MIN_SPLASH_MS = 1200;

/** Splash de la app: el del sistema solo tiene el ícono; este suma el nombre y el logo de BGG. */
function BrandSplash({ visible }: { visible: boolean }) {
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(1)).current;
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    if (visible) return;
    Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setMounted(false));
  }, [visible, opacity]);

  if (!mounted) return null;
  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, { opacity, backgroundColor: '#1E4D3B' }]}
      onLayout={() => void SplashScreen.hideAsync()}
      accessibilityLabel="¿A qué jugamos? Cargando"
    >
      <View className="flex-1 items-center justify-center gap-4 px-8">
        <Icon icon={Dices} className="h-16 w-16 text-[#E9C98D]" />
        <View className="items-center gap-1">
          <Text className="font-display text-3xl font-semibold tracking-tight text-white">¿A qué jugamos?</Text>
          <Text className="text-sm font-medium text-white/70">Ludoteca colaborativa</Text>
        </View>
      </View>
      <View className="items-center" style={{ paddingBottom: insets.bottom + 32 }}>
        <BggLogo height={26} />
      </View>
    </Animated.View>
  );
}

/**
 * La cuenta no se pudo cargar (primer ingreso sin red, o el servidor falló) y no hay
 * copia en el celu: sin esto las pantallas quedarían cargando para siempre.
 */
function AccountUnavailable() {
  const { backendSyncError, backendSyncStatus, refreshBackendSync, signOut } = useAuth();
  const retrying = backendSyncStatus === 'syncing';
  return (
    <View style={StyleSheet.absoluteFill} className="items-center justify-center gap-4 bg-canvas px-8">
      <Icon icon={CloudOff} className="h-10 w-10 text-ink-subtle" />
      <View className="items-center gap-1">
        <Text className="text-center font-display text-2xl font-semibold text-ink">No pudimos cargar tu cuenta</Text>
        <Text className="text-center text-sm text-ink-muted">
          {backendSyncError ?? 'Revisá tu conexión e intentá de nuevo.'}
        </Text>
      </View>
      <Press
        onPress={() => void refreshBackendSync()}
        disabled={retrying}
        accessibilityState={{ busy: retrying }}
        className="min-h-11 flex-row items-center gap-2 rounded-xl bg-fill-forest px-5"
      >
        {retrying ? <Spinner className="h-4 w-4 text-white" /> : <Icon icon={RefreshCw} className="h-4 w-4 text-white" />}
        <Text className="text-sm font-bold text-white">Reintentar</Text>
      </Press>
      <Press onPress={() => void signOut()} className="min-h-11 justify-center px-4">
        <Text className="text-sm font-semibold text-ink-muted">Cerrar sesión</Text>
      </Press>
    </View>
  );
}

/** Muestra el aviso solo después de un intento fallido (no durante el primer "syncing"). */
function AccountGate() {
  const { backendSyncStatus } = useAuth();
  const [failedOnce, setFailedOnce] = useState(false);
  useEffect(() => {
    if (backendSyncStatus === 'offline') setFailedOnce(true);
  }, [backendSyncStatus]);
  return failedOnce || backendSyncStatus === 'offline' ? <AccountUnavailable /> : null;
}

function RootNavigator() {
  const { firebaseUser, initializing, profile, backendSyncStatus } = useAuth();
  const { theme } = useUniwind();
  const canvas = useCSSVariable('--color-canvas');
  const surface = useCSSVariable('--color-surface');
  const ink = useCSSVariable('--color-ink');
  const signedIn = Boolean(firebaseUser);
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), MIN_SPLASH_MS);
    return () => clearTimeout(t);
  }, []);

  // Registra el dispositivo para avisos cada vez que hay sesión.
  useEffect(() => {
    if (signedIn) registerForPush().catch(() => {});
  }, [signedIn]);

  useNotificationNavigation(signedIn && !initializing);

  const color = (v: unknown) => (typeof v === 'string' ? v : undefined);
  const stackHeader = {
    headerShown: true,
    headerStyle: { backgroundColor: color(surface) },
    headerTintColor: color(ink),
    headerTitleStyle: { fontFamily: 'Fraunces', fontWeight: '600' as const },
    headerShadowVisible: false,
  };

  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      {/* El Stack se monta siempre (el splash lo tapa), así la navegación desde un aviso tiene dónde caer. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color(canvas) } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="juntada/[id]" options={{ ...stackHeader, title: 'Juntada' }} />
          <Stack.Screen name="perfil" options={{ ...stackHeader, title: 'Mi perfil' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
      {signedIn ? <LogPlaySheet /> : null}
      {signedIn ? <OfflinePrefetch /> : null}
      {signedIn && !profile && (backendSyncStatus === 'offline' || backendSyncStatus === 'syncing') && !initializing ? (
        <AccountGate />
      ) : null}
      <BrandSplash visible={initializing || !minElapsed} />
    </>
  );
}

export default function RootLayout() {
  useEffect(() => {
    void loadThemePreference();
  }, []);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AppStateProvider>
          <RootNavigator />
        </AppStateProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
