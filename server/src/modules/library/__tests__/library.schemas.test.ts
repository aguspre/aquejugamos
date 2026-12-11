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

describe('updateLibraryItemSchema nameEs', () => {
  it('recorta espacios y convierte vacío en null', () => {
    expect(updateLibraryItemSchema.parse({ nameEs: '  El gato en la caja ' }).nameEs).toBe(
      'El gato en la caja',
    );
    expect(updateLibraryItemSchema.parse({ nameEs: '   ' }).nameEs).toBeNull();
    expect(updateLibraryItemSchema.parse({ nameEs: null }).nameEs).toBeNull();
    expect(updateLibraryItemSchema.parse({}).nameEs).toBeUndefined();
  });

  it('quita caracteres de control y de dirección', () => {
    expect(updateLibraryItemSchema.parse({ nameEs: 'Azul\u0000\u202E' }).nameEs).toBe('Azul');
  });

  it('rechaza nombres de más de 200 caracteres', () => {
    expect(updateLibraryItemSchema.safeParse({ nameEs: 'a'.repeat(201) }).success).toBe(false);
  });
});
