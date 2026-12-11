import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useIsOnline } from '@/lib/offline/network';
import { useOutbox } from '@/lib/offline/outbox';
import { usePalette } from '@/lib/theme';

/**
 * Estado del modo sin conexión: si se ven datos guardados, cuántos cambios
 * esperan conexión y si alguno falló (eso lleva a Cuenta, donde se pueden ver).
 */
export function OfflineBanner() {
  const c = usePalette();
  const online = useIsOnline();
  const { items, syncing } = useOutbox();
  const pending = items.filter((i) => i.status === 'pending').length;
  const failed = items.filter((i) => i.status === 'failed').length;

  const parts: string[] = [];
  if (!online) parts.push('Sin conexión: ves lo guardado en el celu.');
  if (pending > 0) {
    parts.push(
      syncing && online
        ? 'Enviando cambios…'
        : `${pending} ${pending === 1 ? 'cambio espera' : 'cambios esperan'} conexión.`,
    );
  }
  if (failed > 0) {
    parts.push(`${failed} ${failed === 1 ? 'cambio no se pudo' : 'cambios no se pudieron'} enviar.`);
  }
  if (parts.length === 0) return null;

  const text = parts.join(' ');
  const style = [styles.banner, { borderColor: failed > 0 ? c.danger : c.border, backgroundColor: c.surface }];
  if (failed > 0) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Abre Cuenta para ver los cambios que fallaron"
        onPress={() => router.navigate('/cuenta')}
        style={style}
      >
        <Text style={{ color: c.text }}>
          {text} <Text style={{ color: c.brand, fontWeight: '700' }}>Ver</Text>
        </Text>
      </Pressable>
    );
  }
  return (
    <Text accessibilityLiveRegion="polite" style={[style, { color: c.muted }]}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  banner: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
});
