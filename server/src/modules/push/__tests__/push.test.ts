import { SessionStatus } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const pushDeviceUpsertMock = vi.fn();
const pushDeviceFindManyMock = vi.fn();
const pushDeviceDeleteManyMock = vi.fn();
const sessionFindUniqueMock = vi.fn();
const playLogFindUniqueMock = vi.fn();

vi.mock('../../../config/prisma.js', () => ({
  prisma: {
    pushDevice: {
      upsert: (...a: unknown[]) => pushDeviceUpsertMock(...a),
      findMany: (...a: unknown[]) => pushDeviceFindManyMock(...a),
      deleteMany: (...a: unknown[]) => pushDeviceDeleteManyMock(...a),
    },
    session: { findUnique: (...a: unknown[]) => sessionFindUniqueMock(...a) },
    playLog: { findUnique: (...a: unknown[]) => playLogFindUniqueMock(...a) },
  },
}));

vi.mock('../../../config/env.js', () => ({
  getEnv: () => ({ EXPO_ACCESS_TOKEN: '' }),
}));

import {
  buildSessionCreatedMessage,
  buildSessionStatusMessage,
  NOTIFY_BUDGET_MS,
  notifyPlayLogCreated,
  notifySessionCreated,
  notifySessionStatusChanged,
} from '../push.notifications.js';
import { registerPushDeviceSchema } from '../push.schemas.js';
import {
  MAX_DEVICES_PER_USER,
  registerPushDevice,
  sendPushToUsers,
  unregisterPushDevice,
} from '../push.service.js';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const THIRD = '33333333-3333-4333-8333-333333333333';
const SESSION = '44444444-4444-4444-8444-444444444444';
const LOG = '55555555-5555-4555-8555-555555555555';
const TOKEN_A = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';
const TOKEN_B = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]';

const fetchMock = vi.fn();

function okResponse(tickets: unknown[]) {
  return { ok: true, status: 200, json: async () => ({ data: tickets }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('registerPushDeviceSchema', () => {
  it('acepta tokens de Expo y rechaza otros', () => {
    expect(registerPushDeviceSchema.safeParse({ token: TOKEN_A, platform: 'android' }).success).toBe(true);
    expect(
      registerPushDeviceSchema.safeParse({ token: 'ExpoPushToken[abc-_123]', platform: 'ios' }).success,
    ).toBe(true);
    expect(registerPushDeviceSchema.safeParse({ token: 'fcm-token', platform: 'android' }).success).toBe(false);
    expect(registerPushDeviceSchema.safeParse({ token: TOKEN_A, platform: 'web' }).success).toBe(false);
  });
});

describe('registerPushDevice', () => {
  it('hace upsert por token y descarta los dispositivos que sobran', async () => {
    const devices = Array.from({ length: MAX_DEVICES_PER_USER + 2 }, (_, i) => ({ id: `d${i}` }));
    pushDeviceFindManyMock.mockResolvedValue(devices);

    await registerPushDevice(USER, { token: TOKEN_A, platform: 'android' });

    expect(pushDeviceUpsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { token: TOKEN_A },
        update: expect.objectContaining({ userId: USER }),
      }),
    );
    expect(pushDeviceDeleteManyMock).toHaveBeenCalledWith({
      where: { id: { in: ['d10', 'd11'] } },
    });
  });

  it('no borra nada si está dentro del límite', async () => {
    pushDeviceFindManyMock.mockResolvedValue([{ id: 'd0' }]);
    await registerPushDevice(USER, { token: TOKEN_A, platform: 'android' });
    expect(pushDeviceDeleteManyMock).not.toHaveBeenCalled();
  });
});

describe('unregisterPushDevice', () => {
  it('solo borra el token si es del usuario', async () => {
    await unregisterPushDevice(USER, TOKEN_A);
    expect(pushDeviceDeleteManyMock).toHaveBeenCalledWith({ where: { token: TOKEN_A, userId: USER } });
  });
});

describe('sendPushToUsers', () => {
  const message = { title: 't', body: 'b', data: { type: 'session' as const, sessionId: SESSION } };

  it('no llama a Expo si no hay destinatarios ni dispositivos', async () => {
    expect(await sendPushToUsers([], message)).toEqual({ sent: 0, failed: 0 });
    pushDeviceFindManyMock.mockResolvedValue([]);
    expect(await sendPushToUsers([USER], message)).toEqual({ sent: 0, failed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('envía y borra tokens que Expo marca como no registrados', async () => {
    pushDeviceFindManyMock.mockResolvedValue([{ token: TOKEN_A }, { token: TOKEN_B }]);
    fetchMock.mockResolvedValue(
      okResponse([
        { status: 'ok', id: 'x' },
        { status: 'error', details: { error: 'DeviceNotRegistered' } },
      ]),
    );

    const result = await sendPushToUsers([USER, USER, OTHER], message);

    expect(result).toEqual({ sent: 1, failed: 1 });
    expect(pushDeviceFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: { in: [USER, OTHER] } } }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({ to: TOKEN_A, title: 't', body: 'b', data: message.data });
    expect(pushDeviceDeleteManyMock).toHaveBeenCalledWith({ where: { token: { in: [TOKEN_B] } } });
  });

  it('parte en tandas de 100', async () => {
    pushDeviceFindManyMock.mockResolvedValue(
      Array.from({ length: 150 }, (_, i) => ({ token: `ExponentPushToken[t${i}]` })),
    );
    fetchMock.mockImplementation(async (_url: string, init: { body: string }) =>
      okResponse(JSON.parse(init.body).map(() => ({ status: 'ok' }))),
    );
    expect(await sendPushToUsers([USER], message)).toEqual({ sent: 150, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('cuenta como fallidos los mensajes sin ticket', async () => {
    pushDeviceFindManyMock.mockResolvedValue([{ token: TOKEN_A }, { token: TOKEN_B }]);
    fetchMock.mockResolvedValue(okResponse([{ status: 'ok' }]));
    expect(await sendPushToUsers([USER], message)).toEqual({ sent: 1, failed: 1 });
  });

  it('no lanza si Expo falla', async () => {
    pushDeviceFindManyMock.mockResolvedValue([{ token: TOKEN_A }]);
    fetchMock.mockRejectedValue(new Error('network'));
    expect(await sendPushToUsers([USER], message)).toEqual({ sent: 0, failed: 1 });

    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    expect(await sendPushToUsers([USER], message)).toEqual({ sent: 0, failed: 1 });
  });

  it('no lanza si falla la base', async () => {
    pushDeviceFindManyMock.mockRejectedValue(new Error('db'));
    await expect(sendPushToUsers([USER], message)).resolves.toEqual({ sent: 0, failed: 0 });
  });
});

describe('mensajes', () => {
  it('juntada nueva menciona grupo, título y fecha', () => {
    const msg = buildSessionCreatedMessage({
      sessionId: SESSION,
      title: 'Viernes de juegos',
      groupName: 'Los del club',
      scheduledAt: new Date('2026-12-18T23:00:00Z'),
    });
    expect(msg.title).toBe('Nueva juntada en Los del club');
    expect(msg.body).toContain('Viernes de juegos');
    expect(msg.body).toContain('18');
    expect(msg.data).toEqual({ type: 'session', sessionId: SESSION });
  });

  it('estado: cancelada, cerrada con y sin juego, e ignora otros', () => {
    const base = { sessionId: SESSION, title: 'Viernes', acceptedGames: [] as string[] };
    expect(buildSessionStatusMessage({ ...base, status: SessionStatus.cancelled })?.title).toBe(
      'Juntada cancelada',
    );
    expect(
      buildSessionStatusMessage({ ...base, status: SessionStatus.locked, acceptedGames: ['Catan'] })
        ?.title,
    ).toBe('Se juega Catan');
    expect(buildSessionStatusMessage({ ...base, status: SessionStatus.locked })?.title).toBe(
      'Juntada confirmada',
    );
    expect(buildSessionStatusMessage({ ...base, status: SessionStatus.voting })).toBeNull();
  });
});

describe('notificaciones', () => {
  beforeEach(() => {
    pushDeviceFindManyMock.mockResolvedValue([{ token: TOKEN_A }]);
    fetchMock.mockResolvedValue(okResponse([{ status: 'ok' }]));
  });

  it('juntada nueva: avisa a los participantes menos al creador', async () => {
    sessionFindUniqueMock.mockResolvedValue({
      id: SESSION,
      title: 'Viernes',
      scheduledAt: new Date(),
      group: { name: 'Club' },
      participants: [{ userId: USER }, { userId: OTHER }, { userId: THIRD }],
    });
    await notifySessionCreated(SESSION, USER);
    expect(pushDeviceFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: { in: [OTHER, THIRD] } } }),
    );
  });

  it('cambio de estado: no consulta nada para estados sin aviso', async () => {
    await notifySessionStatusChanged(SESSION, USER, SessionStatus.voting);
    expect(sessionFindUniqueMock).not.toHaveBeenCalled();
  });

  it('cambio de estado: avisa a confirmados y "tal vez" menos a quien cambió', async () => {
    sessionFindUniqueMock.mockResolvedValue({
      id: SESSION,
      title: 'Viernes',
      participants: [{ userId: USER }, { userId: OTHER }],
      proposals: [{ game: { name: 'Catan' } }],
    });
    await notifySessionStatusChanged(SESSION, USER, SessionStatus.locked);
    expect(pushDeviceFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: { in: [OTHER] } } }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body[0].title).toBe('Se juega Catan');
  });

  it('partida registrada: avisa a los jugadores menos a quien la registró', async () => {
    playLogFindUniqueMock.mockResolvedValue({
      id: LOG,
      groupId: '66666666-6666-4666-8666-666666666666',
      game: { name: 'Azul' },
      creator: { displayName: 'Agus' },
      players: [{ userId: USER }, { userId: OTHER }],
    });
    await notifyPlayLogCreated(LOG, USER);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body[0]).toMatchObject({
      title: 'Partida de Azul',
      data: { type: 'play_log', playLogId: LOG },
    });
    expect(pushDeviceFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: { in: [OTHER] } } }),
    );
  });

  it('partida sin grupo: no avisa a nadie', async () => {
    playLogFindUniqueMock.mockResolvedValue({
      id: LOG,
      groupId: null,
      game: { name: 'Azul' },
      creator: { displayName: 'Agus' },
      players: [{ userId: USER }, { userId: OTHER }],
    });
    await notifyPlayLogCreated(LOG, USER);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(pushDeviceFindManyMock).not.toHaveBeenCalled();
  });

  it('respeta el tiempo máximo aunque la base no responda', async () => {
    vi.useFakeTimers();
    try {
      playLogFindUniqueMock.mockReturnValue(new Promise(() => {}));
      const pending = notifyPlayLogCreated(LOG, USER);
      await vi.advanceTimersByTimeAsync(NOTIFY_BUDGET_MS);
      await expect(pending).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('no lanza si la consulta falla', async () => {
    playLogFindUniqueMock.mockRejectedValue(new Error('db'));
    await expect(notifyPlayLogCreated(LOG, USER)).resolves.toBeUndefined();
  });
});
