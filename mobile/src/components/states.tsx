import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePalette } from '@/lib/theme';

export function LoadingState() {
  const c = usePalette();
  return (
    <View style={styles.center}>
      <ActivityIndicator color={c.brand} />
    </View>
  );
}

export function MessageState({
  title,
  detail,
  actionLabel,
  onAction,
}: {
  title: string;
  detail?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const c = usePalette();
  return (
    <View style={styles.center}>
      <Text style={[styles.title, { color: c.text }]}>{title}</Text>
      {detail ? <Text style={[styles.detail, { color: c.muted }]}>{detail}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          style={[styles.button, { backgroundColor: c.brand }]}
        >
          <Text style={{ color: c.brandText, fontWeight: '600' }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  title: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  detail: { fontSize: 14, textAlign: 'center' },
  button: { marginTop: 12, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 },
});
