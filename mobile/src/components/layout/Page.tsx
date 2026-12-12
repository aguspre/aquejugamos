import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { cx } from '@/ui/cx';
import { BggBadge } from '../ui/BggBadge';
import { OfflineNotice } from './OfflineNotice';

interface PageProps {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  className?: string;
  /** Sin el "Powered by BGG" del pie. */
  hideFooter?: boolean;
}

/** Contenedor de cada pantalla, como el <main> de la web: padding, aviso sin conexión y pie con BGG. */
export function Page({ children, refreshing = false, onRefresh, className, hideFooter }: PageProps) {
  return (
    <ScrollView
      className="flex-1 bg-canvas"
      contentContainerClassName={cx('gap-6 px-4 pb-10 pt-5', className)}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colorsClassName="accent-forest-600" /> : undefined
      }
    >
      <OfflineNotice />
      {children}
      {hideFooter ? null : <PageFooter />}
    </ScrollView>
  );
}

export function PageFooter() {
  return (
    <View className="mt-4 items-center">
      <BggBadge />
    </View>
  );
}
