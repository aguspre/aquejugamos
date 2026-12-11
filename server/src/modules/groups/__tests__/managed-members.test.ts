import { GroupRole } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const groupMemberFindUniqueMock = vi.fn();
const groupMemberFindManyMock = vi.fn();
const groupFindUniqueMock = vi.fn();
const groupDeleteMock = vi.fn();
const userCountMock = vi.fn();
const userFindFirstMock = vi.fn();
const userCreateMock = vi.fn();
const userUpdateMock = vi.fn();
const userDeleteManyMock = vi.fn();
const queryRawMock = vi.fn();

const txMock = {
  $queryRaw: (...a: unknown[]) => queryRawMock(...a),
  user: {
    count: (...a: unknown[]) => userCountMock(...a),
    findFirst: (...a: unknown[]) => userFindFirstMock(...a),
    create: (...a: unknown[]) => userCreateMock(...a),
    update: (...a: unknown[]) => userUpdateMock(...a),
  },
};

vi.mock('../../../config/prisma.js', () => ({
  prisma: {
    $transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
    $queryRaw: (...a: unknown[]) => queryRawMock(...a),
    groupMember: {
      findUnique: (...a: unknown[]) => groupMemberFindUniqueMock(...a),
      findMany: (...a: unknown[]) => groupMemberFindManyMock(...a),
    },
    group: {
      findUnique: (...a: unknown[]) => groupFindUniqueMock(...a),
      delete: (...a: unknown[]) => groupDeleteMock(...a),
    },
    user: {
      findFirst: (...a: unknown[]) => userFindFirstMock(...a),
      deleteMany: (...a: unknown[]) => userDeleteManyMock(...a),
    },
  },
}));

import {
  createManagedMemberSchema,
  updateManagedMemberSchema,
} from '../groups.schemas.js';
import {
  MAX_MANAGED_MEMBERS_PER_GROUP,
  createManagedMember,
  removeGroupMember,
  updateGroupMemberRole,
  updateManagedMember,
} from '../groups.service.js';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const ABUELA = '33333333-3333-4333-8333-333333333333';
const GROUP = '55555555-5555-4555-8555-555555555555';

function groupRow(extraMembers: unknown[] = []) {
  return {
    id: GROUP,
    name: 'Familia',
    inviteCode: 'FAM123',
    createdBy: ADMIN,
    createdAt: new Date(),
    _count: { sessions: 0, playLogs: 0 },
    members: [
      {
        userId: ADMIN,
        role: GroupRole.admin,
        joinedAt: new Date(),
        user: { id: ADMIN, displayName: 'Yo', avatarUrl: null, bggUsername: null, isManaged: false, archivedAt: null },
      },
      ...extraMembers,
    ],
  };
}

const abuelaMember = {
  userId: ABUELA,
  role: GroupRole.member,
  joinedAt: new Date(),
  user: {
    id: ABUELA,
    displayName: 'Abuela Marta',
    avatarUrl: null,
    bggUsername: null,
    isManaged: true,
    archivedAt: null,
  },
};

function membershipAs(role: GroupRole) {
  return { groupId: GROUP, userId: 'x', role, joinedAt: new Date() };
}

beforeEach(() => {
  vi.clearAllMocks();
  queryRawMock.mockResolvedValue([]);
  groupFindUniqueMock.mockResolvedValue(groupRow([abuelaMember]));
});

describe('schemas', () => {
  it('normaliza y valida el nombre', () => {
    expect(createManagedMemberSchema.parse({ displayName: '  Abuela  ' }).displayName).toBe('Abuela');
    expect(createManagedMemberSchema.safeParse({ displayName: '   ' }).success).toBe(false);
    expect(createManagedMemberSchema.safeParse({ displayName: 'x'.repeat(41) }).success).toBe(false);
  });

  it('update exige al menos un cambio', () => {
    expect(updateManagedMemberSchema.safeParse({}).success).toBe(false);
    expect(updateManagedMemberSchema.safeParse({ archived: true }).success).toBe(true);
  });
});

describe('createManagedMember', () => {
  it('cualquier miembro puede crear; queda como member, sin login y con DTO marcado', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.member));
    queryRawMock.mockResolvedValueOnce([{ id: GROUP }]);
    userCountMock.mockResolvedValue(0);
    userFindFirstMock.mockResolvedValue(null);
    userCreateMock.mockResolvedValue({ id: ABUELA });

    const { member, group } = await createManagedMember(MEMBER, GROUP, {
      displayName: 'Abuela   Marta',
    });

    const data = userCreateMock.mock.calls[0]![0].data;
    expect(data.displayName).toBe('Abuela Marta');
    expect(data.isManaged).toBe(true);
    expect(data.managedGroupId).toBe(GROUP);
    expect(data.managedById).toBe(MEMBER);
    expect(data.email).toMatch(/^managed\+.+@managed\.aquejugamos\.local$/);
    expect(data).not.toHaveProperty('passwordHash');
    expect(data).not.toHaveProperty('firebaseUid');
    expect(data.groupMemberships.create).toEqual({ groupId: GROUP, role: GroupRole.member });

    expect(member.isManaged).toBe(true);
    expect(member.archived).toBe(false);
    expect(member.user.isManaged).toBe(true);
    expect(group.members.find((m) => m.user.id === ADMIN)?.isManaged).toBe(false);
  });

  it('rechaza a quien no es miembro', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(null);
    await expect(
      createManagedMember(MEMBER, GROUP, { displayName: 'Abuela' }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'NOT_GROUP_MEMBER' });
    expect(userCreateMock).not.toHaveBeenCalled();
  });

  it('respeta el límite por grupo', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.member));
    queryRawMock.mockResolvedValueOnce([{ id: GROUP }]);
    userCountMock.mockResolvedValue(MAX_MANAGED_MEMBERS_PER_GROUP);
    await expect(
      createManagedMember(MEMBER, GROUP, { displayName: 'Abuela' }),
    ).rejects.toMatchObject({ code: 'MANAGED_MEMBER_LIMIT_REACHED' });
    expect(userCreateMock).not.toHaveBeenCalled();
  });

  it('cuenta solo activos para el límite (archivados no bloquean)', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.member));
    queryRawMock.mockResolvedValueOnce([{ id: GROUP }]);
    userCountMock.mockImplementation(async ({ where }: { where: { archivedAt?: null } }) =>
      'archivedAt' in where ? 3 : 40,
    );
    userFindFirstMock.mockResolvedValue(null);
    userCreateMock.mockResolvedValue({ id: ABUELA });
    await createManagedMember(MEMBER, GROUP, { displayName: 'Abuela' });
    expect(userCreateMock).toHaveBeenCalled();
  });

  it('404 si el grupo desaparece antes del lock', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.member));
    queryRawMock.mockResolvedValueOnce([]);
    await expect(
      createManagedMember(MEMBER, GROUP, { displayName: 'Abuela' }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'GROUP_NOT_FOUND' });
  });

  it('rechaza nombres duplicados entre activos', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.member));
    queryRawMock.mockResolvedValueOnce([{ id: GROUP }]);
    userCountMock.mockResolvedValue(1);
    userFindFirstMock.mockResolvedValue({ id: ABUELA });
    await expect(
      createManagedMember(MEMBER, GROUP, { displayName: 'abuela marta' }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'MANAGED_MEMBER_DUPLICATE_NAME' });
  });
});

describe('updateManagedMember', () => {
  it('solo admins', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.member));
    await expect(
      updateManagedMember(MEMBER, GROUP, ABUELA, { archived: true }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'GROUP_ADMIN_REQUIRED' });
  });

  it('404 si el perfil no es administrado de este grupo', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.admin));
    userFindFirstMock.mockResolvedValueOnce(null);
    await expect(
      updateManagedMember(ADMIN, GROUP, MEMBER, { displayName: 'Hack' }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'MANAGED_MEMBER_NOT_FOUND' });
    expect(userFindFirstMock.mock.calls[0]![0].where).toMatchObject({
      id: MEMBER,
      isManaged: true,
      managedGroupId: GROUP,
    });
  });

  it('archiva sin validar nombre y restaura validándolo', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.admin));
    userFindFirstMock.mockResolvedValueOnce({ id: ABUELA, displayName: 'Abuela', archivedAt: null });
    await updateManagedMember(ADMIN, GROUP, ABUELA, { archived: true });
    expect(userUpdateMock.mock.calls[0]![0].data.archivedAt).toBeInstanceOf(Date);
    expect(userFindFirstMock).toHaveBeenCalledTimes(1);

    userFindFirstMock
      .mockResolvedValueOnce({ id: ABUELA, displayName: 'Abuela', archivedAt: new Date() })
      .mockResolvedValueOnce(null);
    await updateManagedMember(ADMIN, GROUP, ABUELA, { archived: false });
    expect(userUpdateMock.mock.calls[1]![0].data.archivedAt).toBeNull();
    expect(userFindFirstMock).toHaveBeenCalledTimes(3);
  });
});

describe('updateManagedMember: restaurar', () => {
  it('respeta el límite de activos al restaurar', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.admin));
    userFindFirstMock.mockResolvedValueOnce({ id: ABUELA, displayName: 'Abuela', archivedAt: new Date() });
    userCountMock.mockResolvedValue(MAX_MANAGED_MEMBERS_PER_GROUP);
    await expect(
      updateManagedMember(ADMIN, GROUP, ABUELA, { archived: false }),
    ).rejects.toMatchObject({ code: 'MANAGED_MEMBER_LIMIT_REACHED' });
    expect(userUpdateMock).not.toHaveBeenCalled();
  });
});

describe('updateGroupMemberRole', () => {
  it('no permite promover a un miembro sin cuenta', async () => {
    groupMemberFindUniqueMock
      .mockResolvedValueOnce(membershipAs(GroupRole.admin))
      .mockResolvedValueOnce({ ...membershipAs(GroupRole.member), user: { isManaged: true } });
    await expect(
      updateGroupMemberRole(ADMIN, GROUP, ABUELA, GroupRole.admin),
    ).rejects.toMatchObject({ code: 'MANAGED_MEMBER_ROLE_FORBIDDEN' });
  });
});

describe('removeGroupMember', () => {
  const members = [
    { userId: ADMIN, role: GroupRole.admin, user: { isManaged: false } },
    { userId: ABUELA, role: GroupRole.member, user: { isManaged: true } },
  ];

  it('perfil sin cuenta con partidas → 409 (borrado atómico no borra nada)', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.admin));
    groupMemberFindManyMock.mockResolvedValue(members);
    userDeleteManyMock.mockResolvedValue({ count: 0 });
    await expect(removeGroupMember(ADMIN, GROUP, ABUELA)).rejects.toMatchObject({
      statusCode: 409,
      code: 'MANAGED_MEMBER_HAS_PLAYS',
    });
  });

  it('perfil sin cuenta sin partidas → borrado acotado al grupo y sin partidas', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.admin));
    groupMemberFindManyMock.mockResolvedValue(members);
    userDeleteManyMock.mockResolvedValue({ count: 1 });
    groupFindUniqueMock.mockResolvedValue(groupRow());
    const result = await removeGroupMember(ADMIN, GROUP, ABUELA);
    expect(userDeleteManyMock).toHaveBeenCalledWith({
      where: {
        id: ABUELA,
        isManaged: true,
        managedGroupId: GROUP,
        playLogEntries: { none: {} },
      },
    });
    expect(result.groupDeleted).toBe(false);
  });

  it('un miembro común no puede borrar perfiles sin cuenta', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.member));
    await expect(removeGroupMember(MEMBER, GROUP, ABUELA)).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('si se va la última persona real, se borra el grupo aunque queden perfiles sin cuenta', async () => {
    groupMemberFindUniqueMock.mockResolvedValue(membershipAs(GroupRole.admin));
    groupMemberFindManyMock.mockResolvedValue(members);
    const result = await removeGroupMember(ADMIN, GROUP, ADMIN);
    expect(groupDeleteMock).toHaveBeenCalledWith({ where: { id: GROUP } });
    expect(result.groupDeleted).toBe(true);
  });
});
