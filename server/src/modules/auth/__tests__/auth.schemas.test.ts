import { describe, expect, it } from 'vitest';
import { syncProfileSchema, updateProfileSchema } from '../auth.schemas.js';

describe('updateProfileSchema displayName', () => {
  it('recorta espacios y quita caracteres de control y de dirección', () => {
    expect(updateProfileSchema.parse({ displayName: '  Rodri ‮\u0000' }).displayName).toBe(
      'Rodri',
    );
  });

  it('quita invisibles (zero-width, BOM) pero conserva emojis compuestos con ZWJ', () => {
    expect(updateProfileSchema.parse({ displayName: '\uFEFFAna\u200B\u2060' }).displayName).toBe(
      'Ana',
    );
    const family = 'Flia \u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    expect(updateProfileSchema.parse({ displayName: family }).displayName).toBe(family);
  });

  it('syncProfileSchema aplica la misma sanitización', () => {
    expect(syncProfileSchema.parse({ displayName: ' Rodri\u202E ' }).displayName).toBe('Rodri');
  });

  it('rechaza nombres demasiado cortos o largos', () => {
    expect(updateProfileSchema.safeParse({ displayName: ' a ' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ displayName: 'x'.repeat(81) }).success).toBe(false);
  });
});

describe('updateProfileSchema phone', () => {
  it('normaliza a E.164 descartando separadores', () => {
    expect(updateProfileSchema.parse({ phone: '+54 9 11 1234-5678' }).phone).toBe(
      '+5491112345678',
    );
    expect(updateProfileSchema.parse({ phone: '+1 (415) 555.0100' }).phone).toBe('+14155550100');
  });

  it('vacío o null lo borra; omitido queda undefined', () => {
    expect(updateProfileSchema.parse({ phone: '   ' }).phone).toBeNull();
    expect(updateProfileSchema.parse({ phone: null }).phone).toBeNull();
    expect(updateProfileSchema.parse({}).phone).toBeUndefined();
  });

  it('exige código de país y solo dígitos', () => {
    expect(updateProfileSchema.safeParse({ phone: '11 1234 5678' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ phone: '+0 11 1234 5678' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ phone: '+54 11 abc 5678' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ phone: '+1234567' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ phone: '+1234567890123456' }).success).toBe(false);
  });
});

describe('showPhoneOnSale', () => {
  it('solo acepta booleanos en updateProfileSchema', () => {
    expect(updateProfileSchema.parse({ showPhoneOnSale: true }).showPhoneOnSale).toBe(true);
    expect(updateProfileSchema.safeParse({ showPhoneOnSale: 'true' }).success).toBe(false);
  });

  it('syncProfileSchema descarta phone y showPhoneOnSale', () => {
    const parsed = syncProfileSchema.parse({ phone: '+5491112345678', showPhoneOnSale: true });
    expect(parsed).toEqual({});
  });
});
