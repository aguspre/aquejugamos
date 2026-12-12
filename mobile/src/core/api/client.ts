/**
 * Adaptador de client/src/api/client.ts para la app: mismo `apiRequest`, así
 * endpoints.ts se copia tal cual de la web. Usa el cliente HTTP compartido
 * (token de Firebase, timeout, errores con status 0 = sin conexión).
 */
import { ApiError } from '@aquejugamos/shared/http';
import { api } from '@/lib/api';

export { ApiError };

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  timeoutMs?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  authToken?: string;
}

/** Lo que ven las pantallas cuando algo necesita internet y no hay. */
export const OFFLINE_ACTION_MESSAGE = 'Sin conexión: esto necesita internet. Probá de nuevo cuando vuelva la red.';

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  try {
    return await api.request<T>(path, {
      method: (options.method?.toUpperCase() as Method | undefined) ?? 'GET',
      body: options.body,
      query: options.query,
    });
  } catch (error) {
    // Mismo status y código (el modo sin conexión los usa); solo cambia el texto.
    if (error instanceof ApiError && error.status === 0) {
      throw new ApiError(0, error.code, OFFLINE_ACTION_MESSAGE, error.details);
    }
    throw error;
  }
}
