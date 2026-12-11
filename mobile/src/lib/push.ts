import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from './api';
import { EAS_PROJECT_ID } from './config';
import { firebaseAuth } from './firebase';

const STORED_TOKEN_KEY = 'aquejugamos_push_token';

// Con la app abierta, los avisos también se muestran, salvo que no haya sesión
// (p. ej. se cerró sesión sin red y el backend todavía no dio de baja el token).
Notifications.setNotificationHandler({
  handleNotification: async () => {
    const show = Boolean(firebaseAuth.currentUser);
    return {
      shouldShowBanner: show,
      shouldShowList: show,
      shouldPlaySound: show,
      shouldSetBadge: false,
    };
  },
});

export type PushRegistrationResult =
  | { status: 'registered'; token: string }
  | { status: 'denied' }
  | { status: 'unavailable'; reason: string };

/**
 * Pide permiso, obtiene el token de Expo y lo registra en el backend.
 * Se llama al iniciar sesión y cada vez que abre la app (el token puede cambiar).
 */
export async function registerForPush(): Promise<PushRegistrationResult> {
  if (!Device.isDevice) {
    return { status: 'unavailable', reason: 'Las notificaciones solo andan en un dispositivo real.' };
  }
  if (!EAS_PROJECT_ID) {
    return { status: 'unavailable', reason: 'Falta configurar el proyecto de EAS (EAS_PROJECT_ID).' };
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Juntadas y partidas',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#1E4D3B',
      // En la pantalla bloqueada no se muestra el contenido del aviso.
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }

  const current = await Notifications.getPermissionsAsync();
  let granted = current.granted;
  if (!granted && current.canAskAgain) {
    granted = (await Notifications.requestPermissionsAsync()).granted;
  }
  if (!granted) return { status: 'denied' };

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
  await api.push.registerDevice({ token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  await AsyncStorage.setItem(STORED_TOKEN_KEY, token);
  // En desarrollo, para mandar avisos de prueba desde expo.dev/notifications.
  if (__DEV__) console.log('[push] Token de Expo:', token);
  return { status: 'registered', token };
}

/** Da de baja el dispositivo antes de cerrar sesión. Nunca lanza. */
export async function unregisterFromPush(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(STORED_TOKEN_KEY);
    if (token) {
      await api.push.unregisterDevice(token);
      await AsyncStorage.removeItem(STORED_TOKEN_KEY);
    }
  } catch {
    // Si no hay red, el token queda; el backend lo reasigna si otra cuenta lo usa.
  }
}
