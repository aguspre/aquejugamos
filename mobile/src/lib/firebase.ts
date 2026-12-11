import AsyncStorage from '@react-native-async-storage/async-storage';
import { FirebaseError, getApp, getApps, initializeApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { getAuth, initializeAuth, type Auth, type Persistence } from 'firebase/auth';
import { FIREBASE_CONFIG } from './config';

/**
 * getReactNativePersistence existe en el build de React Native de @firebase/auth
 * (Metro lo elige), pero los tipos públicos de firebase/auth no lo declaran.
 */
const { getReactNativePersistence } = FirebaseAuth as unknown as {
  getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
};

const app = getApps().length > 0 ? getApp() : initializeApp(FIREBASE_CONFIG);

function createAuth(): Auth {
  if (typeof getReactNativePersistence !== 'function') {
    // Sin esto la sesión no se guardaría y habría que loguearse en cada arranque.
    throw new Error('Firebase Auth no cargó el build de React Native');
  }
  try {
    // La sesión queda guardada en el dispositivo: la app abre logueada aunque no haya red.
    return initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
  } catch (error) {
    // Solo se tolera que ya esté inicializado (p. ej. con recarga en caliente).
    if (error instanceof FirebaseError && error.code === 'auth/already-initialized') {
      return getAuth(app);
    }
    throw error;
  }
}

export const firebaseAuth = createAuth();
