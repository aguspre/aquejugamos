import type { FastifyInstance } from 'fastify';
import { authenticate, requireRegisteredUser } from '../../middleware/auth.js';
import { registerPushDeviceSchema, unregisterPushDeviceSchema } from './push.schemas.js';
import { registerPushDevice, unregisterPushDevice } from './push.service.js';

export async function pushRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', requireRegisteredUser);

  app.post('/devices', async (request, reply) => {
    const input = registerPushDeviceSchema.parse(request.body);
    await registerPushDevice(request.user.sub, input);
    return reply.status(204).send();
  });

  app.delete('/devices', async (request, reply) => {
    const { token } = unregisterPushDeviceSchema.parse(request.body);
    await unregisterPushDevice(request.user.sub, token);
    return reply.status(204).send();
  });
}
