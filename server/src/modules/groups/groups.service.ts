import { randomBytes, randomUUID } from 'node:crypto';
import { GroupRole, Prisma, UserGameStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { generateGroupInviteCode } from '../../utils/tokens.js';
import type {
  CreateGroupInput,
  CreateManagedMemberInput,
  UpdateManagedMemberInput,
} from './groups.schemas.js';

const USER_SUMMARY_SELECT = {
  id: true,
  displayName: true,
  avatarUrl: true,
  bggUsername: true,
} as const;

const MEMBER_USER_SELECT = {
  ...USER_SUMMARY_SELECT,
  isManaged: true,
  archivedAt: true,
} as const;

/** Máximo de perfiles sin cuenta activos (no archivados) por grupo. */
export const MAX_MANAGED_MEMBERS_PER_GROUP = 20;
/** Tope total (incluye archivados), para que archivar no habilite altas ilimitadas. */
export const MAX_MANAGED_MEMBERS_TOTAL_PER_GROUP = 100;

const MANAGED_EMAIL_DOMAIN = 'managed.aquejugamos.local';

async function generateUniqueInviteCode(groupName: string): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generateGroupInviteCode(groupName);
    const exists = await prisma.group.findUnique({
      where: { inviteCode: code },
      select: { id: true },
    });
    if (!exists) return code;
  }
  return generateGroupInviteCode('MESA');
}

const GROUP_DTO_INCLUDE = {
  members: {
    include: {
      user: { select: MEMBER_USER_SELECT },
    },
    orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
  },
  _count: {
    select: { sessions: true, playLogs: true },
  },
} satisfies Prisma.GroupInclude;

type GroupWithMembersAndCounts = Prisma.GroupGetPayload<{
  include: typeof GROUP_DTO_INCLUDE;
}>;

async function fetchGroupWithMembersAndCounts(groupId: string) {
  return prisma.group.findUnique({
    relationLoadStrategy: 'join',
    where: { id: groupId },
    include: GROUP_DTO_INCLUDE,
  });
}

function buildGroupDtoFromCounts(
  group: NonNullable<GroupWithMembersAndCounts>,
  ownedCountByUserId: Map<string, number>,
  distinctGamesCountByGroupId: Map<string, number>,
) {
  return {
    id: group.id,
    name: group.name,
    inviteCode: group.inviteCode,
    createdBy: group.createdBy,
    createdAt: group.createdAt,
    gamesCount: distinctGamesCountByGroupId.get(group.id) ?? 0,
    sessionsCount: group._count.sessions,
    playLogsCount: group._count.playLogs,
    members: group.members.map((m) => {
      const { isManaged, archivedAt, ...user } = m.user;
      return {
        role: m.role,
        joinedAt: m.joinedAt,
        ownedGamesCount: ownedCountByUserId.get(m.userId) ?? 0,
        isManaged,
        archived: archivedAt !== null,
        user: { ...user, isManaged },
      };
    }),
  };
}

async function fetchAggregatedOwnedCounts(
  groupIds: string[],
  userIds: string[],
): Promise<{
  ownedCountByUserId: Map<string, number>;
  distinctGamesCountByGroupId: Map<string, number>;
}> {
  const ownedCountByUserId = new Map<string, number>();
  const distinctGamesCountByGroupId = new Map<string, number>();

  if (groupIds.length === 0 || userIds.length === 0) {
    return { ownedCountByUserId, distinctGamesCountByGroupId };
  }

  const rows = await prisma.$queryRaw<{ kind: string; id: string; count: number }[]>`
    SELECT 'user' AS "kind", ug.user_id::text AS "id", COUNT(*)::int AS "count"
    FROM user_games ug
    INNER JOIN games g ON g.id = ug.game_id
    WHERE ug.user_id = ANY(${userIds}::uuid[])
      AND ug.status = 'owned'::"UserGameStatus"
      AND g.is_expansion = false
    GROUP BY ug.user_id
    UNION ALL
    SELECT 'group' AS "kind", gm.group_id::text AS "id", COUNT(DISTINCT ug.game_id)::int AS "count"
    FROM group_members gm
    INNER JOIN user_games ug
      ON ug.user_id = gm.user_id
     AND ug.status = 'owned'::"UserGameStatus"
    INNER JOIN games g
      ON g.id = ug.game_id
     AND g.is_expansion = false
    WHERE gm.group_id = ANY(${groupIds}::uuid[])
    GROUP BY gm.group_id
  `;

  for (const row of rows) {
    if (row.kind === 'user') {
      ownedCountByUserId.set(row.id, Number(row.count));
    } else {
      distinctGamesCountByGroupId.set(row.id, Number(row.count));
    }
  }

  return { ownedCountByUserId, distinctGamesCountByGroupId };
}

async function fetchUserGroupAggregatedCounts(
  userId: string,
  includeLibraryCount = false,
): Promise<{
  ownedCountByUserId: Map<string, number>;
  distinctGamesCountByGroupId: Map<string, number>;
  libraryCount: number;
}> {
  const ownedCountByUserId = new Map<string, number>();
  const distinctGamesCountByGroupId = new Map<string, number>();
  let libraryCount = 0;

  const libraryUnion = includeLibraryCount
    ? Prisma.sql`
        UNION ALL
        SELECT 'library' AS "kind", ${userId}::text AS "id", COUNT(*)::int AS "count"
        FROM user_games
        WHERE user_id = ${userId}::uuid
      `
    : Prisma.empty;

  const rows = await prisma.$queryRaw<{ kind: string; id: string; count: number }[]>`
    WITH my_groups AS (
      SELECT group_id FROM group_members WHERE user_id = ${userId}::uuid
    ),
    my_members AS (
      SELECT DISTINCT gm.user_id
      FROM group_members gm
      INNER JOIN my_groups mg ON mg.group_id = gm.group_id
    )
    SELECT 'user' AS "kind", ug.user_id::text AS "id", COUNT(*)::int AS "count"
    FROM user_games ug
    INNER JOIN my_members mm ON mm.user_id = ug.user_id
    INNER JOIN games g ON g.id = ug.game_id
    WHERE ug.status = 'owned'::"UserGameStatus"
      AND g.is_expansion = false
    GROUP BY ug.user_id
    UNION ALL
    SELECT 'group' AS "kind", gm.group_id::text AS "id", COUNT(DISTINCT ug.game_id)::int AS "count"
    FROM group_members gm
    INNER JOIN my_groups mg ON mg.group_id = gm.group_id
    INNER JOIN user_games ug
      ON ug.user_id = gm.user_id
     AND ug.status = 'owned'::"UserGameStatus"
    INNER JOIN games g
      ON g.id = ug.game_id
     AND g.is_expansion = false
    GROUP BY gm.group_id
    ${libraryUnion}
  `;

  for (const row of rows) {
    if (row.kind === 'user') {
      ownedCountByUserId.set(row.id, Number(row.count));
    } else if (row.kind === 'group') {
      distinctGamesCountByGroupId.set(row.id, Number(row.count));
    } else if (row.kind === 'library') {
      libraryCount = Number(row.count);
    }
  }

  return { ownedCountByUserId, distinctGamesCountByGroupId, libraryCount };
}

async function formatGroupDto(groupId: string) {
  const group = await fetchGroupWithMembersAndCounts(groupId);

  if (!group) {
    throw notFound('Grupo no encontrado', 'GROUP_NOT_FOUND');
  }

  const { ownedCountByUserId, distinctGamesCountByGroupId } =
    await fetchAggregatedOwnedCounts(
      [group.id],
      group.members.map((m) => m.userId),
    );

  return buildGroupDtoFromCounts(
    group,
    ownedCountByUserId,
    distinctGamesCountByGroupId,
  );
}

export async function assertGroupMember(userId: string, groupId: string) {
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
  });

  if (!membership) {
    throw forbidden('No pertenecés a este grupo', 'NOT_GROUP_MEMBER');
  }

  return membership;
}

export async function assertGroupAdmin(userId: string, groupId: string) {
  const membership = await assertGroupMember(userId, groupId);
  if (membership.role !== GroupRole.admin) {
    throw forbidden(
      'Solo los administradores del grupo pueden realizar esta acción',
      'GROUP_ADMIN_REQUIRED',
    );
  }
  return membership;
}

export async function listUserGroups(userId: string) {
  const { groups } = await listUserGroupsWithLibraryCount(userId, false);
  return groups;
}

export async function listUserGroupsWithLibraryCount(
  userId: string,
  includeLibraryCount = true,
) {
  const [memberships, { ownedCountByUserId, distinctGamesCountByGroupId, libraryCount }] =
    await Promise.all([
      prisma.groupMember.findMany({
        relationLoadStrategy: 'join',
        where: { userId },
        orderBy: { joinedAt: 'asc' },
        include: {
          group: {
            include: GROUP_DTO_INCLUDE,
          },
        },
      }),
      fetchUserGroupAggregatedCounts(userId, includeLibraryCount),
    ]);

  return {
    groups: memberships.map((m) =>
      buildGroupDtoFromCounts(
        m.group,
        ownedCountByUserId,
        distinctGamesCountByGroupId,
      ),
    ),
    libraryCount,
  };
}

export async function getGroupById(userId: string, groupId: string) {
  const group = await fetchGroupWithMembersAndCounts(groupId);

  if (!group) {
    throw notFound('Grupo no encontrado', 'GROUP_NOT_FOUND');
  }

  if (!group.members.some((m) => m.userId === userId)) {
    throw forbidden('No pertenecés a este grupo', 'NOT_GROUP_MEMBER');
  }

  const { ownedCountByUserId, distinctGamesCountByGroupId } =
    await fetchAggregatedOwnedCounts(
      [group.id],
      group.members.map((m) => m.userId),
    );

  return buildGroupDtoFromCounts(
    group,
    ownedCountByUserId,
    distinctGamesCountByGroupId,
  );
}

export async function createGroup(userId: string, input: CreateGroupInput) {
  const inviteCode = await generateUniqueInviteCode(input.name);

  const created = await prisma.group.create({
    data: {
      name: input.name,
      inviteCode,
      createdBy: userId,
      members: {
        create: {
          userId,
          role: GroupRole.admin,
        },
      },
    },
    select: { id: true },
  });

  return formatGroupDto(created.id);
}

export async function joinGroupByInviteCode(userId: string, inviteCode: string) {
  const group = await prisma.group.findFirst({
    where: {
      inviteCode: {
        equals: inviteCode,
        mode: 'insensitive',
      },
    },
    select: { id: true },
  });

  if (!group) {
    throw notFound(
      'No encontramos ningún grupo con ese código de invitación',
      'GROUP_INVITE_NOT_FOUND',
    );
  }

  const existing = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId: group.id, userId } },
  });

  if (!existing) {
    await prisma.groupMember.create({
      data: {
        groupId: group.id,
        userId,
        role: GroupRole.member,
      },
    });
  }

  return {
    group: await formatGroupDto(group.id),
    alreadyMember: Boolean(existing),
  };
}

export async function regenerateGroupInviteCode(actorId: string, groupId: string) {
  await assertGroupAdmin(actorId, groupId);

  const group = await prisma.group.findUnique({
    where: { id: groupId },
    select: { id: true, name: true },
  });

  if (!group) {
    throw notFound('Grupo no encontrado', 'GROUP_NOT_FOUND');
  }

  const inviteCode = await generateUniqueInviteCode(group.name);

  await prisma.group.update({
    where: { id: groupId },
    data: { inviteCode },
  });

  return { inviteCode };
}

export async function updateGroupMemberRole(
  actorId: string,
  groupId: string,
  targetUserId: string,
  role: GroupRole,
) {
  await assertGroupAdmin(actorId, groupId);

  const target = await prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId: targetUserId } },
    include: { user: { select: { isManaged: true } } },
  });

  if (!target) {
    throw notFound('El usuario no es miembro de este grupo', 'MEMBER_NOT_FOUND');
  }

  if (target.user.isManaged) {
    throw badRequest(
      'Un miembro sin cuenta no puede cambiar de rol',
      undefined,
      'MANAGED_MEMBER_ROLE_FORBIDDEN',
    );
  }

  if (target.role === GroupRole.admin && role === GroupRole.member) {
    const adminCount = await prisma.groupMember.count({
      where: { groupId, role: GroupRole.admin },
    });
    if (adminCount <= 1) {
      throw badRequest(
        'El grupo debe conservar al menos un administrador',
        undefined,
        'LAST_ADMIN_CANNOT_DEMOTE',
      );
    }
  }

  await prisma.groupMember.update({
    where: { groupId_userId: { groupId, userId: targetUserId } },
    data: { role },
  });

  return formatGroupDto(groupId);
}

export async function removeGroupMember(
  actorId: string,
  groupId: string,
  targetUserId: string,
): Promise<{
  groupDeleted: boolean;
  group?: Awaited<ReturnType<typeof formatGroupDto>>;
}> {
  const isSelf = actorId === targetUserId;
  if (!isSelf) {
    await assertGroupAdmin(actorId, groupId);
  } else {
    await assertGroupMember(actorId, groupId);
  }

  const members = await prisma.groupMember.findMany({
    where: { groupId },
    include: { user: { select: { isManaged: true } } },
  });

  const target = members.find((m) => m.userId === targetUserId);
  if (!target) {
    throw notFound('El usuario no es miembro de este grupo', 'MEMBER_NOT_FOUND');
  }

  // Perfil sin cuenta: solo un admin lo elimina (isSelf es imposible: no tiene login),
  // y únicamente si no participó en partidas; si no, hay que archivarlo.
  if (target.user.isManaged) {
    // Borrado atómico y acotado: solo perfiles administrados de este grupo y sin
    // partidas (evita la carrera count→delete que borraría jugadores en cascada).
    const { count } = await prisma.user.deleteMany({
      where: {
        id: targetUserId,
        isManaged: true,
        managedGroupId: groupId,
        playLogEntries: { none: {} },
      },
    });
    if (count === 0) {
      throw conflict(
        'Este miembro sin cuenta tiene partidas registradas. Archivalo para ocultarlo sin perder el historial.',
        'MANAGED_MEMBER_HAS_PLAYS',
      );
    }
    return { groupDeleted: false, group: await formatGroupDto(groupId) };
  }

  // Los perfiles sin cuenta no cuentan: si se va la última persona real, se borra
  // el grupo (y sus perfiles sin cuenta por cascade).
  const realMembersCount = members.filter((m) => !m.user.isManaged).length;
  if (realMembersCount === 1) {
    await prisma.group.delete({ where: { id: groupId } });
    return { groupDeleted: true };
  }

  if (target.role === GroupRole.admin) {
    const otherAdmins = members.filter(
      (m) => m.userId !== targetUserId && m.role === GroupRole.admin,
    );
    if (otherAdmins.length === 0) {
      throw badRequest(
        'Asigná otro administrador antes de salir del grupo',
        undefined,
        'LAST_ADMIN_CANNOT_LEAVE',
      );
    }
  }

  if (!isSelf) {
    const groupSeries = await prisma.sessionSeries.findMany({
      where: { groupId },
      select: { id: true },
    });

    await prisma.$transaction([
      prisma.groupMember.delete({
        where: { groupId_userId: { groupId, userId: targetUserId } },
      }),
      ...groupSeries.map((s) =>
        prisma.sessionSeries.update({
          where: { id: s.id },
          data: { shareToken: randomBytes(12).toString('base64url') },
        }),
      ),
    ]);

    return {
      groupDeleted: false,
      group: await formatGroupDto(groupId),
    };
  }

  await prisma.groupMember.delete({
    where: { groupId_userId: { groupId, userId: targetUserId } },
  });

  return { groupDeleted: false };
}

function normalizeDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

async function assertManagedNameAvailable(
  tx: Prisma.TransactionClient,
  groupId: string,
  displayName: string,
  excludeUserId?: string,
) {
  const duplicate = await tx.user.findFirst({
    where: {
      isManaged: true,
      managedGroupId: groupId,
      archivedAt: null,
      displayName: { equals: displayName, mode: 'insensitive' },
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
    select: { id: true },
  });
  if (duplicate) {
    throw conflict(
      'Ya hay un miembro sin cuenta con ese nombre en el grupo',
      'MANAGED_MEMBER_DUPLICATE_NAME',
    );
  }
}

/**
 * Crea un perfil sin cuenta (sin login) dentro del grupo. Cualquier miembro
 * registrado puede hacerlo, para poder anotarlo como jugador en partidas.
 */
export async function createManagedMember(
  actorId: string,
  groupId: string,
  input: CreateManagedMemberInput,
) {
  await assertGroupMember(actorId, groupId);
  const displayName = normalizeDisplayName(input.displayName);

  const createdUserId = await prisma.$transaction(
    async (tx) => {
      // Serializa altas concurrentes en el mismo grupo para respetar el límite.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM groups WHERE id = ${groupId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw notFound('Grupo no encontrado', 'GROUP_NOT_FOUND');
      }

      const [activeCount, totalCount] = await Promise.all([
        tx.user.count({
          where: { isManaged: true, managedGroupId: groupId, archivedAt: null },
        }),
        tx.user.count({ where: { isManaged: true, managedGroupId: groupId } }),
      ]);
      if (
        activeCount >= MAX_MANAGED_MEMBERS_PER_GROUP ||
        totalCount >= MAX_MANAGED_MEMBERS_TOTAL_PER_GROUP
      ) {
        throw badRequest(
          `El grupo ya tiene el máximo de ${MAX_MANAGED_MEMBERS_PER_GROUP} miembros sin cuenta`,
          { max: MAX_MANAGED_MEMBERS_PER_GROUP },
          'MANAGED_MEMBER_LIMIT_REACHED',
        );
      }

      await assertManagedNameAvailable(tx, groupId, displayName);

      const user = await tx.user.create({
        data: {
          email: `managed+${randomUUID()}@${MANAGED_EMAIL_DOMAIN}`,
          displayName,
          isManaged: true,
          managedGroupId: groupId,
          managedById: actorId,
          groupMemberships: {
            create: { groupId, role: GroupRole.member },
          },
        },
        select: { id: true },
      });
      return user.id;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );

  const group = await formatGroupDto(groupId);
  const member = group.members.find((m) => m.user.id === createdUserId)!;
  return { group, member };
}

/** Renombra o archiva/restaura un perfil sin cuenta. Solo admins del grupo. */
export async function updateManagedMember(
  actorId: string,
  groupId: string,
  targetUserId: string,
  input: UpdateManagedMemberInput,
) {
  await assertGroupAdmin(actorId, groupId);

  await prisma.$transaction(async (tx) => {
    // Mismo lock que el alta: serializa límite y nombre único. El estado del
    // perfil se lee después del lock para no decidir con datos viejos.
    await tx.$queryRaw`SELECT id FROM groups WHERE id = ${groupId}::uuid FOR UPDATE`;

    const target = await tx.user.findFirst({
      where: { id: targetUserId, isManaged: true, managedGroupId: groupId },
      select: { id: true, displayName: true, archivedAt: true },
    });
    if (!target) {
      throw notFound(
        'Miembro sin cuenta no encontrado en este grupo',
        'MANAGED_MEMBER_NOT_FOUND',
      );
    }

    const nextName =
      input.displayName !== undefined
        ? normalizeDisplayName(input.displayName)
        : target.displayName;
    const nextArchived =
      input.archived !== undefined ? input.archived : target.archivedAt !== null;

    // Al restaurar no se puede superar el límite de activos.
    if (!nextArchived && target.archivedAt !== null) {
      const activeCount = await tx.user.count({
        where: { isManaged: true, managedGroupId: groupId, archivedAt: null },
      });
      if (activeCount >= MAX_MANAGED_MEMBERS_PER_GROUP) {
        throw badRequest(
          `El grupo ya tiene el máximo de ${MAX_MANAGED_MEMBERS_PER_GROUP} miembros sin cuenta activos`,
          { max: MAX_MANAGED_MEMBERS_PER_GROUP },
          'MANAGED_MEMBER_LIMIT_REACHED',
        );
      }
    }
    // Activo (o restaurado): el nombre no puede chocar con otro activo.
    if (!nextArchived) {
      await assertManagedNameAvailable(tx, groupId, nextName, target.id);
    }
    await tx.user.update({
      where: { id: target.id },
      data: {
        displayName: nextName,
        archivedAt: nextArchived ? (target.archivedAt ?? new Date()) : null,
      },
    });
  });

  return formatGroupDto(groupId);
}

const GROUP_GAMES_LIMIT = 600;

/**
 * Juegos presentes en la ludoteca de cualquier miembro del grupo con estado «tengo» (owned).
 * Sirve para registrar partidas con todo el catálogo disponible del grupo.
 */
export async function listGroupGames(userId: string, groupId: string) {
  await assertGroupMember(userId, groupId);

  const games = await prisma.game.findMany({
    where: {
      userGames: {
        some: {
          status: UserGameStatus.owned,
          user: { groupMemberships: { some: { groupId } } },
        },
      },
    },
    select: {
      id: true,
      bggId: true,
      name: true,
      yearPublished: true,
      imageUrl: true,
      thumbnailUrl: true,
      minPlayers: true,
      maxPlayers: true,
      playingTimeMinutes: true,
      weight: true,
      bggRating: true,
      isExpansion: true,
      userGames: {
        where: {
          status: UserGameStatus.owned,
          user: { groupMemberships: { some: { groupId } } },
        },
        select: { userId: true },
      },
    },
    orderBy: { name: 'asc' },
    take: GROUP_GAMES_LIMIT,
  });

  return games.map(({ userGames, weight, bggRating, ...game }) => ({
    ...game,
    weight: weight !== null ? Number(weight) : null,
    bggRating: bggRating !== null ? Number(bggRating) : null,
    ownerIds: userGames.map((ug) => ug.userId),
  }));
}
