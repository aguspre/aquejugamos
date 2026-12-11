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
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { firebaseAuth } from '@/lib/firebase';
import { clearLibrary } from '@/lib/library';
import { unregisterFromPush } from '@/lib/push';

interface AuthContextValue {
  /** Usuario de Firebase; null si no hay sesión. */
  firebaseUser: User | null;
  /** Perfil del backend; puede faltar sin conexión aunque haya sesión. */
  profile: AuthUserResponse | null;
  /** true mientras Firebase restaura la sesión guardada. */
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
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

  useEffect(
    () =>
      onAuthStateChanged(firebaseAuth, (user) => {
        setFirebaseUser(user);
        setInitializing(false);
        if (!user) {
          setProfile(null);
          clearLibrary();
          return;
        }
        // Sincroniza el usuario con el backend (lo crea si es la primera vez).
        api.auth
          .bootstrap()
          .then((res) => setProfile(res.user))
          .catch(() => {
            // Sin conexión se sigue con la sesión de Firebase.
          });
      }),
    [],
  );

  const signIn = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(firebaseAuth, email.trim());
  }, []);

  const signOut = useCallback(async () => {
    // La baja del dispositivo no puede trabar el cierre de sesión si no hay red.
    await Promise.race([unregisterFromPush(), new Promise((r) => setTimeout(r, 3000))]);
    await firebaseSignOut(firebaseAuth);
  }, []);

  const updateProfile = useCallback(async (input: UpdateProfileInput) => {
    const { user } = await api.auth.updateProfile(input);
    setProfile(user);
  }, []);

  const value = useMemo(
    () => ({ firebaseUser, profile, initializing, signIn, resetPassword, signOut, updateProfile }),
    [firebaseUser, profile, initializing, signIn, resetPassword, signOut, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
