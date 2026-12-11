import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { Prisma } from '@prisma/client';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { getEnv } from './config/env.js';
import { authenticate } from './middleware/auth.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { bggRoutes } from './modules/bgg/bgg.routes.js';
import { groupRoutes } from './modules/groups/groups.routes.js';
import { libraryRoutes } from './modules/library/library.routes.js';
import { playLogRoutes } from './modules/play-logs/play-logs.routes.js';
import { pushRoutes } from './modules/push/push.routes.js';
import { sessionRoutes } from './modules/sessions/sessions.routes.js';
import { statusRoutes } from './modules/status/status.routes.js';
import { registerTelemetryAndCompression } from './telemetry/fastifyPlugin.js';
import { publicRoutes, shareRoutes } from './modules/sharing/sharing.routes.js';
import { wishlistRoutes } from './modules/wishlist/wishlist.routes.js';
import { isAppError } from './utils/errors.js';

export async function buildApp(): Promise<FastifyInstance> {
  const env = getEnv();

  const app = Fastify({
    disableRequestLogging: true,
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL ?? 'info',
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.headers["x-admin-token"]',
              ],
              censor: '[REDACTED]',
            },
          },
  });

  registerTelemetryAndCompression(app);

  // CORS_ORIGIN: orígenes separados por coma. Se admite un comodín por entrada
  // (p. ej. https://aquejugamos-*.vercel.app para previews de Vercel).
  const originEntries = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => Boolean(origin) && origin !== '*');
  const allowedOrigins: (string | RegExp)[] = originEntries.map((entry) =>
    entry.includes('*')
      ? new RegExp(
          `^${entry
            .split('*')
            .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
            .join('[a-z0-9-]+')}$`,
          'i',
        )
      : entry,
  );

  await app.register(cors, {
    origin: allowedOrigins.length === 0 ? false : allowedOrigins,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'x-request-id',
      'x-admin-token',
    ],
    exposedHeaders: ['Server-Timing', 'x-request-id', 'Retry-After'],
    maxAge: 86400,
    credentials: true,
  });

  await app.register(jwt, {
    secret: env.JWT_SECRET,
  });

  app.decorate('authenticate', authenticate);

  app.setErrorHandler((error, request, reply) => {
    if (isAppError(error)) {
      reply.telemetryErrorCode = error.code;
      if (
        error.statusCode === 429 &&
        error.details &&
        typeof error.details === 'object' &&
        'retryAfterSeconds' in error.details &&
        typeof (error.details as { retryAfterSeconds?: unknown }).retryAfterSeconds ===
          'number'
      ) {
        const retryAfter = Math.max(
          1,
          Math.ceil(
            (error.details as { retryAfterSeconds: number }).retryAfterSeconds,
          ),
        );
        reply.header('Retry-After', String(retryAfter));
      }

      return reply.status(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      });
    }

    if (error instanceof ZodError) {
      reply.telemetryErrorCode = 'VALIDATION_ERROR';
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Datos de entrada inválidos',
          details: error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      });
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        reply.telemetryErrorCode = 'UNIQUE_CONSTRAINT_VIOLATION';
        return reply.status(409).send({
          error: {
            code: 'UNIQUE_CONSTRAINT_VIOLATION',
            message: 'Ya existe un registro con esos datos únicos',
          },
        });
      }
      if (error.code === 'P2025') {
        reply.telemetryErrorCode = 'NOT_FOUND';
        return reply.status(404).send({
          error: {
            code: 'NOT_FOUND',
            message: 'Recurso no encontrado',
          },
        });
      }
    }

    reply.telemetryErrorCode = 'INTERNAL_SERVER_ERROR';
    request.log.error(error);
    return reply.status(500).send({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Error interno del servidor',
      },
    });
  });

  await app.register(statusRoutes);
  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(bggRoutes, { prefix: '/api/bgg' });
  await app.register(libraryRoutes, { prefix: '/api/library' });
  await app.register(groupRoutes, { prefix: '/api/groups' });
  await app.register(sessionRoutes, { prefix: '/api/sessions' });
  await app.register(playLogRoutes, { prefix: '/api/play-logs' });
  await app.register(pushRoutes, { prefix: '/api/push' });
  await app.register(wishlistRoutes, { prefix: '/api/wishlist' });
  await app.register(shareRoutes, { prefix: '/api/share' });
  await app.register(publicRoutes, { prefix: '/api/public' });

  return app;
}
