import { Languages } from 'lucide-react';
import {
  GAME_LANGUAGE_META,
  distinctLanguages,
  type GameLanguage,
} from '../../utils/gameLanguage';

interface LanguageBadgeProps {
  /** Idioma de una copia puntual (ej. tu ludoteca). */
  language?: string | null;
  /** Dueños con el idioma de su copia (ej. propuestas de una juntada). */
  owners?: ReadonlyArray<{ language?: string | null }>;
  className?: string;
}

export function LanguageBadge({
  language,
  owners,
  className = '',
}: LanguageBadgeProps) {
  const languages: GameLanguage[] = distinctLanguages([
    { language },
    ...(owners ?? []),
  ]);
  if (languages.length === 0) return null;

  const title = `Idioma de la copia: ${languages
    .map((l) => GAME_LANGUAGE_META[l].label)
    .join(' / ')}`;

  return (
    <span
      role="img"
      title={title}
      aria-label={title}
      className={`relative z-10 inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-canvas-subtle px-1.5 py-0.5 align-middle text-[10px] font-extrabold uppercase tracking-wide text-ink-muted ${className}`}
    >
      <Languages className="h-3 w-3" aria-hidden="true" />
      {languages.map((l) => GAME_LANGUAGE_META[l].short).join(' · ')}
    </span>
  );
}
