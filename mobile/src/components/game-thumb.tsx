import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '@/lib/theme';

/** Portada chica del juego; si no hay imagen, la inicial sobre el color de marca. */
export function GameThumb({ uri, name, size = 56 }: { uri: string | null; name: string; size?: number }) {
  const c = usePalette();
  const box = { width: size, height: size, borderRadius: 10 };
  if (uri) {
    // expo-image guarda la portada en disco: se sigue viendo sin conexión.
    return (
      <Image
        source={{ uri }}
        style={[box, { backgroundColor: c.border }]}
        cachePolicy="disk"
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View style={[box, styles.placeholder, { backgroundColor: c.brand }]}>
      <Text style={{ color: c.brandText, fontWeight: '800', fontSize: size / 2.5 }}>
        {name.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { alignItems: 'center', justifyContent: 'center' },
});
