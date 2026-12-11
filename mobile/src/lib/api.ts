import { ApiError, createApiClient } from '@aquejugamos/shared/http';
import { FirebaseError } from 'firebase/app';
import { API_URL } from './config';
import { firebaseAuth } from './firebase';

export const api = createApiClient({
  baseUrl: API_URL,
  getToken: async () => {
    const user = firebaseAuth.currentUser;
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch (error) {
      // Sin red, Firebase no puede renovar un token vencido: es falta de conexión.
      if (error instanceof FirebaseError && error.code === 'auth/network-request-failed') {
        throw new ApiError(0, 'NETWORK_ERROR', 'No hay conexión con el servidor.');
      }
      // Cualquier otro caso (cuenta deshabilitada, sesión revocada) es una sesión vencida.
      throw new ApiError(401, 'SESSION_EXPIRED', 'Tu sesión venció: volvé a iniciar sesión.');
    }
  },
});
