import type {
  ApiPlayLog,
  ApiSessionDetail,
  ApiSessionListItem,
  BootstrapResponse,
} from './api-types';
import type { SessionStatus } from './domain';

/**
 * Cliente HTTP mínimo, sin dependencias del navegador, para la app mobile.
 * La web sigue usando client/src/api/client.ts (que suma telemetría).
 */

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiClientOptions {
  /** URL absoluta del backend, sin barra final (p. ej. https://api.ejemplo.com). */
  baseUrl: string;
  /** Devuelve el token Bearer actual (Firebase ID token) o null. */
  getToken: () => Promise<string | null>;
  timeoutMs?: number;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
}

const DEFAULT_TIMEOUT_MS = 20_000;

function buildUrl(baseUrl: string, path: string, query?: RequestOptions['query']): string {
  const params = Object.entries(query ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return `${baseUrl.replace(/\/+$/, '')}${path}${params.length ? `?${params.join('&')}` : ''}`;
}

export function createApiClient(options: ApiClientOptions) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function request<T>(path: string, init: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    const token = await options.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(buildUrl(options.baseUrl, path, init.query), {
        method: init.method ?? 'GET',
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: controller.signal,
      });
    } catch {
      throw controller.signal.aborted
        ? new ApiError(408, 'REQUEST_TIMEOUT', 'El servidor tardó demasiado en responder.')
        : new ApiError(0, 'NETWORK_ERROR', 'No hay conexión con el servidor.');
    } finally {
      clearTimeout(timer);
    }

    const text = await response.text();
    let json: unknown = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }

    if (!response.ok) {
      const err = (json as { error?: { code?: string; message?: string; details?: unknown } } | null)
        ?.error;
      throw new ApiError(
        response.status,
        err?.code ?? 'HTTP_ERROR',
        err?.message ?? 'Ocurrió un problema con el servidor.',
        err?.details,
      );
    }
    return json as T;
  }

  return {
    request,
    auth: {
      bootstrap: () =>
        request<BootstrapResponse>('/api/auth/bootstrap', { method: 'POST', body: {} }),
    },
    sessions: {
      list: (query?: { groupId?: string; status?: SessionStatus }) =>
        request<{ sessions: ApiSessionListItem[] }>('/api/sessions', { query }),
      getDetail: (sessionId: string) =>
        request<{ session: ApiSessionDetail }>(`/api/sessions/${encodeURIComponent(sessionId)}`),
    },
    playLogs: {
      list: (query?: { groupId?: string; limit?: number }) =>
        request<{ playLogs: ApiPlayLog[] }>('/api/play-logs', { query }),
    },
    push: {
      registerDevice: (payload: { token: string; platform: 'android' | 'ios' }) =>
        request<void>('/api/push/devices', { method: 'POST', body: payload }),
      unregisterDevice: (token: string) =>
        request<void>('/api/push/devices', { method: 'DELETE', body: { token } }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
