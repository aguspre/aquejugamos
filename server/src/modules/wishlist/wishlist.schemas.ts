import { z } from 'zod';

/** URL http(s) sin credenciales (se muestra como link en páginas públicas). */
const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .url('Debe ser un link válido')
  .refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
    } catch {
      return false;
    }
  }, 'Solo se admiten links http o https');

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Moneda inválida (usá el código de 3 letras, ej. ARS o USD)');

const priceSchema = z.number().min(0.01, 'El precio debe ser mayor a 0').max(1_000_000_000);

export const wishlistItemParamsSchema = z.object({
  id: z.string().uuid('id debe ser un UUID válido'),
});

export const createWishlistItemSchema = z
  .object({
    bggId: z.number().int().positive().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    imageUrl: httpUrl.nullable().optional(),
    storeUrl: httpUrl.nullable().optional(),
    storeName: z.string().trim().max(120).nullable().optional(),
    price: priceSchema.nullable().optional(),
    currency: currencySchema.optional(),
    priority: z.number().int().min(1).max(3).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((value) => value.bggId !== undefined || Boolean(value.title), {
    message: 'Indicá un juego de BGG o un título',
    path: ['title'],
  });

export const updateWishlistItemSchema = z.object({
  /** null desvincula el juego de BGG */
  bggId: z.number().int().positive().nullable().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  imageUrl: httpUrl.nullable().optional(),
  storeUrl: httpUrl.nullable().optional(),
  storeName: z.string().trim().max(120).nullable().optional(),
  price: priceSchema.nullable().optional(),
  currency: currencySchema.optional(),
  priority: z.number().int().min(1).max(3).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const linkPreviewSchema = z.object({
  url: z.string().trim().min(1).max(2000),
});

export type CreateWishlistItemInput = z.infer<typeof createWishlistItemSchema>;
export type UpdateWishlistItemInput = z.infer<typeof updateWishlistItemSchema>;
