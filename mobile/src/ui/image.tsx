import { Image as ExpoImage } from 'expo-image';
import { withUniwind } from 'uniwind';

/** expo-image (caché en disco) con soporte de className. */
export const Image = withUniwind(ExpoImage);
