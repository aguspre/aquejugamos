import type { FastifyInstance } from 'fastify';
import { authenticate, requireRegisteredUser } from '../../middleware/auth.js';
import {
  createGroupSchema,
  createManagedMemberSchema,
  groupIdParamsSchema,
  groupMemberParamsSchema,
  joinGroupSchema,
  updateManagedMemberSchema,
  updateMemberRoleSchema,
} from './groups.schemas.js';
import {
  createGroup,
  createManagedMember,
  getGroupById,
  joinGroupByInviteCode,
  listGroupGames,
  listUserGroups,
  regenerateGroupInviteCode,
  removeGroupMember,
  updateGroupMemberRole,
  updateManagedMember,
} from './groups.service.js';

export async function groupRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', requireRegisteredUser);

  app.get('/', async (request) => {
    const groups = await listUserGroups(request.user.sub);
    return { groups };
  });

  app.post('/', async (request, reply) => {
    const input = createGroupSchema.parse(request.body);
    const group = await createGroup(request.user.sub, input);
    return reply.status(201).send({ group });
  });

  app.post('/join', async (request) => {
    const { inviteCode } = joinGroupSchema.parse(request.body);
    return joinGroupByInviteCode(request.user.sub, inviteCode);
  });

  app.get('/:groupId', async (request) => {
    const { groupId } = groupIdParamsSchema.parse(request.params);
    const group = await getGroupById(request.user.sub, groupId);
    return { group };
  });

  app.get('/:groupId/games', async (request) => {
    const { groupId } = groupIdParamsSchema.parse(request.params);
    const games = await listGroupGames(request.user.sub, groupId);
    return { games };
  });

  app.post('/:groupId/regenerate-code', async (request) => {
    const { groupId } = groupIdParamsSchema.parse(request.params);
    return regenerateGroupInviteCode(request.user.sub, groupId);
  });

  app.patch('/:groupId/members/:userId', async (request) => {
    const { groupId, userId } = groupMemberParamsSchema.parse(request.params);
    const { role } = updateMemberRoleSchema.parse(request.body);
    const group = await updateGroupMemberRole(
      request.user.sub,
      groupId,
      userId,
      role,
    );
    return { group };
  });

  app.post('/:groupId/managed-members', async (request, reply) => {
    const { groupId } = groupIdParamsSchema.parse(request.params);
    const input = createManagedMemberSchema.parse(request.body);
    const result = await createManagedMember(request.user.sub, groupId, input);
    return reply.status(201).send(result);
  });

  app.patch('/:groupId/managed-members/:userId', async (request) => {
    const { groupId, userId } = groupMemberParamsSchema.parse(request.params);
    const input = updateManagedMemberSchema.parse(request.body);
    const group = await updateManagedMember(request.user.sub, groupId, userId, input);
    return { group };
  });

  app.delete('/:groupId/members/:userId', async (request) => {
    const { groupId, userId } = groupMemberParamsSchema.parse(request.params);
    return removeGroupMember(request.user.sub, groupId, userId);
  });
}
