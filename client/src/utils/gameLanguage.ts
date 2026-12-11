export const GAME_LANGUAGES = [
  'es',
  'en',
  'de',
  'fr',
  'pt',
  'it',
  'independent',
] as const;

export type GameLanguage = (typeof GAME_LANGUAGES)[number];

export const GAME_LANGUAGE_META: Record<
  GameLanguage,
  { short: string; label: string; flag: string }
> = {
  es: { short: 'ES', label: 'Español', flag: '🇪🇸' },
  en: { short: 'EN', label: 'Inglés', flag: '🇬🇧' },
  de: { short: 'DE', label: 'Alemán', flag: '🇩🇪' },
  fr: { short: 'FR', label: 'Francés', flag: '🇫🇷' },
  pt: { short: 'PT', label: 'Portugués', flag: '🇵🇹' },
  it: { short: 'IT', label: 'Italiano', flag: '🇮🇹' },
  independent: { short: 'Indep.', label: 'Independiente del idioma', flag: '🌐' },
};

export function isGameLanguage(value: unknown): value is GameLanguage {
  return (
    typeof value === 'string' &&
    (GAME_LANGUAGES as readonly string[]).includes(value)
  );
}

/** Idiomas distintos (en orden de aparición) de una lista de copias. */
export function distinctLanguages(
  items: ReadonlyArray<{ language?: string | null } | undefined>,
): GameLanguage[] {
  const seen = new Set<GameLanguage>();
  for (const item of items) {
    if (isGameLanguage(item?.language)) seen.add(item.language);
  }
  return Array.from(seen);
}
