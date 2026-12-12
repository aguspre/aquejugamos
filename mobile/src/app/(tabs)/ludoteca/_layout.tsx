import { Stack } from 'expo-router';
import { useCSSVariable } from 'uniwind';

/** Mis juegos, Wishlist y En venta: se cambia entre ellas con las pestañas de arriba, sin animación. */
export default function LibraryLayout() {
  const canvas = useCSSVariable('--color-canvas');
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'none',
        contentStyle: { backgroundColor: typeof canvas === 'string' ? canvas : undefined },
      }}
    />
  );
}
