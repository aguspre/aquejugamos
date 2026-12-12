import { View } from 'react-native';
import type { UserSummary } from '@/core/types/domain';
import { cx } from '@/ui/cx';
import { Text } from '@/ui/text';
import { UserAvatar } from './UserAvatar';

interface OwnerAvatarStackProps {
  owners: UserSummary[];
  maxVisible?: number;
  size?: 'sm' | 'md';
  showNames?: boolean;
  prefix?: string;
}

function formatOwnerNames(owners: UserSummary[]): string {
  if (owners.length === 0) return '';
  if (owners.length === 1) return owners[0]!.displayName;
  if (owners.length === 2) return `${owners[0]!.displayName} y ${owners[1]!.displayName}`;
  const rest = owners.length - 2;
  return `${owners[0]!.displayName}, ${owners[1]!.displayName} y ${rest} más`;
}

export function OwnerAvatarStack({ owners, maxVisible = 3, size = 'sm', showNames = true, prefix }: OwnerAvatarStackProps) {
  if (owners.length === 0) return null;
  const visible = owners.slice(0, maxVisible);
  const overflow = owners.length - visible.length;
  const avatarSize = size === 'md' ? 'h-7 w-7' : 'h-6 w-6';
  const avatarText = size === 'md' ? 'text-[11px]' : 'text-[10px]';
  const resolvedPrefix = prefix ?? (owners.length === 1 ? 'Lo lleva' : 'Lo llevan');

  return (
    <View className="min-w-0 flex-row items-center gap-2">
      <View className="shrink-0 flex-row" importantForAccessibility="no-hide-descendants">
        {visible.map((owner, i) => (
          <UserAvatar
            key={owner.id}
            user={owner}
            className={cx('border-2 border-surface', avatarSize, i > 0 && '-ml-2')}
            textClassName={avatarText}
          />
        ))}
        {overflow > 0 && (
          <View className={cx('-ml-2 items-center justify-center rounded-full border-2 border-surface bg-canvas-deep', avatarSize)}>
            <Text className={cx('font-bold text-ink-muted', avatarText)}>+{overflow}</Text>
          </View>
        )}
      </View>
      {showNames && (
        <Text className="flex-1 text-xs text-ink-muted" numberOfLines={1}>
          {resolvedPrefix ? <Text className="font-medium text-ink-subtle">{resolvedPrefix}: </Text> : null}
          <Text className="font-semibold text-ink">{formatOwnerNames(owners)}</Text>
        </Text>
      )}
    </View>
  );
}
