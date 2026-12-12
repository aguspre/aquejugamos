import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Text } from '@/ui/text';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Evita cerrar mientras se guarda. */
  locked?: boolean;
  /** Ocupa casi toda la pantalla (formularios largos). */
  tall?: boolean;
}

/** Hoja inferior, como el Sheet de la web en mobile. El botón atrás de Android la cierra. */
export function Sheet({ open, onClose, eyebrow, title, children, footer, locked, tall }: SheetProps) {
  const insets = useSafeAreaInsets();
  const close = () => {
    if (!locked) onClose();
  };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 justify-end">
        <Pressable
          accessibilityLabel="Cerrar"
          accessibilityRole="button"
          onPress={close}
          className="absolute inset-0 bg-black/45"
        />
        <View
          accessibilityViewIsModal
          className={cx('w-full overflow-hidden rounded-t-3xl border border-border bg-surface', tall ? 'h-[92%]' : 'max-h-[92%]')}
        >
          <View className="flex-row items-start justify-between gap-3 border-b border-border px-5 py-4">
            <View className="min-w-0 flex-1">
              {eyebrow ? <Text className="text-xs font-bold text-forest-600">{eyebrow}</Text> : null}
              <Text accessibilityRole="header" className="font-display text-xl font-semibold leading-tight text-ink">
                {title}
              </Text>
            </View>
            <Press
              onPress={close}
              disabled={locked}
              accessibilityLabel="Cerrar"
              className="-mr-1.5 -mt-1 h-11 w-11 shrink-0 items-center justify-center rounded-full"
            >
              <Icon icon={X} className="h-5 w-5 text-ink-muted" />
            </Press>
          </View>
          <ScrollView
            className={tall ? 'flex-1' : undefined}
            contentContainerClassName="gap-4 px-5 pt-5"
            contentContainerStyle={{ paddingBottom: footer ? 20 : Math.max(20, insets.bottom + 12) }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer ? (
            <View className="border-t border-border bg-surface px-5 pt-3.5" style={{ paddingBottom: Math.max(14, insets.bottom + 8) }}>
              {footer}
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
