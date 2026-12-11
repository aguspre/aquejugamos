import { GAME_LANGUAGE_META, isGameLanguage } from '../../utils/gameLanguage';

interface SaleLanguageDetailProps {
  language?: string | null;
  className?: string;
}

/** "Idioma: Inglés 🇬🇧" para los detalles de un juego en venta. */
export function SaleLanguageDetail({ language, className = '' }: SaleLanguageDetailProps) {
  if (!isGameLanguage(language)) return null;
  const meta = GAME_LANGUAGE_META[language];
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      {language === 'independent' ? meta.label : `Idioma: ${meta.label}`}
      <span aria-hidden="true">{meta.flag}</span>
    </span>
  );
}
