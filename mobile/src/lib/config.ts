import Constants from 'expo-constants';

/** URL del backend (EXPO_PUBLIC_API_URL), sin barra final. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

/** Id del proyecto de EAS, necesario para pedir el token de push. */
export const EAS_PROJECT_ID: string | undefined =
  (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ??
  Constants.easConfig?.projectId;

/** Configuración pública de Firebase (la misma que usa la web). */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCbhQSSimqWf7WSAr3GSmyNLWU21TLsye0',
  authDomain: 'aquejugamos-81425.firebaseapp.com',
  projectId: 'aquejugamos-81425',
  storageBucket: 'aquejugamos-81425.firebasestorage.app',
  messagingSenderId: '120748068937',
  appId: '1:120748068937:web:a95306c645a442c92e6f98',
};
