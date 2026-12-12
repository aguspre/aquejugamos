import Constants from 'expo-constants';

/**
 * URL base del backend (EXPO_PUBLIC_API_URL), sin barra final ni "/api" final:
 * las rutas del cliente ya empiezan con /api.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '');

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

/**
 * URL pública de la web, para los links que se comparten (juntadas, wishlist,
 * venta). Se puede pisar con EXPO_PUBLIC_WEB_URL.
 */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || 'https://aquejugamos-chi.vercel.app')
  .trim()
  .replace(/\/+$/, '');
