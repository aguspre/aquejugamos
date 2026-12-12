import { Image } from '@/ui/image';
import { useState } from 'react';
import { View } from 'react-native';
import type { UserSummary } from '@/core/types/domain';
import { cx } from '@/ui/cx';
import { Text } from '@/ui/text';

interface UserAvatarProps {
  user: UserSummary;
  /** Tamaño y texto, como en la web: "h-6 w-6 text-[10px]". */
  className?: string;
  textClassName?: string;
}

export function UserAvatar({ user, className = 'h-6 w-6', textClassName = 'text-[10px]' }: UserAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(user.avatarUrl && failedUrl !== user.avatarUrl);
  return (
    <View
      className={cx('shrink-0 items-center justify-center overflow-hidden rounded-full', className)}
      style={{ backgroundColor: user.accentColor }}
      accessibilityLabel={user.displayName}
    >
      {showImage ? (
        <Image
          source={{ uri: user.avatarUrl }}
          className="h-full w-full"
          contentFit="cover"
          cachePolicy="disk"
          onError={() => setFailedUrl(user.avatarUrl ?? null)}
        />
      ) : (
        <Text className={cx('font-bold text-white', textClassName)}>{user.initials}</Text>
      )}
    </View>
  );
}
