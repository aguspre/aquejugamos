import { UserGameStatus } from '@prisma/client';
import { z } from 'zod';

const booleanQueryParam = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    return val === 'true' || val === '1';
  });

export const listLibraryQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.nativeEnum(UserGameStatus).optional(),
  players: z.coerce.number().int().positive().max(99).optional(),
  maxPlayingTime: z.coerce.number().int().positive().max(2000).optional(),
  minWeight: z.coerce.number().min(1).max(5).optional(),
  maxWeight: z.coerce.number().min(1).max(5).optional(),
  mechanicIds: z
    .string()
    .optional()
    .transform((val) =>
      val
        ? val
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean)
        : undefined,
    ),
  includeExpansions: booleanQueryParam,
  sortBy: z.enum(['name', 'rating', 'weight', 'playingTime', 'year']).optional().default('name'),
  sortDir: z.enum(['asc', 'desc']).optional().default('asc'),
});

export const GAME_LANGUAGES = ['es', 'en', 'de', 'fr', 'pt', 'it', 'independent'] as const;

export const libraryGameParamsSchema = z.object({
  gameId: z.string().uuid('gameId debe ser un UUID válido'),
});

/**
 * Estados válidos para un juego de la ludoteca. La wishlist es una sección
 * aparte (/api/wishlist), así que "wishlist" ya no se asigna a user_games.
 */
export const libraryStatusSchema = z
  .nativeEnum(UserGameStatus)
  .refine((status) => status !== UserGameStatus.wishlist, {
    message: 'La wishlist es una sección aparte: agregá el juego desde Wishlist',
  });

export const SALE_CONDITIONS = ['new_sealed', 'like_new', 'good', 'fair'] as const;

export const updateLibraryItemSchema = z.object({
  status: libraryStatusSchema.optional(),
  personalRating: z.number().min(1).max(10).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  language: z.enum(GAME_LANGUAGES).nullable().optional(),
  /** Nombre en español de la copia; vacío lo borra (se usa el nombre de BGG). */
  nameEs: z
    .string()
    // Sin caracteres de control ni de dirección (Postgres rechaza NUL; los bidi engañan).
    .transform((value) => value.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, ''))
    .pipe(z.string().trim().max(200, 'El nombre puede tener hasta 200 caracteres'))
    .transform((value) => value || null)
    .nullable()
    .optional(),
  // Catálogo de venta
  forSale: z.boolean().optional(),
  salePrice: z.number().min(0.01, 'El precio debe ser mayor a 0').max(1_000_000_000).nullable().optional(),
  saleCurrency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Moneda inválida (usá el código de 3 letras, ej. ARS o USD)')
    .optional(),
  saleCondition: z.enum(SALE_CONDITIONS).nullable().optional(),
  saleNotes: z.string().trim().max(1000).nullable().optional(),
});

export const listMechanicsQuerySchema = z.object({
  onlyMine: booleanQueryParam,
});

export type ListLibraryQuery = z.infer<typeof listLibraryQuerySchema>;
export type UpdateLibraryItemInput = z.infer<typeof updateLibraryItemSchema>;
