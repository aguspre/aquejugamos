import { Languages } from 'lucide-react-native';
import { View } from 'react-native';
import { GAME_LANGUAGE_META, distinctLanguages, type GameLanguage } from '@/core/utils/gameLanguage';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Text } from '@/ui/text';

interface LanguageBadgeProps {
  language?: string | null;
  owners?: ReadonlyArray<{ language?: string | null }>;
  className?: string;
}

export function LanguageBadge({ language, owners, className }: LanguageBadgeProps) {
  const languages: GameLanguage[] = distinctLanguages([{ language }, ...(owners ?? [])]);
  if (languages.length === 0) return null;
  const title = `Idioma de la copia: ${languages.map((l) => GAME_LANGUAGE_META[l].label).join(' / ')}`;
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={title}
      className={cx('shrink-0 flex-row items-center gap-1 self-start rounded-md border border-border bg-canvas-subtle px-1.5 py-0.5', className)}
    >
      <Icon icon={Languages} className="h-3 w-3 text-ink-muted" />
      <Text className="text-xs font-bold text-ink-muted">{languages.map((l) => GAME_LANGUAGE_META[l].short).join(' · ')}</Text>
    </View>
  );
}
