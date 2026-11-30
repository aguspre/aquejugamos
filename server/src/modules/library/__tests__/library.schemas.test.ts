import { describe, expect, it } from 'vitest';
import { updateLibraryItemSchema } from '../library.schemas.js';

describe('updateLibraryItemSchema language', () => {
  it('acepta códigos válidos y null para borrar', () => {
    expect(updateLibraryItemSchema.parse({ language: 'es' }).language).toBe('es');
    expect(updateLibraryItemSchema.parse({ language: 'independent' }).language).toBe(
      'independent',
    );
    expect(updateLibraryItemSchema.parse({ language: null }).language).toBeNull();
  });

  it('omitido queda undefined y rechaza códigos desconocidos', () => {
    expect(updateLibraryItemSchema.parse({}).language).toBeUndefined();
    expect(updateLibraryItemSchema.safeParse({ language: 'klingon' }).success).toBe(false);
  });
});
