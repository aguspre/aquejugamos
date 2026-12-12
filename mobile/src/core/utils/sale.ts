import { WEB_URL } from '@/lib/config';
import type { SaleCondition, WishlistPriority } from '../types/domain';
import { isGameLanguage } from './gameLanguage';

export const SALE_CONDITION_OPTIONS: { id: SaleCondition; label: string; hint: string }[] = [
  { id: 'new_sealed', label: 'Nuevo / cerrado', hint: 'Sin abrir, con el film original' },
  { id: 'like_new', label: 'Como nuevo', hint: 'Abierto, componentes impecables' },
  { id: 'good', label: 'Buen estado', hint: 'Uso normal, todo completo' },
  { id: 'fair', label: 'Con detalles', hint: 'Desgaste visible o faltantes menores' },
];

export function saleConditionLabel(condition: SaleCondition | null | undefined): string | null {
  if (!condition) return null;
  return SALE_CONDITION_OPTIONS.find((opt) => opt.id === condition)?.label ?? null;
}

export const CURRENCY_OPTIONS = ['ARS', 'USD', 'EUR'] as const;

/** Formatea un precio con el estilo argentino: $ 45.999 / US$ 120. */
export function formatPrice(price: number | null | undefined, currency = 'ARS'): string | null {
  if (price === null || price === undefined || !Number.isFinite(price)) return null;
  try {
    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency,
      minimumFractionDigits: Number.isInteger(price) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(price);
  } catch {
    return `${currency} ${price.toLocaleString('es-AR')}`;
  }
}

/**
 * Interpreta lo que escribe el usuario en un campo de precio:
 * "45000", "45.000", "45.000,50", "45000.5" → número (o null si está vacío/no válido).
 */
export function parsePriceInput(raw: string): number | null {
  const value = raw.replace(/[^\d.,]/g, '');
  if (!value) return null;
  let normalized = value;
  const lastDot = value.lastIndexOf('.');
  const lastComma = value.lastIndexOf(',');
  if (lastDot !== -1 && lastComma !== -1) {
    normalized =
      lastComma > lastDot ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, '');
  } else if (lastComma !== -1) {
    normalized = value.replace(/,/g, '.');
  } else if (lastDot !== -1 && (value.length - lastDot - 1 === 3 || value.split('.').length > 2)) {
    normalized = value.replace(/\./g, '');
  }
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : null;
}

export const WISHLIST_PRIORITY_OPTIONS: {
  id: WishlistPriority;
  label: string;
  className: string;
}[] = [
  {
    id: 1,
    label: 'La quiero ya',
    className: 'border-terracotta-200 bg-terracotta-50 text-terracotta-700',
  },
  { id: 2, label: 'Me gustaría', className: 'border-ochre-100 bg-ochre-50 text-ochre-700' },
  { id: 3, label: 'Algún día', className: 'border-border bg-canvas-subtle text-ink-muted' },
];

export function wishlistPriorityMeta(priority: WishlistPriority) {
  return WISHLIST_PRIORITY_OPTIONS.find((opt) => opt.id === priority) ?? WISHLIST_PRIORITY_OPTIONS[1]!;
}

/**
 * Formato de la vista previa del link: "compact" (miniatura cuadrada, para
 * WhatsApp y comentarios) o "full" (imagen horizontal, para publicaciones).
 */
export type ShareLinkFormat = 'compact' | 'full';

/** Link público absoluto para compartir. El formato solo cambia la vista previa. */
export function buildPublicShareUrl(
  kind: 'sale' | 'wishlist',
  token: string,
  format: ShareLinkFormat = 'compact',
): string {
  const path = kind === 'sale' ? `/venta/${token}` : `/wishlist/${token}`;
  // Debe coincidir con FULL_FORMAT_QUERY de client/api/og-preview.js y vercel.json.
  const query = format === 'full' ? '?formato=completo' : '';
  return `${WEB_URL}${path}${query}`;
}

/** Limpia el título de una tienda para buscarlo en BGG ("Cascadia - Juego de Mesa | Tienda" → "Cascadia"). */
export function cleanStoreTitleForSearch(title: string): string {
  return title
    .split(/\s[|–—-]\s|\s\(|,/)[0]!
    .replace(/juego de mesa|board ?game|en español|español|nuevo|original/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sameName(a: string, b: string) {
  const clean = (text: string) =>
    text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  return clean(a) === clean(b);
}

/**
 * Título de un juego en venta: el nombre en español y, si la copia está en
 * otro idioma, el nombre original entre paréntesis.
 * Ej.: "El gato en la caja (Cat in the Box)".
 */
export function saleGameTitle(
  name: string,
  nameEs: string | null | undefined,
  language: string | null | undefined,
): string {
  const spanish = nameEs?.trim();
  if (!spanish) return name;
  const otherLanguage = isGameLanguage(language) && language !== 'es' && language !== 'independent';
  return otherLanguage && !sameName(spanish, name) ? `${spanish} (${name})` : spanish;
}

const APP_NAME = '¿A qué jugamos?';

/** Un juego del carrito, ya resuelto contra el catálogo. */
export interface SaleCartLine {
  title: string;
  price: number | null;
  currency: string;
  condition: SaleCondition | null;
}

/**
 * Total del carrito: suma por moneda (puede haber ARS y USD mezclados) y
 * cuántos juegos no tienen precio publicado. Ej.: "$ 45.000 + US$ 120".
 */
export function saleCartTotal(lines: SaleCartLine[]): { label: string | null; unpriced: number } {
  const byCurrency = new Map<string, number>();
  let unpriced = 0;
  for (const line of lines) {
    if (line.price === null || !Number.isFinite(line.price)) {
      unpriced += 1;
      continue;
    }
    byCurrency.set(line.currency, (byCurrency.get(line.currency) ?? 0) + line.price);
  }
  const parts = [...byCurrency.entries()]
    .map(([currency, amount]) => formatPrice(Math.round(amount * 100) / 100, currency))
    .filter((part): part is string => Boolean(part));
  return { label: parts.length ? parts.join(' + ') : null, unpriced };
}

/** Mensaje para pedirle al dueño los juegos del carrito. */
export function buildSaleCartMessage({
  ownerName,
  lines,
  catalogUrl,
}: {
  ownerName: string;
  lines: SaleCartLine[];
  catalogUrl: string;
}): string {
  const items = lines.map((line) => {
    const price = formatPrice(line.price, line.currency) ?? 'precio a consultar';
    const condition = saleConditionLabel(line.condition);
    return `• ${line.title} — ${price}${condition ? ` (${condition})` : ''}`;
  });
  const { label, unpriced } = saleCartTotal(lines);
  const total = label
    ? `Total: ${label}${unpriced ? ` (+${unpriced} a consultar)` : ''}`
    : null;

  return [
    `¡Hola, ${ownerName}! Vi tu catálogo de venta en ${APP_NAME} y me interesa${lines.length === 1 ? '' : 'n'}:`,
    ...items,
    ...(total && lines.length > 1 ? [total] : []),
    '',
    catalogUrl,
  ].join('\n');
}

/** Saludo genérico para escribirle al dueño sin armar un carrito. */
export function buildSaleGreetingMessage({
  ownerName,
  catalogUrl,
}: {
  ownerName: string;
  catalogUrl: string;
}): string {
  return `¡Hola, ${ownerName}! Vi tu catálogo de venta en ${APP_NAME} y quería consultarte por tus juegos.\n\n${catalogUrl}`;
}

/** Link de WhatsApp con el mensaje precargado (null si el número no es válido). */
export function buildWhatsAppUrl(phoneDigits: string, text: string): string | null {
  if (!/^[1-9]\d{7,14}$/.test(phoneDigits)) return null;
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;
}
