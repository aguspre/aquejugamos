import { randomBytes } from 'node:crypto';
import { Prisma, UserGameStatus } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { notFound } from '../../utils/errors.js';
import { serializeWishlistGame, wishlistGameSelect } from '../wishlist/wishlist.service.js';

export type ShareKind = 'sale' | 'wishlist';

const tokenField = {
  sale: 'saleShareToken',
  wishlist: 'wishlistShareToken',
} as const satisfies Record<ShareKind, keyof Prisma.UserSelect>;

function decimalToNumber(value: Prisma.Decimal | null | undefined): number | null {
  return value !== null && value !== undefined ? Number(value) : null;
}

/** 16 caracteres base64url (96 bits): imposible de adivinar por fuerza bruta. */
export function generateShareToken(): string {
  return randomBytes(12).toString('base64url');
}

export async function getShareLinks(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { saleShareToken: true, wishlistShareToken: true },
  });
  if (!user) throw notFound('Usuario no encontrado', 'USER_NOT_FOUND');
  return { sale: user.saleShareToken, wishlist: user.wishlistShareToken };
}

/** Crea el link (o lo regenera, invalidando el anterior). */
export async function rotateShareToken(userId: string, kind: ShareKind) {
  const token = generateShareToken();
  await prisma.user.update({
    where: { id: userId },
    data: { [tokenField[kind]]: token },
  });
  return token;
}

export async function disableShareToken(userId: string, kind: ShareKind): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { [tokenField[kind]]: null },
  });
}

function publicOwner(user: { displayName: string; avatarUrl: string | null }) {
  return { displayName: user.displayName, avatarUrl: user.avatarUrl };
}

/**
 * Contacto por WhatsApp del catálogo de venta. Solo existe si el dueño lo
 * activó Y tiene teléfono (se chequean ambos al leer, no solo el flag).
 * `whatsapp` va en el formato de wa.me: solo dígitos, sin el "+".
 */
function saleContact(owner: { phone: string | null; showPhoneOnSale: boolean }) {
  const digits = owner.phone?.replace(/\D/g, '');
  return owner.showPhoneOnSale && digits ? { whatsapp: digits } : null;
}

export async function getPublicSaleCatalog(token: string) {
  const owner = await prisma.user.findUnique({
    where: { saleShareToken: token },
    // phone/showPhoneOnSale solo para `contact`: nunca pasan por publicOwner().
    select: { id: true, displayName: true, avatarUrl: true, phone: true, showPhoneOnSale: true },
  });
  if (!owner) throw notFound('Este catálogo no existe o ya no está disponible', 'SHARE_NOT_FOUND');

  const entries = await prisma.userGame.findMany({
    relationLoadStrategy: 'join',
    where: { userId: owner.id, forSale: true, status: UserGameStatus.owned },
    select: {
      salePrice: true,
      saleCurrency: true,
      saleCondition: true,
      saleNotes: true,
      saleListedAt: true,
      language: true,
      nameEs: true,
      game: { select: wishlistGameSelect },
    },
    orderBy: { game: { name: 'asc' } },
  });

  return {
    owner: publicOwner(owner),
    contact: saleContact(owner),
    items: entries.map((entry) => ({
      price: decimalToNumber(entry.salePrice),
      currency: entry.saleCurrency,
      condition: entry.saleCondition,
      notes: entry.saleNotes,
      listedAt: entry.saleListedAt,
      language: entry.language,
      nameEs: entry.nameEs,
      game: serializeWishlistGame(entry.game)!,
    })),
  };
}

export async function getPublicWishlist(token: string) {
  const owner = await prisma.user.findUnique({
    where: { wishlistShareToken: token },
    select: { id: true, displayName: true, avatarUrl: true },
  });
  if (!owner) throw notFound('Esta wishlist no existe o ya no está disponible', 'SHARE_NOT_FOUND');

  const items = await prisma.wishlistItem.findMany({
    relationLoadStrategy: 'join',
    where: { userId: owner.id },
    // Las notas son privadas: no se exponen en el link público.
    select: {
      id: true,
      title: true,
      imageUrl: true,
      storeUrl: true,
      storeName: true,
      price: true,
      currency: true,
      priority: true,
      game: { select: wishlistGameSelect },
    },
    orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
  });

  return {
    owner: publicOwner(owner),
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      imageUrl: item.imageUrl ?? item.game?.imageUrl ?? item.game?.thumbnailUrl ?? null,
      storeUrl: item.storeUrl,
      storeName: item.storeName,
      price: decimalToNumber(item.price),
      currency: item.currency,
      priority: item.priority,
      game: serializeWishlistGame(item.game),
    })),
  };
}
