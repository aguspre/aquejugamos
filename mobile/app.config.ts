import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Configuración de la app. Los valores que dependen del entorno salen de
 * variables (ver .env.example):
 * - EXPO_PUBLIC_API_URL: URL del backend.
 * - EAS_PROJECT_ID: id del proyecto en EAS (necesario para el token de push).
 * - GOOGLE_SERVICES_JSON: ruta a google-services.json (en EAS, como "file secret").
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const easProjectId = process.env.EAS_PROJECT_ID;
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? undefined;

  return {
    ...config,
    name: '¿A qué jugamos?',
    slug: 'aquejugamos',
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
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
    },
  };
};
