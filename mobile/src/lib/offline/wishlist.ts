import type { WishlistItem } from '@aquejugamos/shared/domain';
import { wishlistApi, type WishlistItemInput } from '@/core/api/endpoints';
import { cachedThenFresh } from './cache';
import { isNetworkError } from './network';
import { getOutboxItems, queueOffline, shouldQueue } from './outbox';

/** Aplica sobre la wishlist los cambios que todavía no se mandaron. */
function applyPending(items: WishlistItem[]): WishlistItem[] {
  let next = items;
  for (const { op, status } of getOutboxItems()) {
    if (status !== 'pending') continue;
    if (op.kind === 'wishlist.remove') next = next.filter((i) => i.id !== op.itemId);
    else if (op.kind === 'wishlist.update') {
      next = next.map((i) => (i.id === op.itemId ? patchItem(i, op.payload as WishlistItemInput) : i));
    }
  }
  return next;
}

function patchItem(item: WishlistItem, payload: WishlistItemInput): WishlistItem {
  const { bggId, ...fields } = payload;
  // Desvincular de BGG se ve ya; vincular otro juego necesita al servidor (se ve al mandarse).
  const game = bggId === null ? null : item.game;
  return { ...item, ...fields, game, updatedAt: new Date().toISOString() } as WishlistItem;
}

function sortItems(items: WishlistItem[]): WishlistItem[] {
  return [...items].sort((a, b) => a.priority - b.priority || b.createdAt.localeCompare(a.createdAt));
}

/**
 * Wishlist: `apply` recibe al instante la guardada en el celu y después la del
 * servidor. Sin conexión queda la guardada.
 */
export async function loadWishlist(apply: (items: WishlistItem[]) => void): Promise<void> {
  await cachedThenFresh(
    'wishlist',
    () => wishlistApi.list(),
    ({ items }) => apply(sortItems(applyPending(items))),
  );
}

/** Edita un ítem; sin conexión queda en la cola y se devuelve como ya editado. */
export async function updateWishlistItem(item: WishlistItem, payload: WishlistItemInput): Promise<WishlistItem> {
  const queue = async () => {
    await queueOffline({ kind: 'wishlist.update', itemId: item.id, payload: { ...payload }, preview: { gameName: item.title } });
    return patchItem(item, payload);
  };
  if ((await shouldQueue())) return queue();
  try {
    return (await wishlistApi.update(item.id, payload)).item;
  } catch (error) {
    if (isNetworkError(error)) return queue();
    throw error;
  }
}

/** Quita un ítem; sin conexión queda en la cola. */
export async function removeWishlistItem(item: WishlistItem): Promise<void> {
  const queue = () => queueOffline({ kind: 'wishlist.remove', itemId: item.id, preview: { gameName: item.title } });
  if ((await shouldQueue())) return queue();
  try {
    await wishlistApi.remove(item.id);
  } catch (error) {
    if (isNetworkError(error)) return queue();
    throw error;
  }
}
