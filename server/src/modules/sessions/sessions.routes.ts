import type { FastifyInstance, FastifyRequest } from 'fastify';
import { authenticate, requireRegisteredUser } from '../../middleware/auth.js';
import {
  notifySessionCreated,
  notifySessionStatusChanged,
} from '../push/push.notifications.js';
import {
  castVoteSchema,
  createProposalSchema,
  createSessionSchema,
  joinSeriesSchema,
  joinSessionSchema,
  listSessionsQuerySchema,
  proposalParamsSchema,
  seriesIdParamsSchema,
  sessionIdParamsSchema,
  sessionPoolQuerySchema,
  updateProposalStatusSchema,
  updateRsvpSchema,
  updateSeriesSchema,
  updateSessionSchema,
  updateSessionStatusSchema,
} from './sessions.schemas.js';
import {
  advanceSeriesToNextOccurrence,
  castVote,
  createSession,
  deleteSession,
  deleteSessionProposal,
  getSessionCombinedPool,
  getSessionDetail,
  joinSeriesByShareToken,
  joinSessionByInviteToken,
  listUserSessions,
  proposeGameForSession,
  removeVote,
  updateParticipantRsvp,
  updateProposalStatus,
  updateSession,
  updateSessionSeries,
  updateSessionStatusWithChange,
  type SessionAccessScope,
} from './sessions.service.js';

function getSessionScope(request: FastifyRequest): SessionAccessScope | undefined {
  if (!request.user?.isGuest) return undefined;
  return {
    isGuest: true,
    guestGroupId: request.user.guestGroupId,
    guestSessionId: request.user.guestSessionId,
  };
}

export async function sessionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/', async (request) => {
    const query = listSessionsQuerySchema.parse(request.query);
    const sessions = await listUserSessions(
      request.user.sub,
      query,
      getSessionScope(request),
    );
    return { sessions };
  });

  app.post('/', { preHandler: [requireRegisteredUser] }, async (request, reply) => {
    const input = createSessionSchema.parse(request.body);
    const session = await createSession(request.user.sub, input);
    await notifySessionCreated(session.id, request.user.sub);
    return reply.status(201).send({ session });
  });

  app.post('/join', async (request) => {
    const { inviteToken, rsvp } = joinSessionSchema.parse(request.body);
    const session = await joinSessionByInviteToken(
      request.user.sub,
      inviteToken,
      rsvp,
      getSessionScope(request),
    );
    return { session };
  });

  app.post(
    '/series/join',
    { preHandler: [requireRegisteredUser] },
    async (request) => {
      const { shareToken, rsvp } = joinSeriesSchema.parse(request.body);
      const session = await joinSeriesByShareToken(request.user.sub, shareToken, rsvp);
      return { session };
    },
  );

  app.post(
    '/series/:seriesId/advance',
    { preHandler: [requireRegisteredUser] },
    async (request, reply) => {
      const { seriesId } = seriesIdParamsSchema.parse(request.params);
      const session = await advanceSeriesToNextOccurrence(request.user.sub, seriesId);
      return reply.status(201).send({ session });
    },
  );

  app.patch(
    '/series/:seriesId',
    { preHandler: [requireRegisteredUser] },
    async (request) => {
      const { seriesId } = seriesIdParamsSchema.parse(request.params);
      const input = updateSeriesSchema.parse(request.body);
      const result = await updateSessionSeries(request.user.sub, seriesId, input);
      return result;
    },
  );

  app.get('/:sessionId', async (request) => {
    const { sessionId } = sessionIdParamsSchema.parse(request.params);
    const session = await getSessionDetail(
      request.user.sub,
      sessionId,
      getSessionScope(request),
    );
    return { session };
  });

  app.patch(
    '/:sessionId',
    { preHandler: [requireRegisteredUser] },
    async (request) => {
      const { sessionId } = sessionIdParamsSchema.parse(request.params);
      const input = updateSessionSchema.parse(request.body);
      const sessionPatch = await updateSession(request.user.sub, sessionId, input);
      return { sessionPatch };
    },
  );

  app.delete(
    '/:sessionId',
    { preHandler: [requireRegisteredUser] },
    async (request, reply) => {
      const { sessionId } = sessionIdParamsSchema.parse(request.params);
      await deleteSession(request.user.sub, sessionId);
      return reply.status(204).send();
    },
  );

  app.patch('/:sessionId/rsvp', async (request) => {
    const { sessionId } = sessionIdParamsSchema.parse(request.params);
    const { rsvp } = updateRsvpSchema.parse(request.body);
    const rsvpDelta = await updateParticipantRsvp(
      request.user.sub,
      sessionId,
      rsvp,
      getSessionScope(request),
    );
    return { rsvpDelta };
  });

  app.patch(
    '/:sessionId/status',
    { preHandler: [requireRegisteredUser] },
    async (request) => {
      const { sessionId } = sessionIdParamsSchema.parse(request.params);
      const { status } = updateSessionStatusSchema.parse(request.body);
      const { sessionPatch, changed } = await updateSessionStatusWithChange(
        request.user.sub,
        sessionId,
        status,
      );
      if (changed) {
        await notifySessionStatusChanged(sessionId, request.user.sub, status);
      }
      return { sessionPatch };
    },
  );

  app.get('/:sessionId/pool', async (request) => {
    const { sessionId } = sessionIdParamsSchema.parse(request.params);
    const query = sessionPoolQuerySchema.parse(request.query);
    return getSessionCombinedPool(
      request.user.sub,
      sessionId,
      query,
      getSessionScope(request),
    );
  });

  app.post('/:sessionId/proposals', async (request, reply) => {
    const { sessionId } = sessionIdParamsSchema.parse(request.params);
    const input = createProposalSchema.parse(request.body);
    const delta = await proposeGameForSession(
      request.user.sub,
      sessionId,
      input,
      getSessionScope(request),
    );
    return reply.status(201).send(delta);
  });

  app.patch(
    '/:sessionId/proposals/:proposalId/status',
    { preHandler: [requireRegisteredUser] },
    async (request) => {
      const { sessionId, proposalId } = proposalParamsSchema.parse(request.params);
      const { status } = updateProposalStatusSchema.parse(request.body);
      const delta = await updateProposalStatus(
        request.user.sub,
        sessionId,
        proposalId,
        status,
      );
      return delta;
    },
  );

  app.delete('/:sessionId/proposals/:proposalId', async (request) => {
    const { sessionId, proposalId } = proposalParamsSchema.parse(request.params);
    return deleteSessionProposal(
      request.user.sub,
      sessionId,
      proposalId,
      getSessionScope(request),
    );
  });

  app.post('/:sessionId/proposals/:proposalId/vote', async (request) => {
    const { sessionId, proposalId } = proposalParamsSchema.parse(request.params);
    const { rank } = castVoteSchema.parse(request.body ?? {});
    const votes = await castVote(
      request.user.sub,
      sessionId,
      proposalId,
      rank,
      getSessionScope(request),
    );
    return { votes };
  });

  app.delete('/:sessionId/proposals/:proposalId/vote', async (request) => {
    const { sessionId, proposalId } = proposalParamsSchema.parse(request.params);
    const votes = await removeVote(
      request.user.sub,
      sessionId,
      proposalId,
      getSessionScope(request),
    );
    return { votes };
  });
}
