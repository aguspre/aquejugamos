import type { AuthUserResponse, BootstrapResponse } from '@aquejugamos/shared/api-types';
import { ApiError, type UpdateProfileInput } from '@aquejugamos/shared/http';
import { FirebaseError } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateProfile,
  type User,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { api } from '@/lib/api';
import { firebaseAuth } from '@/lib/firebase';
import { signInWithGoogle as googleSignIn, signOutFromGoogle } from '@/lib/google-signin';
import { readCache, writeCache } from '@/lib/offline/cache';
import { clearUserData } from '@/lib/offline/db';
import { isNetworkError, onReconnect } from '@/lib/offline/network';
import { flushOutbox, refreshOutbox, resetOutboxMemory } from '@/lib/offline/outbox';
import { unregisterFromPush } from '@/lib/push';

export type BackendSyncStatus = 'idle' | 'syncing' | 'synced' | 'offline';

/** Igual que en la web (client/src/context/AuthContext.tsx): lo consume AppStateContext. */
export interface InitialBootstrapPayload {
  version: number;
  groups: BootstrapResponse['groups'];
  sessions: BootstrapResponse['sessions'];
  libraryCount: number;
}

interface AuthContextValue {
  /** Usuario de Firebase; null si no hay sesión. */
  firebaseUser: User | null;
  /** Perfil del backend; puede faltar sin conexión aunque haya sesión. */
  profile: AuthUserResponse | null;
  /** Alias de `profile`, con el nombre que usa la web. */
  backendUser: AuthUserResponse | null;
  /** Grupos y juntadas del último bootstrap (del server o, sin red, del guardado). */
  initialBootstrap: InitialBootstrapPayload | null;
  backendSyncStatus: BackendSyncStatus;
  backendSyncError: string | null;
  /** La app siempre pide login: es true si hay sesión de Firebase. */
  isAuthenticated: boolean;
  /** La app no tiene modo invitado. */
  isGuestSession: false;
  /** Alias de `initializing`, como en la web. */
  loading: boolean;
  /** En la web abre el login; en la app siempre hay sesión, así que no hace nada. */
  openAuthModal: (tab?: string) => void;
  /** Vuelve a pedir el bootstrap al server. */
  refreshBackendSync: () => Promise<void>;
  updateAccountProfile: (patch: UpdateProfileInput & { bggUsername?: string | null }) => Promise<AuthUserResponse | null>;
  /** true mientras Firebase restaura la sesión guardada. */
  initializing: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /** Crea la cuenta con email, como en la web (nombre de al menos 2 caracteres). */
  signUp: (input: { email: string; password: string; displayName: string }) => Promise<void>;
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
      case 'auth/email-already-in-use':
        return 'Ya existe una cuenta con ese email. Probá iniciar sesión.';
      case 'auth/weak-password':
        return 'La contraseña debe tener al menos 6 caracteres.';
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
  const [initialBootstrap, setInitialBootstrap] = useState<InitialBootstrapPayload | null>(null);
  const [backendSyncStatus, setBackendSyncStatus] = useState<BackendSyncStatus>('idle');
  const [backendSyncError, setBackendSyncError] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const versionRef = useRef(0);
  const syncRunRef = useRef(0);

  const applyBootstrap = useCallback((res: BootstrapResponse) => {
    setProfile(res.user);
    setInitialBootstrap({
      version: ++versionRef.current,
      groups: res.groups,
      sessions: res.sessions,
      libraryCount: res.libraryCount,
    });
  }, []);

  /**
   * Pide el bootstrap (crea el usuario si es la primera vez). Sin conexión usa
   * el último guardado en el celu y queda en estado "offline".
   */
  const syncWithBackend = useCallback(
    async (user: User) => {
      const run = ++syncRunRef.current;
      setBackendSyncStatus('syncing');
      // Al abrir la app se muestra al instante la cuenta guardada en el celu y se
      // actualiza por detrás con la del servidor.
      if (!profileRef.current) {
        const cached = await readCache<BootstrapResponse>('bootstrap');
        if (syncRunRef.current !== run || firebaseAuth.currentUser?.uid !== user.uid) return;
        if (cached && !profileRef.current) applyBootstrap(cached);
      }
      try {
        const res = await api.auth.bootstrap();
        if (syncRunRef.current !== run || firebaseAuth.currentUser?.uid !== user.uid) return;
        applyBootstrap(res);
        setBackendSyncStatus('synced');
        setBackendSyncError(null);
        void writeCache('bootstrap', res, user.uid);
      } catch (error) {
        if (syncRunRef.current !== run || firebaseAuth.currentUser?.uid !== user.uid) return;
        const cached = await readCache<BootstrapResponse>('bootstrap');
        if (syncRunRef.current !== run || firebaseAuth.currentUser?.uid !== user.uid) return;
        if (cached && !profileRef.current) applyBootstrap(cached);
        setBackendSyncStatus('offline');
        setBackendSyncError(
          isNetworkError(error)
            ? 'Sin conexión: estás viendo lo último que se guardó en el celu.'
            : error instanceof Error
              ? error.message
              : 'No pudimos actualizar tus datos con el servidor.',
        );
      }
    },
    [applyBootstrap],
  );

  useEffect(
    () =>
      onAuthStateChanged(firebaseAuth, (user) => {
        setFirebaseUser(user);
        setInitializing(false);
        if (!user) {
          syncRunRef.current++;
          setProfile(null);
          setInitialBootstrap(null);
          setBackendSyncStatus('idle');
          setBackendSyncError(null);
          resetOutboxMemory();
          return;
        }
        // Manda lo que haya quedado pendiente de una sesión anterior sin conexión.
        void refreshOutbox().then(flushOutbox);
        void syncWithBackend(user);
      }),
    [syncWithBackend],
  );

  // La cola de cambios sin conexión se manda al volver la red o al volver a la app.
  useEffect(() => {
    const stopReconnect = onReconnect(() => {
      void flushOutbox();
      const user = firebaseAuth.currentUser;
      if (user) void syncWithBackend(user);
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flushOutbox();
    });
    return () => {
      stopReconnect();
      sub.remove();
    };
  }, [syncWithBackend]);

  const refreshBackendSync = useCallback(async () => {
    const user = firebaseAuth.currentUser;
    if (user) await syncWithBackend(user);
  }, [syncWithBackend]);

  const signIn = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
  }, []);

  const signUp = useCallback(
    async ({ email, password, displayName }: { email: string; password: string; displayName: string }) => {
      const trimmedName = displayName.trim();
      const result = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
      if (!trimmedName) return;
      await firebaseUpdateProfile(result.user, { displayName: trimmedName }).catch(() => undefined);
      // Como en la web: token nuevo con el nombre y otro bootstrap para que el backend lo tome.
      await result.user.getIdToken(true).catch(() => undefined);
      await syncWithBackend(result.user);
      if (profileRef.current && profileRef.current.displayName !== trimmedName) {
        await api.auth
          .updateProfile({ displayName: trimmedName })
          .then((res) => setProfile(res.user))
          .catch(() => undefined);
      }
    },
    [syncWithBackend],
  );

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

  const updateAccountProfile = useCallback(
    async (input: UpdateProfileInput & { bggUsername?: string | null }) => {
      const current = firebaseAuth.currentUser;
      if (!current) return null;
      const { user } = await api.auth.updateProfile(input);
      if (firebaseAuth.currentUser?.uid !== current.uid) return null;
      setProfile(user);
      // El nombre también se refleja en Firebase, como en la web.
      if (user.displayName !== current.displayName) {
        await firebaseUpdateProfile(current, { displayName: user.displayName }).catch(() => undefined);
      }
      return user;
    },
    [],
  );

  const updateProfile = useCallback(
    async (input: UpdateProfileInput) => {
      await updateAccountProfile(input);
    },
    [updateAccountProfile],
  );

  const openAuthModal = useCallback(() => undefined, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      backendUser: profile,
      initialBootstrap,
      backendSyncStatus,
      backendSyncError,
      isAuthenticated: Boolean(firebaseUser),
      isGuestSession: false,
      loading: initializing,
      openAuthModal,
      refreshBackendSync,
      updateAccountProfile,
      initializing,
      signIn,
      signUp,
      signInWithGoogle,
      resetPassword,
      signOut,
      updateProfile,
    }),
    [
      firebaseUser,
      profile,
      initialBootstrap,
      backendSyncStatus,
      backendSyncError,
      initializing,
      openAuthModal,
      refreshBackendSync,
      updateAccountProfile,
      signIn,
      signUp,
      signInWithGoogle,
      resetPassword,
      signOut,
      updateProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
