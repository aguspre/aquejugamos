import { useColorScheme } from 'react-native';

/** Colores de la marca, alineados con la web (client/src/styles/theme.css). */
const light = {
  brand: '#1E4D3B',
  brandText: '#FFFFFF',
  background: '#F6F4EF',
  surface: '#FFFFFF',
  text: '#1F2421',
  muted: '#5E665F',
  border: '#E2DED5',
  danger: '#B4412B',
  accent: '#A84A27',
};

const dark: typeof light = {
  brand: '#5FA582',
  brandText: '#0F1411',
  background: '#121613',
  surface: '#1B211D',
  text: '#ECEFEA',
  muted: '#A3ADA5',
  border: '#2C342F',
  danger: '#E07A62',
  accent: '#E08A5F',
};

export type Palette = typeof light;

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}
