import { GroupRole } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const playLogFindUniqueMock = vi.fn();
const playLogUpdateMock = vi.fn();
const playLogPlayerDeleteManyMock = vi.fn();
const groupMemberFindUniqueMock = vi.fn();
const gameFindUniqueMock = vi.fn();
const userFindManyMock = vi.fn();
const upsertGamesFromBggMock = vi.fn();
const groupMemberFindManyMock = vi.fn();
const playLogPlayerFindManyMock = vi.fn();

const txMock = {
  playLogPlayer: { deleteMany: (...a: unknown[]) => playLogPlayerDeleteManyMock(...a) },
  playLog: { update: (...a: unknown[]) => playLogUpdateMock(...a) },
};

vi.mock('../../../config/prisma.js', () => ({
  prisma: {
    $transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
    playLog: { findUnique: (...a: unknown[]) => playLogFindUniqueMock(...a) },
    groupMember: {
      findUnique: (...a: unknown[]) => groupMemberFindUniqueMock(...a),
      findMany: (...a: unknown[]) => groupMemberFindManyMock(...a),
    },
    playLogPlayer: { findMany: (...a: unknown[]) => playLogPlayerFindManyMock(...a) },
    game: {
      findUnique: (...a: unknown[]) => gameFindUniqueMock(...a),
      findUniqueOrThrow: (...a: unknown[]) => gameFindUniqueMock(...a),
    },
    user: { findMany: (...a: unknown[]) => userFindManyMock(...a) },
  },
}));

vi.mock('../../bgg/bgg.service.js', () => ({
  upsertGamesFromBgg: (...a: unknown[]) => upsertGamesFromBggMock(...a),
}));
vi.mock('../../bgg/bgg.guard.js', () => ({
  getBggGuard: () => ({ assertUpstreamImportRateLimit: vi.fn() }),
}));
vi.mock('../../groups/groups.service.js', () => ({ assertGroupMember: vi.fn() }));
vi.mock('../../sessions/sessions.service.js', () => ({ assertSessionAccess: vi.fn() }));

import { updatePlayLogSchema } from '../play-logs.schemas.js';
import { updatePlayLog } from '../play-logs.service.js';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const LOG = '33333333-3333-4333-8333-333333333333';
const GAME = '44444444-4444-4444-8444-444444444444';
const GROUP = '55555555-5555-4555-8555-555555555555';

const body = updatePlayLogSchema.parse({
  gameId: GAME,
  players: [{ userId: USER, score: 10, isWinner: true }],
});

describe('updatePlayLogSchema', () => {
  it('exige gameId o bggId', () => {
    expect(updatePlayLogSchema.safeParse({ players: [{ userId: USER }] }).success).toBe(false);
    expect(
      updatePlayLogSchema.safeParse({ bggId: 123, players: [{ userId: USER }] }).success,
    ).toBe(true);
  });
});

describe('updatePlayLog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gameFindUniqueMock.mockResolvedValue({ id: GAME, playingTimeMinutes: 45 });
    userFindManyMock.mockResolvedValue([{ id: USER }]);
    groupMemberFindManyMock.mockResolvedValue([{ userId: USER }]);
    playLogPlayerFindManyMock.mockResolvedValue([]);
    playLogUpdateMock.mockResolvedValue({
      id: LOG,
      players: [],
      game: { weight: null, bggRating: null },
      session: null,
      group: null,
      creator: { id: USER },
    });
  });

  it('rechaza si la partida no existe', async () => {
    playLogFindUniqueMock.mockResolvedValue(null);
    await expect(updatePlayLog(USER, LOG, body)).rejects.toMatchObject({
      code: 'PLAY_LOG_NOT_FOUND',
    });
  });

  it('rechaza a un miembro que no creó la partida ni es admin', async () => {
    playLogFindUniqueMock.mockResolvedValue({ id: LOG, createdBy: OTHER, groupId: GROUP });
    groupMemberFindUniqueMock.mockResolvedValue({ role: GroupRole.member });
    await expect(updatePlayLog(USER, LOG, body)).rejects.toMatchObject({
      code: 'PLAY_LOG_EDIT_FORBIDDEN',
    });
    expect(playLogUpdateMock).not.toHaveBeenCalled();
  });

  it('permite al creador y reemplaza los jugadores', async () => {
    playLogFindUniqueMock.mockResolvedValue({ id: LOG, createdBy: USER, groupId: GROUP });
    await updatePlayLog(USER, LOG, body);
    expect(playLogPlayerDeleteManyMock).toHaveBeenCalledWith({ where: { playLogId: LOG } });
    expect(playLogUpdateMock).toHaveBeenCalledTimes(1);
  });

  it('rechaza jugadores que no son miembros del grupo del log', async () => {
    playLogFindUniqueMock.mockResolvedValue({ id: LOG, createdBy: USER, groupId: GROUP });
    groupMemberFindManyMock.mockResolvedValue([]);
    await expect(updatePlayLog(USER, LOG, body)).rejects.toMatchObject({
      code: 'PLAYERS_NOT_IN_GROUP',
    });
    expect(playLogUpdateMock).not.toHaveBeenCalled();
  });

  it('permite a un admin del grupo', async () => {
    playLogFindUniqueMock.mockResolvedValue({ id: LOG, createdBy: OTHER, groupId: GROUP });
    groupMemberFindUniqueMock.mockResolvedValue({ role: GroupRole.admin });
    await updatePlayLog(USER, LOG, body);
    expect(playLogUpdateMock).toHaveBeenCalledTimes(1);
  });

  describe('jugadores sin cuenta', () => {
    const ABUELA = '66666666-6666-4666-8666-666666666666';
    const OTHER_GROUP = '77777777-7777-4777-8777-777777777777';
    const withAbuela = updatePlayLogSchema.parse({
      gameId: GAME,
      players: [{ userId: USER }, { userId: ABUELA }],
    });
    const abuela = (over: Record<string, unknown> = {}) => ({
      id: ABUELA,
      isManaged: true,
      managedGroupId: GROUP,
      archivedAt: null,
      ...over,
    });

    beforeEach(() => {
      playLogFindUniqueMock.mockResolvedValue({ id: LOG, createdBy: USER, groupId: GROUP });
      groupMemberFindManyMock.mockResolvedValue([{ userId: USER }, { userId: ABUELA }]);
    });

    it('acepta un perfil del mismo grupo', async () => {
      userFindManyMock.mockResolvedValue([{ id: USER }, abuela()]);
      await updatePlayLog(USER, LOG, withAbuela);
      expect(playLogUpdateMock).toHaveBeenCalledTimes(1);
    });

    it('rechaza sumar un perfil archivado', async () => {
      userFindManyMock.mockResolvedValue([{ id: USER }, abuela({ archivedAt: new Date() })]);
      await expect(updatePlayLog(USER, LOG, withAbuela)).rejects.toMatchObject({
        code: 'INVALID_MANAGED_PLAYERS',
      });
    });

    it('conserva un perfil archivado que ya estaba en la partida', async () => {
      userFindManyMock.mockResolvedValue([{ id: USER }, abuela({ archivedAt: new Date() })]);
      playLogPlayerFindManyMock.mockResolvedValue([{ userId: USER }, { userId: ABUELA }]);
      await updatePlayLog(USER, LOG, withAbuela);
      expect(playLogUpdateMock).toHaveBeenCalledTimes(1);
    });

    it('rechaza un perfil de otro grupo', async () => {
      userFindManyMock.mockResolvedValue([{ id: USER }, abuela({ managedGroupId: OTHER_GROUP })]);
      await expect(updatePlayLog(USER, LOG, withAbuela)).rejects.toMatchObject({
        code: 'INVALID_MANAGED_PLAYERS',
      });
    });

    it('partida personal: exige ser miembro del grupo del perfil', async () => {
      playLogFindUniqueMock.mockResolvedValue({ id: LOG, createdBy: USER, groupId: null });
      userFindManyMock.mockResolvedValue([{ id: USER }, abuela({ managedGroupId: OTHER_GROUP })]);
      groupMemberFindManyMock.mockResolvedValue([]);
      await expect(updatePlayLog(USER, LOG, withAbuela)).rejects.toMatchObject({
        code: 'INVALID_MANAGED_PLAYERS',
      });

      groupMemberFindManyMock.mockResolvedValue([{ groupId: OTHER_GROUP }]);
      await updatePlayLog(USER, LOG, withAbuela);
      expect(playLogUpdateMock).toHaveBeenCalledTimes(1);
    });
  });

  it('importa desde BGG cuando se indica bggId', async () => {
    playLogFindUniqueMock.mockResolvedValue({ id: LOG, createdBy: USER, groupId: null });
    upsertGamesFromBggMock.mockResolvedValue({
      gamesByBggId: new Map([[777, { id: GAME, bggId: 777 }]]),
    });
    await updatePlayLog(
      USER,
      LOG,
      updatePlayLogSchema.parse({ bggId: 777, players: [{ userId: USER }] }),
    );
    expect(upsertGamesFromBggMock).toHaveBeenCalledWith([777], expect.any(Object));
  });
});
