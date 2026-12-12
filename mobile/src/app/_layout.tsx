import '../global.css';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from '@/context/auth';
import { registerForPush } from '@/lib/push';
import { usePalette } from '@/lib/theme';
import { useNotificationNavigation } from '@/lib/useNotificationNavigation';

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { firebaseUser, initializing } = useAuth();
  const c = usePalette();
  const signedIn = Boolean(firebaseUser);

  useEffect(() => {
    if (!initializing) void SplashScreen.hideAsync();
  }, [initializing]);

  // Registra el dispositivo para avisos cada vez que hay sesión.
  useEffect(() => {
    if (signedIn) registerForPush().catch(() => {});
  }, [signedIn]);

  useNotificationNavigation(signedIn && !initializing);

  // El Stack se monta siempre (el splash lo tapa mientras se restaura la sesión),
  // así la navegación desde un aviso tiene dónde caer.
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.surface },
        headerTintColor: c.text,
        contentStyle: { backgroundColor: c.background },
      }}
    >
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="juntada/[id]" options={{ title: 'Juntada' }} />
        <Stack.Screen name="juego/[gameId]" options={{ title: 'Juego' }} />
        <Stack.Screen name="agregar-juego" options={{ title: 'Agregar juego' }} />
        <Stack.Screen name="registrar-partida" options={{ title: 'Registrar partida' }} />
        <Stack.Screen name="nueva-juntada" options={{ title: 'Nueva juntada' }} />
        <Stack.Screen name="proponer/[id]" options={{ title: 'Proponer juego' }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="auto" />
      <RootNavigator />
    </AuthProvider>
  );
}
