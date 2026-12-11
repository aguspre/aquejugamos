import { Pressable, StyleSheet, Text } from 'react-native';
import { usePalette } from '@/lib/theme';

export function Chip({
  label,
  selected,
  disabled = false,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  /** Texto para lectores de pantalla cuando la etiqueta sola no alcanza (ej.: "Votar Catan"). */
  accessibilityLabel?: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        disabled && { opacity: 0.5 },
        { borderColor: selected ? c.brand : c.border, backgroundColor: selected ? c.brand : c.surface },
      ]}
    >
      <Text style={{ color: selected ? c.brandText : c.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
});
