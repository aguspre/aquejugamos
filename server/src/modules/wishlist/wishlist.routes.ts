import type { FastifyInstance } from 'fastify';
import { authenticate, requireRegisteredUser } from '../../middleware/auth.js';
import {
  createWishlistItemSchema,
  linkPreviewSchema,
  updateWishlistItemSchema,
  wishlistItemParamsSchema,
} from './wishlist.schemas.js';
import {
  acquireWishlistItem,
  createWishlistItem,
  listWishlist,
  previewStoreLink,
  removeWishlistItem,
  updateWishlistItem,
} from './wishlist.service.js';

export async function wishlistRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', requireRegisteredUser);

  app.get('/', async (request) => {
    const items = await listWishlist(request.user.sub);
    return { items, total: items.length };
  });

  app.post('/', async (request, reply) => {
    const body = createWishlistItemSchema.parse(request.body ?? {});
    const item = await createWishlistItem(request.user.sub, body);
    return reply.status(201).send({ item });
  });

  app.post('/link-preview', async (request) => {
    const { url } = linkPreviewSchema.parse(request.body ?? {});
    const preview = await previewStoreLink(request.user.sub, url);
    return { preview };
  });

  app.patch('/:id', async (request) => {
    const { id } = wishlistItemParamsSchema.parse(request.params);
    const body = updateWishlistItemSchema.parse(request.body ?? {});
    const item = await updateWishlistItem(request.user.sub, id, body);
    return { item };
  });

  app.post('/:id/acquire', async (request) => {
    const { id } = wishlistItemParamsSchema.parse(request.params);
    const result = await acquireWishlistItem(request.user.sub, id);
    return result;
  });

  app.delete('/:id', async (request, reply) => {
    const { id } = wishlistItemParamsSchema.parse(request.params);
    await removeWishlistItem(request.user.sub, id);
    return reply.status(204).send();
  });
}
