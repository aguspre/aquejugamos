import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { authenticate, requireRegisteredUser } from '../../middleware/auth.js';
import {
  disableShareToken,
  getPublicSaleCatalog,
  getPublicWishlist,
  getShareLinks,
  rotateShareToken,
} from './sharing.service.js';

const shareKindParamsSchema = z.object({
  kind: z.enum(['sale', 'wishlist']),
});

const publicTokenParamsSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{16,32}$/, 'Link inválido'),
});

/** Gestión de los links públicos del usuario (requiere sesión). */
export async function shareRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', requireRegisteredUser);

  app.get('/', async (request) => {
    const links = await getShareLinks(request.user.sub);
    return { links };
  });

  app.post('/:kind', async (request) => {
    const { kind } = shareKindParamsSchema.parse(request.params);
    const token = await rotateShareToken(request.user.sub, kind);
    return { kind, token };
  });

  app.delete('/:kind', async (request, reply) => {
    const { kind } = shareKindParamsSchema.parse(request.params);
    await disableShareToken(request.user.sub, kind);
    return reply.status(204).send();
  });
}

function setPublicHeaders(reply: FastifyReply, { personalData = false } = {}) {
  // Cache corto: si el dueño desactiva el link deja de verse enseguida.
  // Con datos personales (teléfono del catálogo de venta) solo cachea el
  // navegador: ningún caché compartido/CDN guarda el número.
  reply.header(
    'Cache-Control',
    personalData ? 'private, max-age=30' : 'public, max-age=30, stale-while-revalidate=60',
  );
  reply.header('X-Robots-Tag', 'noindex');
}

/** Páginas públicas compartibles (sin autenticación). */
export async function publicRoutes(app: FastifyInstance): Promise<void> {
  app.get('/sale/:token', async (request, reply) => {
    const { token } = publicTokenParamsSchema.parse(request.params);
    const catalog = await getPublicSaleCatalog(token);
    setPublicHeaders(reply, { personalData: catalog.contact !== null });
    return catalog;
  });

  app.get('/wishlist/:token', async (request, reply) => {
    const { token } = publicTokenParamsSchema.parse(request.params);
    const wishlist = await getPublicWishlist(token);
    setPublicHeaders(reply);
    return wishlist;
  });
}
