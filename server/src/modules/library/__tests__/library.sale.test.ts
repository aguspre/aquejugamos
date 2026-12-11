import { Prisma, UserGameStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const findUniqueMock = vi.fn();
const updateMock = vi.fn();

vi.mock('../../../config/prisma.js', () => ({
  prisma: {
    userGame: {
      findUnique: (...a: unknown[]) => findUniqueMock(...a),
      update: (...a: unknown[]) => updateMock(...a),
    },
  },
}));

import { updateLibraryItemSchema } from '../library.schemas.js';
import { updateUserLibraryItem } from '../library.service.js';

const USER = '11111111-1111-4111-8111-111111111111';
const GAME = '44444444-4444-4444-8444-444444444444';

function updatedRow(data: Record<string, unknown>) {
  return {
    gameId: GAME,
    status: UserGameStatus.owned,
    personalRating: null,
    notes: null,
    language: null,
    nameEs: null,
    forSale: false,
    salePrice: null,
    saleCurrency: 'ARS',
    saleCondition: null,
    saleNotes: null,
    saleListedAt: null,
    updatedAt: new Date(),
    ...data,
  };
}

describe('catálogo de venta en la ludoteca', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateMock.mockImplementation(async ({ data }: { data: Record<string, unknown> }) =>
      updatedRow(data),
    );
  });

  it('publica un juego propio con precio y marca la fecha de publicación', async () => {
    findUniqueMock.mockResolvedValue({ gameId: GAME, status: UserGameStatus.owned, forSale: false });
    const input = updateLibraryItemSchema.parse({
      forSale: true,
      salePrice: 45000,
      saleCurrency: 'ars',
      saleCondition: 'like_new',
    });

    const result = await updateUserLibraryItem(USER, GAME, input);

    const data = updateMock.mock.calls[0]![0].data;
    expect(data.forSale).toBe(true);
    expect(data.saleListedAt).toBeInstanceOf(Date);
    expect(data.salePrice).toEqual(new Prisma.Decimal('45000.00'));
    expect(data.saleCurrency).toBe('ARS');
    expect(result.salePrice).toBe(45000);
  });

  it('rechaza vender un juego que no está como "Lo tengo"', async () => {
    findUniqueMock.mockResolvedValue({
      gameId: GAME,
      status: UserGameStatus.want_to_play,
      forSale: false,
    });

    await expect(updateUserLibraryItem(USER, GAME, { forSale: true })).rejects.toMatchObject({
      code: 'SALE_REQUIRES_OWNED',
    });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('saca el juego de la venta si deja de estar en la colección', async () => {
    findUniqueMock.mockResolvedValue({ gameId: GAME, status: UserGameStatus.owned, forSale: true });

    await updateUserLibraryItem(USER, GAME, { status: UserGameStatus.previously_owned });

    const data = updateMock.mock.calls[0]![0].data;
    expect(data.forSale).toBe(false);
    expect(data.saleListedAt).toBeNull();
  });

  it('no toca la fecha de publicación al editar solo el precio', async () => {
    findUniqueMock.mockResolvedValue({ gameId: GAME, status: UserGameStatus.owned, forSale: true });

    await updateUserLibraryItem(USER, GAME, { salePrice: 30000 });

    const data = updateMock.mock.calls[0]![0].data;
    expect(data).not.toHaveProperty('forSale');
    expect(data).not.toHaveProperty('saleListedAt');
  });

  it('valida precio, moneda y estado de la copia', () => {
    expect(updateLibraryItemSchema.safeParse({ salePrice: 0 }).success).toBe(false);
    expect(updateLibraryItemSchema.safeParse({ saleCurrency: 'pesos' }).success).toBe(false);
    expect(updateLibraryItemSchema.safeParse({ saleCondition: 'roto' }).success).toBe(false);
  });

  it('guarda, borra o deja intacto el nombre en español', async () => {
    findUniqueMock.mockResolvedValue({ gameId: GAME, status: UserGameStatus.owned, forSale: true });

    const saved = await updateUserLibraryItem(USER, GAME, { nameEs: 'El gato en la caja' });
    expect(updateMock.mock.calls[0]![0].data.nameEs).toBe('El gato en la caja');
    expect(saved.nameEs).toBe('El gato en la caja');

    await updateUserLibraryItem(USER, GAME, { nameEs: null });
    expect(updateMock.mock.calls[1]![0].data).toHaveProperty('nameEs', null);

    await updateUserLibraryItem(USER, GAME, { salePrice: 1000 });
    expect(updateMock.mock.calls[2]![0].data).not.toHaveProperty('nameEs');
  });
});
