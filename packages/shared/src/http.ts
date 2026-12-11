import type {
  ApiGroup,
  ApiGroupGame,
  ApiLibraryItem,
  ApiPlayLog,
  ApiPoolGame,
  ApiSessionDetail,
  ApiSessionListItem,
  AuthUserResponse,
  BggSearchResult,
  BootstrapResponse,
} from './api-types';
import type { ProposalStatus, RsvpStatus, SessionStatus, UserGameStatus, VotingMode } from './domain';

/** Estados que se pueden asignar en la ludoteca (la wishlist es una sección aparte). */
export type LibraryStatus = Exclude<UserGameStatus, 'wishlist'>;

export interface CreateSessionInput {
  groupId?: string | null;
  title: string;
  scheduledAt: string;
  location?: string | null;
  votingMode: VotingMode;
  maxVotesPerUser: number;
  maxProposalsPerUser?: number | null;
}

/** Cambios del perfil propio (PATCH /api/auth/me). `phone: null` lo borra. */
export interface UpdateProfileInput {
  displayName?: string;
  phone?: string | null;
  showPhoneOnSale?: boolean;
}

export interface CreatePlayLogInput {
  /** UUID generado en el celu: si se reintenta, el backend no duplica la partida. */
  id?: string;
  groupId?: string | null;
  sessionId?: string | null;
  gameId?: string;
  bggId?: number;
  playedAt?: string;
  durationMinutes?: number | null;
  notes?: string | null;
  players: { userId: string; score?: number | null; isWinner?: boolean }[];
}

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
      updateProfile: (input: UpdateProfileInput) =>
        request<{ user: AuthUserResponse }>('/api/auth/me', { method: 'PATCH', body: input }),
    },
    sessions: {
      list: (query?: { groupId?: string; status?: SessionStatus }) =>
        request<{ sessions: ApiSessionListItem[] }>('/api/sessions', { query }),
      getDetail: (sessionId: string) =>
        request<{ session: ApiSessionDetail }>(`/api/sessions/${encodeURIComponent(sessionId)}`),
      create: (payload: CreateSessionInput) =>
        request<{ session: ApiSessionDetail }>('/api/sessions', { method: 'POST', body: payload }),
      updateRsvp: (sessionId: string, rsvp: RsvpStatus) =>
        request<unknown>(`/api/sessions/${encodeURIComponent(sessionId)}/rsvp`, {
          method: 'PATCH',
          body: { rsvp },
        }),
      updateStatus: (sessionId: string, status: SessionStatus) =>
        request<{ sessionPatch: { id: string; status: SessionStatus } }>(
          `/api/sessions/${encodeURIComponent(sessionId)}/status`,
          { method: 'PATCH', body: { status } },
        ),
      getPool: (sessionId: string, query: { onlyCompatible?: boolean; q?: string } = {}) =>
        request<{ total: number; items: ApiPoolGame[] }>(
          `/api/sessions/${encodeURIComponent(sessionId)}/pool`,
          {
            query: {
              onlyCompatible: query.onlyCompatible !== undefined ? String(query.onlyCompatible) : undefined,
              q: query.q,
            },
          },
        ),
      propose: (sessionId: string, gameId: string, note?: string | null) =>
        request<unknown>(`/api/sessions/${encodeURIComponent(sessionId)}/proposals`, {
          method: 'POST',
          body: { gameId, note: note?.trim() || null },
        }),
      updateProposalStatus: (sessionId: string, proposalId: string, status: ProposalStatus) =>
        request<unknown>(
          `/api/sessions/${encodeURIComponent(sessionId)}/proposals/${encodeURIComponent(proposalId)}/status`,
          { method: 'PATCH', body: { status } },
        ),
      removeProposal: (sessionId: string, proposalId: string) =>
        request<unknown>(
          `/api/sessions/${encodeURIComponent(sessionId)}/proposals/${encodeURIComponent(proposalId)}`,
          { method: 'DELETE' },
        ),
      castVote: (sessionId: string, proposalId: string, rank = 1) =>
        request<unknown>(
          `/api/sessions/${encodeURIComponent(sessionId)}/proposals/${encodeURIComponent(proposalId)}/vote`,
          { method: 'POST', body: { rank } },
        ),
      removeVote: (sessionId: string, proposalId: string) =>
        request<unknown>(
          `/api/sessions/${encodeURIComponent(sessionId)}/proposals/${encodeURIComponent(proposalId)}/vote`,
          { method: 'DELETE' },
        ),
    },
    playLogs: {
      list: (query?: { groupId?: string; limit?: number }) =>
        request<{ playLogs: ApiPlayLog[] }>('/api/play-logs', { query }),
      create: (payload: CreatePlayLogInput) =>
        request<{ playLog: ApiPlayLog }>('/api/play-logs', { method: 'POST', body: payload }),
    },
    library: {
      list: () =>
        request<{ items: ApiLibraryItem[]; total: number }>('/api/library', {
          query: { includeExpansions: 'true' },
        }),
      updateItem: (
        gameId: string,
        payload: { status?: LibraryStatus; personalRating?: number | null; notes?: string | null },
      ) =>
        request<{ item: { gameId: string; status: UserGameStatus } }>(
          `/api/library/${encodeURIComponent(gameId)}`,
          { method: 'PATCH', body: payload },
        ),
      removeItem: (gameId: string) =>
        request<void>(`/api/library/${encodeURIComponent(gameId)}`, { method: 'DELETE' }),
    },
    bgg: {
      search: (query: string) =>
        request<{ results: BggSearchResult[] }>('/api/bgg/search', { query: { query } }),
      importGame: (bggId: number, payload: { status?: LibraryStatus } = {}) =>
        request<{ item: ApiLibraryItem }>(`/api/bgg/import/${bggId}`, {
          method: 'POST',
          body: payload,
        }),
    },
    groups: {
      list: () => request<{ groups: ApiGroup[] }>('/api/groups'),
      listGames: (groupId: string) =>
        request<{ games: ApiGroupGame[] }>(`/api/groups/${encodeURIComponent(groupId)}/games`),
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
