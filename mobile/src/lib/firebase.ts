import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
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
  try {
    // La sesión queda guardada en el dispositivo: la app abre logueada aunque no haya red.
    return initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
  } catch {
    // initializeAuth falla si ya se inicializó (p. ej. con recarga en caliente).
    return getAuth(app);
  }
}

export const firebaseAuth = createAuth();
