import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Configuración de la app. Los valores que dependen del entorno salen de
 * variables (ver .env.example):
 * - EXPO_PUBLIC_API_URL: URL del backend.
 * - EAS_PROJECT_ID: id del proyecto en EAS (por defecto, el del proyecto de Agus).
 * - GOOGLE_SERVICES_JSON: ruta a google-services.json (en EAS, como "file secret").
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  // Id del proyecto en EAS (no es secreto). Se puede pisar con EAS_PROJECT_ID.
  const easProjectId = process.env.EAS_PROJECT_ID || 'fd32d684-ce27-4e01-9a91-59c30bf71957';
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? undefined;

  return {
    ...config,
    name: '¿A qué jugamos?',
    // Deben coincidir con el proyecto en expo.dev (tallmeeple/a-que-jugamos).
    owner: 'tallmeeple',
    slug: 'a-que-jugamos',
    version: '0.1.0',
    orientation: 'portrait',
    icon: './assets/images/icon.png',
    scheme: 'aquejugamos',
    userInterfaceStyle: 'automatic',
    android: {
      package: 'com.aquejugamos.app',
      adaptiveIcon: {
        backgroundColor: '#1E4D3B',
        foregroundImage: './assets/images/android-icon-foreground.png',
        backgroundImage: './assets/images/android-icon-background.png',
        monochromeImage: './assets/images/android-icon-monochrome.png',
      },
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    ios: {
      bundleIdentifier: 'com.aquejugamos.app',
    },
    plugins: [
      'expo-router',
      [
        'expo-splash-screen',
        {
          backgroundColor: '#1E4D3B',
          image: './assets/images/splash-icon.png',
          imageWidth: 96,
        },
      ],
      [
        'expo-notifications',
        {
          color: '#1E4D3B',
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      eas: { projectId: easProjectId },
    },
  };
};
