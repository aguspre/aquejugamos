import { Text as RNText, type TextProps } from 'react-native';
import { withTextDefaults } from './cx';

/**
 * Texto con la tipografía y el color base de la web (Plus Jakarta Sans, ink).
 * Equivale a <p>, <span>, <h1>… de las pantallas web.
 */
export function Text({ className, ...props }: TextProps & { className?: string }) {
  return <RNText {...props} className={withTextDefaults(className)} />;
}
