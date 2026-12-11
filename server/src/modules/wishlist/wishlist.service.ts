import { Prisma, UserGameStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { badRequest, conflict, notFound, tooManyRequests } from '../../utils/errors.js';
import { getBggGuard } from '../bgg/bgg.guard.js';
import { upsertGamesFromBgg } from '../bgg/bgg.service.js';
import { fetchStoreLinkPreview, type StoreLinkPreview } from './store-link.js';
import type { CreateWishlistItemInput, UpdateWishlistItemInput } from './wishlist.schemas.js';

export const wishlistGameSelect = {
  id: true,
  bggId: true,
  name: true,
  yearPublished: true,
  imageUrl: true,
  thumbnailUrl: true,
  minPlayers: true,
  maxPlayers: true,
  playingTimeMinutes: true,
  weight: true,
  bggRating: true,
  isExpansion: true,
} satisfies Prisma.GameSelect;

const wishlistItemSelect = {
  id: true,
  title: true,
  imageUrl: true,
  storeUrl: true,
  storeName: true,
  price: true,
  currency: true,
  priority: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  game: { select: wishlistGameSelect },
} satisfies Prisma.WishlistItemSelect;

type WishlistItemRow = Prisma.WishlistItemGetPayload<{ select: typeof wishlistItemSelect }>;

function decimalToNumber(value: Prisma.Decimal | null | undefined): number | null {
  return value !== null && value !== undefined ? Number(value) : null;
}

export function serializeWishlistGame(game: WishlistItemRow['game']) {
  if (!game) return null;
  return {
    id: game.id,
    bggId: game.bggId,
    name: game.name,
    yearPublished: game.yearPublished,
    imageUrl: game.imageUrl,
    thumbnailUrl: game.thumbnailUrl,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    playingTimeMinutes: game.playingTimeMinutes,
    weight: decimalToNumber(game.weight),
    bggRating: decimalToNumber(game.bggRating),
    isExpansion: game.isExpansion,
  };
}

function serializeItem(item: WishlistItemRow, ownedGameIds: Set<string>) {
  return {
    id: item.id,
    title: item.title,
    imageUrl: item.imageUrl ?? item.game?.imageUrl ?? item.game?.thumbnailUrl ?? null,
    storeUrl: item.storeUrl,
    storeName: item.storeName,
    price: decimalToNumber(item.price),
    currency: item.currency,
    priority: item.priority,
    notes: item.notes,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    alreadyOwned: item.game ? ownedGameIds.has(item.game.id) : false,
    game: serializeWishlistGame(item.game),
  };
}

async function ownedGameIdsFor(userId: string, gameIds: string[]): Promise<Set<string>> {
  if (gameIds.length === 0) return new Set();
  const owned = await prisma.userGame.findMany({
    where: { userId, gameId: { in: gameIds }, status: UserGameStatus.owned },
    select: { gameId: true },
  });
  return new Set(owned.map((entry) => entry.gameId));
}

async function serializeOne(userId: string, item: WishlistItemRow) {
  const owned = await ownedGameIdsFor(userId, item.game ? [item.game.id] : []);
  return serializeItem(item, owned);
}

async function resolveBggGame(userId: string, bggId: number) {
  // Si ya está en el catálogo local no hace falta consultar a BGG.
  const cached = await prisma.game.findUnique({
    where: { bggId },
    select: { id: true, name: true, imageUrl: true, thumbnailUrl: true, bggSyncedAt: true },
  });
  if (cached?.bggSyncedAt) return cached;

  const { gamesByBggId } = await upsertGamesFromBgg([bggId], {
    onUpstreamFetch: () => getBggGuard().assertUpstreamImportRateLimit(userId),
  });
  const resolved = gamesByBggId.get(bggId);
  if (!resolved) {
    throw notFound(`No se encontró el juego #${bggId} en BoardGameGeek`, 'BGG_GAME_NOT_FOUND');
  }
  return prisma.game.findUniqueOrThrow({
    where: { id: resolved.id },
    select: { id: true, name: true, imageUrl: true, thumbnailUrl: true },
  });
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function toDecimal(value: number | null | undefined) {
  if (value === undefined) return undefined;
  return value === null ? null : new Prisma.Decimal(value.toFixed(2));
}

export async function listWishlist(userId: string) {
  const items = await prisma.wishlistItem.findMany({
    relationLoadStrategy: 'join',
    where: { userId },
    select: wishlistItemSelect,
    orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
  });
  const owned = await ownedGameIdsFor(
    userId,
    items.flatMap((item) => (item.game ? [item.game.id] : [])),
  );
  return items.map((item) => serializeItem(item, owned));
}

export const MAX_WISHLIST_ITEMS = 500;

export async function createWishlistItem(userId: string, input: CreateWishlistItemInput) {
  const count = await prisma.wishlistItem.count({ where: { userId } });
  if (count >= MAX_WISHLIST_ITEMS) {
    throw badRequest(
      `Tu wishlist llegó al máximo de ${MAX_WISHLIST_ITEMS} juegos`,
      undefined,
      'WISHLIST_LIMIT_REACHED',
    );
  }

  const game = input.bggId !== undefined ? await resolveBggGame(userId, input.bggId) : null;
  const title = input.title ?? game?.name;
  if (!title) {
    throw badRequest('Indicá un título para el juego', undefined, 'WISHLIST_TITLE_REQUIRED');
  }

  if (game) {
    const duplicate = await prisma.wishlistItem.findFirst({
      where: { userId, gameId: game.id },
      select: { id: true },
    });
    if (duplicate) throw conflict('Ese juego ya está en tu wishlist', 'WISHLIST_DUPLICATE');
  }

  try {
    const item = await prisma.wishlistItem.create({
      data: {
        userId,
        gameId: game?.id ?? null,
        title,
        imageUrl: input.imageUrl ?? null,
        storeUrl: input.storeUrl ?? null,
        storeName: input.storeName ?? null,
        price: toDecimal(input.price) ?? null,
        currency: input.currency ?? 'ARS',
        priority: input.priority ?? 2,
        notes: input.notes ?? null,
      },
      select: wishlistItemSelect,
    });
    return serializeOne(userId, item);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw conflict('Ese juego ya está en tu wishlist', 'WISHLIST_DUPLICATE');
    }
    throw error;
  }
}

async function assertOwnItem(userId: string, id: string) {
  const existing = await prisma.wishlistItem.findFirst({
    where: { id, userId },
    select: { id: true, gameId: true, title: true },
  });
  if (!existing) {
    throw notFound('Ese juego no está en tu wishlist', 'WISHLIST_ITEM_NOT_FOUND');
  }
  return existing;
}

export async function updateWishlistItem(
  userId: string,
  id: string,
  input: UpdateWishlistItemInput,
) {
  await assertOwnItem(userId, id);

  let gameId: string | null | undefined;
  if (input.bggId === null) {
    gameId = null;
  } else if (input.bggId !== undefined) {
    gameId = (await resolveBggGame(userId, input.bggId)).id;
  }

  try {
    const item = await prisma.wishlistItem.update({
      where: { id },
      data: {
        ...(gameId !== undefined ? { gameId } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.storeUrl !== undefined ? { storeUrl: input.storeUrl } : {}),
        ...(input.storeName !== undefined ? { storeName: input.storeName } : {}),
        ...(input.price !== undefined ? { price: toDecimal(input.price) } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      select: wishlistItemSelect,
    });
    return serializeOne(userId, item);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw conflict('Ese juego ya está en tu wishlist', 'WISHLIST_DUPLICATE');
    }
    throw error;
  }
}

export async function removeWishlistItem(userId: string, id: string): Promise<void> {
  await assertOwnItem(userId, id);
  await prisma.wishlistItem.delete({ where: { id } });
}

/**
 * "¡Lo conseguí!": pasa el juego a la ludoteca como "Lo tengo" y lo saca de la
 * wishlist. Requiere que el ítem esté vinculado a un juego de BGG.
 */
export async function acquireWishlistItem(userId: string, id: string) {
  const existing = await assertOwnItem(userId, id);
  if (!existing.gameId) {
    throw badRequest(
      'Vinculá el ítem con un juego de BGG para sumarlo a tu ludoteca',
      undefined,
      'WISHLIST_ITEM_NOT_LINKED',
    );
  }
  const gameId = existing.gameId;

  await prisma.$transaction([
    prisma.userGame.upsert({
      where: { userId_gameId: { userId, gameId } },
      update: { status: UserGameStatus.owned },
      create: { userId, gameId, status: UserGameStatus.owned },
    }),
    prisma.wishlistItem.delete({ where: { id } }),
  ]);

  return { gameId, title: existing.title };
}

// ---------------------------------------------------------------------------
// Preview de links de tienda (con rate limit en memoria por usuario)
// ---------------------------------------------------------------------------

const LINK_PREVIEW_LIMIT = 20;
const LINK_PREVIEW_WINDOW_MS = 10 * 60 * 1000;
const linkPreviewWindows = new Map<string, number[]>();

function assertLinkPreviewRateLimit(userId: string): void {
  const now = Date.now();
  const cutoff = now - LINK_PREVIEW_WINDOW_MS;
  const recent = (linkPreviewWindows.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= LINK_PREVIEW_LIMIT) {
    const retryAfterSeconds = Math.ceil((recent[0]! + LINK_PREVIEW_WINDOW_MS - now) / 1000);
    linkPreviewWindows.set(userId, recent);
    throw tooManyRequests(
      'Leíste muchos links seguidos. Esperá unos minutos o cargá los datos a mano.',
      'STORE_LINK_RATE_LIMITED',
      { retryAfterSeconds },
    );
  }
  recent.push(now);
  linkPreviewWindows.set(userId, recent);
  if (linkPreviewWindows.size > 5000) {
    for (const [key, stamps] of linkPreviewWindows) {
      if (stamps.every((ts) => ts <= cutoff)) linkPreviewWindows.delete(key);
    }
  }
}

export async function previewStoreLink(userId: string, url: string): Promise<StoreLinkPreview> {
  assertLinkPreviewRateLimit(userId);
  return fetchStoreLinkPreview(url);
}
