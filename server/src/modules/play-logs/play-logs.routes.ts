import type { FastifyInstance } from 'fastify';
import { authenticate, requireRegisteredUser } from '../../middleware/auth.js';
import { notifyPlayLogCreated } from '../push/push.notifications.js';
import {
  createPlayLogSchema,
  groupStatsParamsSchema,
  listPlayLogsQuerySchema,
  playLogIdParamsSchema,
  updatePlayLogSchema,
} from './play-logs.schemas.js';
import {
  createPlayLog,
  deletePlayLog,
  getGroupStats,
  listPlayLogs,
  updatePlayLog,
} from './play-logs.service.js';

export async function playLogRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', requireRegisteredUser);

  app.get('/', async (request) => {
    const query = listPlayLogsQuerySchema.parse(request.query);
    const playLogs = await listPlayLogs(request.user.sub, query);
    return { playLogs };
  });

  app.post('/', async (request, reply) => {
    const input = createPlayLogSchema.parse(request.body);
    const { playLog, created } = await createPlayLog(request.user.sub, input);
    // Un reintento de la app sin conexión no vuelve a avisar.
    if (!created) return reply.status(200).send({ playLog });
    await notifyPlayLogCreated(playLog.id, request.user.sub);
    return reply.status(201).send({ playLog });
  });

  app.get('/stats/:groupId', async (request) => {
    const { groupId } = groupStatsParamsSchema.parse(request.params);
    const stats = await getGroupStats(request.user.sub, groupId);
    return { stats };
  });

  app.patch('/:playLogId', async (request) => {
    const { playLogId } = playLogIdParamsSchema.parse(request.params);
    const input = updatePlayLogSchema.parse(request.body);
    const playLog = await updatePlayLog(request.user.sub, playLogId, input);
    return { playLog };
  });

  app.delete('/:playLogId', async (request, reply) => {
    const { playLogId } = playLogIdParamsSchema.parse(request.params);
    await deletePlayLog(request.user.sub, playLogId);
    return reply.status(204).send();
  });
}
