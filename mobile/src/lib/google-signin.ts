import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { firebaseAuth } from './firebase';

/** Client ID web de Google, sacado de google-services.json al armar la app (app.config.ts). */
const WEB_CLIENT_ID = (Constants.expoConfig?.extra as { googleWebClientId?: string } | undefined)
  ?.googleWebClientId;

export class GoogleSignInError extends Error {}

type GoogleSigninModule = typeof import('@react-native-google-signin/google-signin');
let configured: GoogleSigninModule | null = null;

/**
 * El módulo nativo se carga recién al usarlo: un build viejo que no lo tiene
 * sigue abriendo y solo falla este botón, con un mensaje claro.
 */
async function loadModule(): Promise<GoogleSigninModule> {
  if (configured) return configured;
  if (!WEB_CLIENT_ID) {
    throw new GoogleSignInError(
      'Esta versión de la app no tiene configurado el login con Google. Entrá con email o instalá la última versión.',
    );
  }
  let mod: GoogleSigninModule;
  try {
    mod = await import('@react-native-google-signin/google-signin');
  } catch {
    throw new GoogleSignInError('Esta versión de la app no trae el login con Google. Instalá la última versión.');
  }
  mod.GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });
  configured = mod;
  return mod;
}

/** Por ahora solo Android: iOS necesita su propio client ID y GoogleService-Info.plist. */
export function isGoogleSignInAvailable(): boolean {
  return Platform.OS === 'android' && Boolean(WEB_CLIENT_ID);
}

/**
 * Login con Google nativo: elige la cuenta en el celu y entra a Firebase con ese
 * idToken, igual que la web. Devuelve false si la persona canceló o si ya había
 * un login con Google en curso.
 */
export async function signInWithGoogle(): Promise<boolean> {
  const mod = await loadModule();
  const { GoogleSignin, isCancelledResponse, isErrorWithCode, statusCodes } = mod;
  let idToken: string | null;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (isCancelledResponse(response)) return false;
    idToken = response.data.idToken;
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) return false;
      if (error.code === statusCodes.IN_PROGRESS) return false;
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new GoogleSignInError('Este celular no tiene Google Play Services actualizado.');
      }
      // DEVELOPER_ERROR (10): falta la huella SHA-1 de la app en Firebase o el client ID no coincide.
      throw new GoogleSignInError(`No se pudo entrar con Google (código ${error.code}).`);
    }
    throw error;
  }
  try {
    if (!idToken) throw new GoogleSignInError('Google no devolvió los datos de la cuenta. Probá de nuevo.');
    await signInWithCredential(firebaseAuth, GoogleAuthProvider.credential(idToken));
    return true;
  } catch (error) {
    // Si Firebase rechaza la cuenta, cerramos la de Google para que la próxima
    // vez se pueda elegir otra.
    await GoogleSignin.signOut().catch(() => undefined);
    throw error;
  }
}

/** Al cerrar sesión, para que la próxima vez se pueda elegir otra cuenta de Google. */
export async function signOutFromGoogle(): Promise<void> {
  if (!configured) {
    if (!WEB_CLIENT_ID) return;
    try {
      await loadModule();
    } catch {
      return;
    }
  }
  try {
    await configured?.GoogleSignin.signOut();
  } catch {
    // Si no había sesión de Google, no pasa nada.
  }
}
