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

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return api.request<T>(path, {
    method: (options.method?.toUpperCase() as Method | undefined) ?? 'GET',
    body: options.body,
    query: options.query,
  });
}
