import { Check } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Icon } from '@/ui/icon';
import { Text } from '@/ui/text';

export interface ToastMessage {
  text: string;
  action?: ReactNode;
}

/** Confirmación flotante (la web la muestra arriba; acá queda a mano aunque hayas bajado). */
export function Toast({ message }: { message: ToastMessage | null }) {
  if (!message) return null;
  return (
    <View pointerEvents="box-none" className="absolute inset-x-4 bottom-4">
      <View
        accessibilityLiveRegion="polite"
        accessibilityRole="summary"
        className="flex-row flex-wrap items-center justify-between gap-2 rounded-2xl border border-forest-200 bg-forest-50 px-4 py-3 shadow-lg"
      >
        <View className="flex-1 flex-row items-center gap-2">
          <Icon icon={Check} className="h-4 w-4 text-forest-600" />
          <Text className="flex-1 text-sm font-semibold text-forest-900">{message.text}</Text>
        </View>
        {message.action}
      </View>
    </View>
  );
}

/** Muestra un mensaje unos segundos, como los setTimeout de la web. */
export function useToast() {
  const [message, setMessage] = useState<ToastMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const show = useCallback((next: ToastMessage, ms = 4000) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage(next);
    timer.current = setTimeout(() => setMessage(null), ms);
  }, []);
  return { message, show, hide: () => setMessage(null) };
}
