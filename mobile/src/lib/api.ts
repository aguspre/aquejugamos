import { createApiClient } from '@aquejugamos/shared/http';
import { API_URL } from './config';
import { firebaseAuth } from './firebase';

export const api = createApiClient({
  baseUrl: API_URL,
  getToken: async () => (firebaseAuth.currentUser ? firebaseAuth.currentUser.getIdToken() : null),
});
