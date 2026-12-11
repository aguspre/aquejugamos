import { Prisma, UserGameStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = {
  wishlistCount: vi.fn(),
  wishlistFindFirst: vi.fn(),
  wishlistCreate: vi.fn(),
  wishlistUpdate: vi.fn(),
  wishlistDelete: vi.fn(),
  userGameFindMany: vi.fn(),
  userGameUpsert: vi.fn(),
  gameFindUnique: vi.fn(),
  gameFindUniqueOrThrow: vi.fn(),
  transaction: vi.fn(),
  upsertGamesFromBgg: vi.fn(),
};

vi.mock('../../../config/prisma.js', () => ({
  prisma: {
    $transaction: (...a: unknown[]) => m.transaction(...a),
    wishlistItem: {
      count: (...a: unknown[]) => m.wishlistCount(...a),
      findFirst: (...a: unknown[]) => m.wishlistFindFirst(...a),
      create: (...a: unknown[]) => m.wishlistCreate(...a),
      update: (...a: unknown[]) => m.wishlistUpdate(...a),
      delete: (...a: unknown[]) => m.wishlistDelete(...a),
    },
    userGame: {
      findMany: (...a: unknown[]) => m.userGameFindMany(...a),
      upsert: (...a: unknown[]) => m.userGameUpsert(...a),
    },
    game: {
      findUnique: (...a: unknown[]) => m.gameFindUnique(...a),
      findUniqueOrThrow: (...a: unknown[]) => m.gameFindUniqueOrThrow(...a),
    },
  },
}));
vi.mock('../../bgg/bgg.service.js', () => ({
  upsertGamesFromBgg: (...a: unknown[]) => m.upsertGamesFromBgg(...a),
}));
vi.mock('../../bgg/bgg.guard.js', () => ({
  getBggGuard: () => ({ assertUpstreamImportRateLimit: vi.fn() }),
}));

import { createWishlistItemSchema, updateWishlistItemSchema } from '../wishlist.schemas.js';
import {
  MAX_WISHLIST_ITEMS,
  acquireWishlistItem,
  createWishlistItem,
  updateWishlistItem,
} from '../wishlist.service.js';

const USER = '11111111-1111-4111-8111-111111111111';
const ITEM = '33333333-3333-4333-8333-333333333333';
const GAME = '44444444-4444-4444-8444-444444444444';
const cachedGame = { id: GAME, name: 'Azul', imageUrl: null, thumbnailUrl: null, bggSyncedAt: new Date() };

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: ITEM,
    title: 'Azul',
    imageUrl: null,
    storeUrl: null,
    storeName: null,
    price: null,
    currency: 'ARS',
    priority: 2,
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    game: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  m.wishlistCount.mockResolvedValue(0);
  m.userGameFindMany.mockResolvedValue([]);
  m.transaction.mockResolvedValue([]);
});

describe('createWishlistItem', () => {
  it('usa el juego del catálogo local sin consultar a BGG y rechaza duplicados', async () => {
    m.gameFindUnique.mockResolvedValue(cachedGame);
    m.wishlistFindFirst.mockResolvedValue({ id: 'otro' });

    await expect(
      createWishlistItem(USER, createWishlistItemSchema.parse({ bggId: 230802 })),
    ).rejects.toMatchObject({ code: 'WISHLIST_DUPLICATE', statusCode: 409 });
    expect(m.upsertGamesFromBgg).not.toHaveBeenCalled();
    expect(m.wishlistCreate).not.toHaveBeenCalled();
  });

  it('convierte una carrera (P2002) en 409', async () => {
    m.gameFindUnique.mockResolvedValue(cachedGame);
    m.wishlistFindFirst.mockResolvedValue(null);
    m.wishlistCreate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' }),
    );

    await expect(createWishlistItem(USER, { bggId: 230802 })).rejects.toMatchObject({
      code: 'WISHLIST_DUPLICATE',
    });
  });

  it('crea ítems manuales (desde link) con el título del usuario', async () => {
    m.wishlistCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) =>
      row({ title: data.title, price: data.price, currency: data.currency }),
    );
    const input = createWishlistItemSchema.parse({
      title: 'Juego de tienda',
      storeUrl: 'https://tienda.com/x',
      price: 45999.5,
      currency: 'usd',
    });

    const item = await createWishlistItem(USER, input);

    expect(item).toMatchObject({ title: 'Juego de tienda', price: 45999.5, currency: 'USD', game: null });
    expect(m.wishlistCreate.mock.calls[0]![0].data.gameId).toBeNull();
  });

  it('respeta el tope de ítems por usuario', async () => {
    m.wishlistCount.mockResolvedValue(MAX_WISHLIST_ITEMS);
    await expect(createWishlistItem(USER, { title: 'X' })).rejects.toMatchObject({
      code: 'WISHLIST_LIMIT_REACHED',
    });
  });
});

describe('updateWishlistItem', () => {
  it('no permite editar ítems de otro usuario', async () => {
    m.wishlistFindFirst.mockResolvedValue(null);
    await expect(updateWishlistItem(USER, ITEM, { priority: 1 })).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(m.wishlistFindFirst.mock.calls[0]![0].where).toEqual({ id: ITEM, userId: USER });
  });

  it('vincular a un juego que ya está en la wishlist → 409', async () => {
    m.wishlistFindFirst.mockResolvedValue({ id: ITEM, gameId: null, title: 'X' });
    m.gameFindUnique.mockResolvedValue(cachedGame);
    m.wishlistUpdate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' }),
    );
    await expect(updateWishlistItem(USER, ITEM, { bggId: 230802 })).rejects.toMatchObject({
      code: 'WISHLIST_DUPLICATE',
    });
  });
});

describe('acquireWishlistItem', () => {
  it('exige que el ítem esté vinculado a BGG', async () => {
    m.wishlistFindFirst.mockResolvedValue({ id: ITEM, gameId: null, title: 'X' });
    await expect(acquireWishlistItem(USER, ITEM)).rejects.toMatchObject({
      code: 'WISHLIST_ITEM_NOT_LINKED',
    });
    expect(m.transaction).not.toHaveBeenCalled();
  });

  it('pasa el juego a "Lo tengo" y borra el ítem en una transacción', async () => {
    m.wishlistFindFirst.mockResolvedValue({ id: ITEM, gameId: GAME, title: 'Azul' });
    m.userGameUpsert.mockReturnValue('upsert');
    m.wishlistDelete.mockReturnValue('delete');

    await expect(acquireWishlistItem(USER, ITEM)).resolves.toEqual({ gameId: GAME, title: 'Azul' });
    expect(m.transaction).toHaveBeenCalledWith(['upsert', 'delete']);
    expect(m.userGameUpsert.mock.calls[0]![0].create.status).toBe(UserGameStatus.owned);
  });
});

describe('wishlist schemas', () => {
  it('rechaza links no http(s), precios ≤ 0 y prioridad fuera de rango', () => {
    expect(updateWishlistItemSchema.safeParse({ storeUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(updateWishlistItemSchema.safeParse({ imageUrl: 'data:image/png;base64,AAA' }).success).toBe(false);
    expect(updateWishlistItemSchema.safeParse({ price: 0.004 }).success).toBe(false);
    expect(updateWishlistItemSchema.safeParse({ priority: 4 }).success).toBe(false);
    expect(createWishlistItemSchema.safeParse({}).success).toBe(false);
  });
});
