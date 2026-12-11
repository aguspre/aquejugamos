import { ApiError, createApiClient } from '@aquejugamos/shared/http';
import { API_URL } from './config';
import { firebaseAuth } from './firebase';

export const api = createApiClient({
  baseUrl: API_URL,
  getToken: async () => {
    const user = firebaseAuth.currentUser;
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch {
      // Sin red, Firebase no puede renovar un token vencido: se trata como falta de conexión.
      throw new ApiError(0, 'NETWORK_ERROR', 'No hay conexión con el servidor.');
    }
  },
});
