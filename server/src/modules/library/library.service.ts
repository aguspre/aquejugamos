import { Prisma, UserGameStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { badRequest, notFound } from '../../utils/errors.js';
import type { ListLibraryQuery, UpdateLibraryItemInput } from './library.schemas.js';

function decimalToNumber(value: Prisma.Decimal | null | undefined): number | null {
  return value !== null && value !== undefined ? Number(value) : null;
}

function serializeSaleFields(entry: {
  forSale: boolean;
  salePrice: Prisma.Decimal | null;
  saleCurrency: string;
  saleCondition: string | null;
  saleNotes: string | null;
  saleListedAt: Date | null;
  nameEs: string | null;
}) {
  return {
    nameEs: entry.nameEs,
    forSale: entry.forSale,
    salePrice: decimalToNumber(entry.salePrice),
    saleCurrency: entry.saleCurrency,
    saleCondition: entry.saleCondition,
    saleNotes: entry.saleNotes,
    saleListedAt: entry.saleListedAt,
  };
}

export async function listUserLibrary(userId: string, filters: ListLibraryQuery) {
  const gameFilters: Prisma.GameWhereInput = {};
  const gameAnd: Prisma.GameWhereInput[] = [];

  if (filters.q) {
    gameFilters.name = { contains: filters.q, mode: 'insensitive' };
  }

  if (filters.includeExpansions === false) {
    gameFilters.isExpansion = false;
  }

  if (filters.players !== undefined) {
    gameAnd.push(
      { minPlayers: { lte: filters.players } },
      { maxPlayers: { gte: filters.players } },
    );
  }

  if (filters.maxPlayingTime !== undefined) {
    gameFilters.playingTimeMinutes = { lte: filters.maxPlayingTime };
  }

  if (filters.minWeight !== undefined || filters.maxWeight !== undefined) {
    gameFilters.weight = {
      ...(filters.minWeight !== undefined ? { gte: filters.minWeight } : {}),
      ...(filters.maxWeight !== undefined ? { lte: filters.maxWeight } : {}),
    };
  }

  if (filters.mechanicIds && filters.mechanicIds.length > 0) {
    for (const mechanicId of filters.mechanicIds) {
      gameAnd.push({
        mechanics: {
          some: { mechanicId },
        },
      });
    }
  }

  if (gameAnd.length > 0) {
    gameFilters.AND = gameAnd;
  }

  const orderByMap: Record<ListLibraryQuery['sortBy'], Prisma.UserGameOrderByWithRelationInput> = {
    name: { game: { name: filters.sortDir } },
    rating: { game: { bggRating: filters.sortDir } },
    weight: { game: { weight: filters.sortDir } },
    playingTime: { game: { playingTimeMinutes: filters.sortDir } },
    year: { game: { yearPublished: filters.sortDir } },
  };

  const entries = await prisma.userGame.findMany({
    relationLoadStrategy: 'join',
    where: {
      userId,
      // La wishlist vive en wishlist_items: se ignoran filas legadas con ese estado.
      status: filters.status ?? { not: UserGameStatus.wishlist },
      game: gameFilters,
    },
    select: {
      gameId: true,
      status: true,
      personalRating: true,
      notes: true,
      language: true,
      nameEs: true,
      forSale: true,
      salePrice: true,
      saleCurrency: true,
      saleCondition: true,
      saleNotes: true,
      saleListedAt: true,
      updatedAt: true,
      game: {
        select: {
          id: true,
          bggId: true,
          name: true,
          yearPublished: true,
          imageUrl: true,
          thumbnailUrl: true,
          minPlayers: true,
          maxPlayers: true,
          bestPlayers: true,
          playingTimeMinutes: true,
          weight: true,
          bggRating: true,
          isExpansion: true,
          baseGameBggId: true,
          mechanics: {
            select: {
              mechanic: {
                select: { name: true },
              },
            },
          },
        },
      },
    },
    orderBy: orderByMap[filters.sortBy],
  });

  return entries.map((entry) => ({
    gameId: entry.gameId,
    status: entry.status,
    personalRating: decimalToNumber(entry.personalRating),
    notes: entry.notes,
    language: entry.language,
    ...serializeSaleFields(entry),
    updatedAt: entry.updatedAt,
    game: {
      id: entry.game.id,
      bggId: entry.game.bggId,
      name: entry.game.name,
      yearPublished: entry.game.yearPublished,
      imageUrl: entry.game.imageUrl,
      thumbnailUrl: entry.game.thumbnailUrl,
      minPlayers: entry.game.minPlayers,
      maxPlayers: entry.game.maxPlayers,
      bestPlayers: entry.game.bestPlayers,
      playingTimeMinutes: entry.game.playingTimeMinutes,
      weight: decimalToNumber(entry.game.weight),
      bggRating: decimalToNumber(entry.game.bggRating),
      isExpansion: entry.game.isExpansion,
      baseGameBggId: entry.game.baseGameBggId,
      mechanics: entry.game.mechanics
        .map((gm) => gm.mechanic.name)
        .sort((a, b) => a.localeCompare(b)),
    },
  }));
}

export async function updateUserLibraryItem(
  userId: string,
  gameId: string,
  input: UpdateLibraryItemInput,
) {
  const existing = await prisma.userGame.findUnique({
    where: { userId_gameId: { userId, gameId } },
    select: { gameId: true, status: true, forSale: true },
  });

  if (!existing) {
    throw notFound('Ese juego no se encuentra en tu ludoteca', 'LIBRARY_ITEM_NOT_FOUND');
  }

  // Solo los juegos que tenés ("Lo tengo") pueden estar en venta; si el juego
  // deja de estar en tu colección, sale automáticamente del catálogo.
  const nextStatus = input.status ?? existing.status;
  if (input.forSale === true && nextStatus !== UserGameStatus.owned) {
    throw badRequest(
      'Solo podés vender juegos que tenés en tu colección',
      undefined,
      'SALE_REQUIRES_OWNED',
    );
  }
  const nextForSale =
    nextStatus !== UserGameStatus.owned ? false : (input.forSale ?? existing.forSale);
  const forSaleChanged = nextForSale !== existing.forSale;

  const ratingDecimal =
    input.personalRating !== undefined
      ? input.personalRating !== null
        ? new Prisma.Decimal(input.personalRating.toFixed(2))
        : null
      : undefined;

  const updated = await prisma.userGame.update({
    where: { userId_gameId: { userId, gameId } },
    data: {
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(ratingDecimal !== undefined ? { personalRating: ratingDecimal } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.language !== undefined ? { language: input.language } : {}),
      ...(input.nameEs !== undefined ? { nameEs: input.nameEs } : {}),
      ...(forSaleChanged
        ? { forSale: nextForSale, saleListedAt: nextForSale ? new Date() : null }
        : {}),
      ...(input.salePrice !== undefined
        ? {
            salePrice:
              input.salePrice !== null ? new Prisma.Decimal(input.salePrice.toFixed(2)) : null,
          }
        : {}),
      ...(input.saleCurrency !== undefined ? { saleCurrency: input.saleCurrency } : {}),
      ...(input.saleCondition !== undefined ? { saleCondition: input.saleCondition } : {}),
      ...(input.saleNotes !== undefined ? { saleNotes: input.saleNotes } : {}),
    },
  });

  return {
    gameId: updated.gameId,
    status: updated.status,
    personalRating: decimalToNumber(updated.personalRating),
    notes: updated.notes,
    language: updated.language,
    ...serializeSaleFields(updated),
    updatedAt: updated.updatedAt,
  };
}

export async function removeUserLibraryItem(userId: string, gameId: string): Promise<void> {
  const existing = await prisma.userGame.findUnique({
    where: { userId_gameId: { userId, gameId } },
    select: { gameId: true },
  });

  if (!existing) {
    throw notFound('Ese juego no se encuentra en tu ludoteca', 'LIBRARY_ITEM_NOT_FOUND');
  }

  await prisma.userGame.delete({
    where: { userId_gameId: { userId, gameId } },
  });
}

export async function listMechanics(userId: string, onlyMine = false) {
  return prisma.mechanic.findMany({
    where: onlyMine
      ? {
          games: {
            some: {
              game: {
                userGames: {
                  some: { userId },
                },
              },
            },
          },
        }
      : undefined,
    orderBy: { name: 'asc' },
    select: {
      id: true,
      bggId: true,
      name: true,
    },
  });
}
