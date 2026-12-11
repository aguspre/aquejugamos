import { UserGameStatus } from '@prisma/client';
import Fastify from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const userFindUnique = vi.fn();
const userUpdate = vi.fn();
const userGameFindMany = vi.fn();
const wishlistFindMany = vi.fn();

vi.mock('../../../config/prisma.js', () => ({
  prisma: {
    user: {
      findUnique: (...a: unknown[]) => userFindUnique(...a),
      update: (...a: unknown[]) => userUpdate(...a),
    },
    userGame: { findMany: (...a: unknown[]) => userGameFindMany(...a) },
    wishlistItem: { findMany: (...a: unknown[]) => wishlistFindMany(...a) },
  },
}));
vi.mock('../../bgg/bgg.service.js', () => ({ upsertGamesFromBgg: vi.fn() }));
vi.mock('../../bgg/bgg.guard.js', () => ({ getBggGuard: vi.fn() }));

import { libraryStatusSchema, updateLibraryItemSchema } from '../../library/library.schemas.js';
import { bggImportBodySchema } from '../../bgg/bgg.schemas.js';
import {
  generateShareToken,
  getPublicSaleCatalog,
  getPublicWishlist,
  rotateShareToken,
} from '../sharing.service.js';
import { publicRoutes } from '../sharing.routes.js';

const OWNER = {
  id: '11111111-1111-4111-8111-111111111111',
  displayName: 'Agus',
  avatarUrl: null,
  phone: null as string | null,
  showPhoneOnSale: false,
};

beforeEach(() => vi.clearAllMocks());

describe('links públicos', () => {
  it('genera tokens de 16 caracteres url-safe y distintos', () => {
    const tokens = new Set(Array.from({ length: 50 }, generateShareToken));
    expect(tokens.size).toBe(50);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{16}$/);
  });

  it('regenerar guarda un token nuevo en el campo del tipo pedido', async () => {
    await rotateShareToken(OWNER.id, 'wishlist');
    const data = userUpdate.mock.calls[0]![0].data;
    expect(Object.keys(data)).toEqual(['wishlistShareToken']);
  });

  it('token inexistente o desactivado → 404', async () => {
    userFindUnique.mockResolvedValue(null);
    await expect(getPublicSaleCatalog('AAAAAAAAAAAAAAAA')).rejects.toMatchObject({ statusCode: 404 });
    await expect(getPublicWishlist('AAAAAAAAAAAAAAAA')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('el catálogo solo incluye juegos propios publicados y no expone el id del dueño', async () => {
    userFindUnique.mockResolvedValue(OWNER);
    userGameFindMany.mockResolvedValue([]);

    const catalog = await getPublicSaleCatalog('SaleTokenDemo123');

    expect(userFindUnique.mock.calls[0]![0].where).toEqual({ saleShareToken: 'SaleTokenDemo123' });
    expect(userGameFindMany.mock.calls[0]![0].where).toEqual({
      userId: OWNER.id,
      forSale: true,
      status: UserGameStatus.owned,
    });
    expect(catalog.owner).toEqual({ displayName: 'Agus', avatarUrl: null });
  });

  it('el catálogo devuelve el idioma y el nombre en español de cada copia', async () => {
    userFindUnique.mockResolvedValue(OWNER);
    userGameFindMany.mockResolvedValue([
      {
        salePrice: null,
        saleCurrency: 'ARS',
        saleCondition: 'good',
        saleNotes: null,
        saleListedAt: null,
        language: 'en',
        nameEs: 'El gato en la caja',
        game: null,
      },
    ]);

    const catalog = await getPublicSaleCatalog('SaleTokenDemo123');

    expect(userGameFindMany.mock.calls[0]![0].select).toMatchObject({ language: true, nameEs: true });
    expect(catalog.items[0]).toMatchObject({ language: 'en', nameEs: 'El gato en la caja' });
  });

  it('la wishlist pública no pide ni devuelve las notas privadas', async () => {
    userFindUnique.mockResolvedValue(OWNER);
    wishlistFindMany.mockResolvedValue([
      {
        id: 'w1',
        title: 'Azul',
        imageUrl: null,
        storeUrl: null,
        storeName: null,
        price: null,
        currency: 'ARS',
        priority: 1,
        game: null,
      },
    ]);

    const wishlist = await getPublicWishlist('WishTokenDemo123');

    expect(wishlistFindMany.mock.calls[0]![0].select).not.toHaveProperty('notes');
    expect(wishlist.items[0]).not.toHaveProperty('notes');
  });
});

describe('contacto por WhatsApp del catálogo de venta', () => {
  beforeEach(() => {
    userGameFindMany.mockResolvedValue([]);
    wishlistFindMany.mockResolvedValue([]);
  });

  it('con el teléfono activado devuelve el número en formato wa.me', async () => {
    userFindUnique.mockResolvedValue({ ...OWNER, phone: '+5491112345678', showPhoneOnSale: true });
    const catalog = await getPublicSaleCatalog('SaleTokenDemo123');
    expect(userFindUnique.mock.calls[0]![0].select).toMatchObject({
      phone: true,
      showPhoneOnSale: true,
    });
    expect(catalog.contact).toEqual({ whatsapp: '5491112345678' });
    // El teléfono no se filtra en los datos del dueño.
    expect(catalog.owner).toEqual({ displayName: 'Agus', avatarUrl: null });
  });

  it('normaliza teléfonos viejos con separadores al formato wa.me', async () => {
    userFindUnique.mockResolvedValue({ ...OWNER, phone: '+54 9 11 1234-5678', showPhoneOnSale: true });
    expect((await getPublicSaleCatalog('SaleTokenDemo123')).contact).toEqual({
      whatsapp: '5491112345678',
    });
  });

  it('con la opción apagada no hay contacto aunque haya teléfono', async () => {
    userFindUnique.mockResolvedValue({ ...OWNER, phone: '+5491112345678', showPhoneOnSale: false });
    expect((await getPublicSaleCatalog('SaleTokenDemo123')).contact).toBeNull();
  });

  it('sin teléfono no hay contacto aunque el flag esté activo', async () => {
    userFindUnique.mockResolvedValue({ ...OWNER, phone: null, showPhoneOnSale: true });
    expect((await getPublicSaleCatalog('SaleTokenDemo123')).contact).toBeNull();
  });

  it('la wishlist pública nunca pide ni devuelve el teléfono', async () => {
    userFindUnique.mockResolvedValue({ ...OWNER, phone: '+5491112345678', showPhoneOnSale: true });
    const wishlist = await getPublicWishlist('WishTokenDemo123');
    expect(userFindUnique.mock.calls[0]![0].select).not.toHaveProperty('phone');
    expect(wishlist).not.toHaveProperty('contact');
    expect(JSON.stringify(wishlist)).not.toContain('5491112345678');
  });
});

describe('caché del catálogo público de venta', () => {
  const getSale = async () => {
    const app = Fastify();
    await app.register(publicRoutes);
    const response = await app.inject({ method: 'GET', url: '/sale/SaleTokenDemo123' });
    await app.close();
    return response;
  };

  beforeEach(() => userGameFindMany.mockResolvedValue([]));

  it('con teléfono visible solo cachea el navegador (nunca un caché compartido)', async () => {
    userFindUnique.mockResolvedValue({ ...OWNER, phone: '+5491112345678', showPhoneOnSale: true });
    const response = await getSale();
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('private, max-age=30');
  });

  it('sin teléfono mantiene el caché público', async () => {
    userFindUnique.mockResolvedValue(OWNER);
    const response = await getSale();
    expect(response.headers['cache-control']).toBe(
      'public, max-age=30, stale-while-revalidate=60',
    );
  });
});

describe('estado "wishlist" fuera de la ludoteca', () => {
  it('no se puede asignar desde la ludoteca ni al importar de BGG', () => {
    expect(libraryStatusSchema.safeParse('wishlist').success).toBe(false);
    expect(updateLibraryItemSchema.safeParse({ status: 'wishlist' }).success).toBe(false);
    expect(bggImportBodySchema.safeParse({ status: 'wishlist' }).success).toBe(false);
    expect(bggImportBodySchema.parse({}).status).toBe(UserGameStatus.owned);
  });
});
