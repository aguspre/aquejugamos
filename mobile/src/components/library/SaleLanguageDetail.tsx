import { GAME_LANGUAGE_META, isGameLanguage } from '@/core/utils/gameLanguage';
import { cx } from '@/ui/cx';
import { Text } from '@/ui/text';

/** "Idioma: Inglés 🇬🇧" para los detalles de un juego en venta. */
export function SaleLanguageDetail({ language, className }: { language?: string | null; className?: string }) {
  if (!isGameLanguage(language)) return null;
  const meta = GAME_LANGUAGE_META[language];
  return (
    <Text className={cx('text-xs text-ink-muted', className)}>
      {language === 'independent' ? meta.label : `Idioma: ${meta.label}`} {meta.flag}
    </Text>
  );
}
