import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const playLogFindUniqueMock = vi.fn();
const playLogCreateMock = vi.fn();
const gameFindUniqueMock = vi.fn();
const userFindManyMock = vi.fn();
const groupMemberFindManyMock = vi.fn();

vi.mock('../../../config/prisma.js', () => ({
  prisma: {
    playLog: {
      findUnique: (...a: unknown[]) => playLogFindUniqueMock(...a),
      create: (...a: unknown[]) => playLogCreateMock(...a),
    },
    groupMember: { findMany: (...a: unknown[]) => groupMemberFindManyMock(...a) },
    game: { findUnique: (...a: unknown[]) => gameFindUniqueMock(...a) },
    user: { findMany: (...a: unknown[]) => userFindManyMock(...a) },
  },
}));

vi.mock('../../bgg/bgg.service.js', () => ({ upsertGamesFromBgg: vi.fn() }));
vi.mock('../../bgg/bgg.guard.js', () => ({
  getBggGuard: () => ({ assertUpstreamImportRateLimit: vi.fn() }),
}));
vi.mock('../../groups/groups.service.js', () => ({ assertGroupMember: vi.fn() }));
vi.mock('../../sessions/sessions.service.js', () => ({ assertSessionAccess: vi.fn() }));

import { createPlayLogSchema } from '../play-logs.schemas.js';
import { createPlayLog } from '../play-logs.service.js';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const LOG = '33333333-3333-4333-8333-333333333333';
const GAME = '44444444-4444-4444-8444-444444444444';

const row = (createdBy = USER) => ({
  id: LOG,
  createdBy,
  sessionId: null,
  groupId: null,
  players: [],
  game: { id: GAME, weight: null, bggRating: null },
  session: null,
  group: null,
  creator: { id: createdBy },
});

const input = (withId: boolean) =>
  createPlayLogSchema.parse({
    ...(withId ? { id: LOG } : {}),
    gameId: GAME,
    players: [{ userId: USER }],
  });

describe('createPlayLog con id del cliente', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gameFindUniqueMock.mockResolvedValue({ id: GAME, playingTimeMinutes: 30 });
    userFindManyMock.mockResolvedValue([
      { id: USER, isManaged: false, managedGroupId: null, archivedAt: null },
    ]);
    playLogFindUniqueMock.mockResolvedValue(null);
    playLogCreateMock.mockResolvedValue(row());
  });

  it('sin id crea la partida con el id que genere la base', async () => {
    const result = await createPlayLog(USER, input(false));
    expect(result.created).toBe(true);
    expect(playLogFindUniqueMock).not.toHaveBeenCalled();
    expect(playLogCreateMock.mock.calls[0]![0].data).not.toHaveProperty('id');
  });

  it('con un id nuevo crea la partida con ese id', async () => {
    const result = await createPlayLog(USER, input(true));
    expect(result.created).toBe(true);
    expect(playLogCreateMock.mock.calls[0]![0].data.id).toBe(LOG);
  });

  it('un reintento con el mismo id devuelve la partida sin crear otra', async () => {
    playLogFindUniqueMock.mockResolvedValue(row());
    const result = await createPlayLog(USER, input(true));
    expect(result).toMatchObject({ created: false, playLog: { id: LOG } });
    expect(playLogCreateMock).not.toHaveBeenCalled();
  });

  it('rechaza un id que ya usa otro usuario', async () => {
    playLogFindUniqueMock.mockResolvedValue(row(OTHER));
    await expect(createPlayLog(USER, input(true))).rejects.toMatchObject({
      statusCode: 409,
      code: 'PLAY_LOG_ID_TAKEN',
    });
    expect(playLogCreateMock).not.toHaveBeenCalled();
  });

  it('si dos reintentos chocan en la base, devuelve la que quedó', async () => {
    playLogFindUniqueMock.mockResolvedValueOnce(null).mockResolvedValueOnce(row());
    playLogCreateMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicado', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    const result = await createPlayLog(USER, input(true));
    expect(result).toMatchObject({ created: false, playLog: { id: LOG } });
    expect(playLogCreateMock).toHaveBeenCalledTimes(1);
    expect(playLogFindUniqueMock).toHaveBeenCalledTimes(2);
  });

  it('si el choque es contra una partida de otro usuario, responde 409', async () => {
    playLogFindUniqueMock.mockResolvedValueOnce(null).mockResolvedValueOnce(row(OTHER));
    playLogCreateMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicado', { code: 'P2002', clientVersion: 'test' }),
    );
    await expect(createPlayLog(USER, input(true))).rejects.toMatchObject({ statusCode: 409 });
  });

  it('un P2002 sin partida existente se relanza', async () => {
    const duplicate = new Prisma.PrismaClientKnownRequestError('duplicado', {
      code: 'P2002',
      clientVersion: 'test',
    });
    playLogCreateMock.mockRejectedValue(duplicate);
    await expect(createPlayLog(USER, input(true))).rejects.toBe(duplicate);
  });

  it('rechaza un id que no es UUID', () => {
    expect(
      createPlayLogSchema.safeParse({ id: 'abc', gameId: GAME, players: [{ userId: USER }] })
        .success,
    ).toBe(false);
  });
});
