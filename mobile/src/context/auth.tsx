import type { AuthUserResponse } from '@aquejugamos/shared/api-types';
import { ApiError, type UpdateProfileInput } from '@aquejugamos/shared/http';
import { FirebaseError } from 'firebase/app';
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { api } from '@/lib/api';
import { firebaseAuth } from '@/lib/firebase';
import { signInWithGoogle as googleSignIn, signOutFromGoogle } from '@/lib/google-signin';
import { clearLibrary } from '@/lib/library';
import { fetchWithCache, writeCache } from '@/lib/offline/cache';
import { clearUserData } from '@/lib/offline/db';
import { onReconnect } from '@/lib/offline/network';
import { flushOutbox, refreshOutbox, resetOutboxMemory } from '@/lib/offline/outbox';
import { unregisterFromPush } from '@/lib/push';

interface AuthContextValue {
  /** Usuario de Firebase; null si no hay sesión. */
  firebaseUser: User | null;
  /** Perfil del backend; puede faltar sin conexión aunque haya sesión. */
  profile: AuthUserResponse | null;
  /** true mientras Firebase restaura la sesión guardada. */
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /** Login con Google nativo. Devuelve false si la persona canceló. */
  signInWithGoogle: () => Promise<boolean>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Guarda cambios del perfil en el backend y actualiza `profile` con la respuesta. */
  updateProfile: (input: UpdateProfileInput) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function describeAuthError(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Email o contraseña incorrectos.';
      case 'auth/invalid-email':
        return 'El formato del email no es válido.';
      case 'auth/too-many-requests':
        return 'Demasiados intentos seguidos. Esperá unos minutos.';
      case 'auth/network-request-failed':
        return 'No hay conexión. Revisá tu internet.';
      default:
        return `Error de autenticación (${error.code}).`;
    }
  }
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return 'Ocurrió un error inesperado.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AuthUserResponse | null>(null);
  const [initializing, setInitializing] = useState(true);
  const profileRef = useRef(profile);
  profileRef.current = profile;

  useEffect(
    () =>
      onAuthStateChanged(firebaseAuth, (user) => {
        setFirebaseUser(user);
        setInitializing(false);
        if (!user) {
          setProfile(null);
          clearLibrary();
          resetOutboxMemory();
          return;
        }
        // Manda lo que haya quedado pendiente de una sesión anterior sin conexión.
        void refreshOutbox().then(flushOutbox);
        // Sincroniza el usuario con el backend (lo crea si es la primera vez).
        // Sin conexión se usa el perfil guardado la última vez.
        fetchWithCache('profile', async () => (await api.auth.bootstrap()).user)
          .then((backendUser) => {
            // Si mientras tanto cambió la sesión, este perfil ya no corresponde.
            if (firebaseAuth.currentUser?.uid === user.uid) setProfile(backendUser);
          })
          .catch(() => {
            // Sin conexión y sin perfil guardado: se sigue con la sesión de Firebase.
          });
      }),
    [],
  );

  // La cola de cambios sin conexión se manda al volver la red o al volver a la app.
  useEffect(() => {
    const stopReconnect = onReconnect(() => {
      void flushOutbox();
      // Si la app abrió sin red y sin perfil guardado, se pide ahora.
      const user = firebaseAuth.currentUser;
      if (user && !profileRef.current) {
        api.auth
          .bootstrap()
          .then((res) => {
            if (firebaseAuth.currentUser?.uid !== user.uid) return;
            setProfile(res.user);
            void writeCache('profile', res.user, user.uid);
          })
          .catch(() => undefined);
      }
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flushOutbox();
    });
    return () => {
      stopReconnect();
      sub.remove();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
  }, []);

  const signInWithGoogle = useCallback(() => googleSignIn(), []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(firebaseAuth, email.trim());
  }, []);

  const signOut = useCallback(async () => {
    // La baja del dispositivo no puede trabar el cierre de sesión si no hay red.
    await Promise.race([unregisterFromPush(), new Promise((r) => setTimeout(r, 3000))]);
    // Lo guardado en el celu (datos y cambios sin enviar) no queda para la próxima cuenta.
    // Primero se cierra la sesión, así ninguna escritura en curso vuelve a guardar datos de esta cuenta.
    const uid = firebaseAuth.currentUser?.uid;
    await firebaseSignOut(firebaseAuth);
    void signOutFromGoogle();
    resetOutboxMemory();
    if (uid) await clearUserData(uid).catch(() => undefined);
  }, []);

  const updateProfile = useCallback(async (input: UpdateProfileInput) => {
    const { user } = await api.auth.updateProfile(input);
    setProfile(user);
    void writeCache('profile', user);
  }, []);

  const value = useMemo(
    () => ({ firebaseUser, profile, initializing, signIn, signInWithGoogle, resetPassword, signOut, updateProfile }),
    [firebaseUser, profile, initializing, signIn, signInWithGoogle, resetPassword, signOut, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
