import { UserGameStatus } from '@prisma/client';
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

const OWNER = { id: '11111111-1111-4111-8111-111111111111', displayName: 'Agus', avatarUrl: null };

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

describe('estado "wishlist" fuera de la ludoteca', () => {
  it('no se puede asignar desde la ludoteca ni al importar de BGG', () => {
    expect(libraryStatusSchema.safeParse('wishlist').success).toBe(false);
    expect(updateLibraryItemSchema.safeParse({ status: 'wishlist' }).success).toBe(false);
    expect(bggImportBodySchema.safeParse({ status: 'wishlist' }).success).toBe(false);
    expect(bggImportBodySchema.parse({}).status).toBe(UserGameStatus.owned);
  });
});
