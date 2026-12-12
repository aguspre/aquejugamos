import type { ConfigContext, ExpoConfig } from 'expo/config';

// Este archivo corre en Node (al armar la config), pero la app no tiene los tipos de Node.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { existsSync, readFileSync } = require('fs') as {
  existsSync(path: string): boolean;
  readFileSync(path: string, encoding: 'utf8'): string;
};

/**
 * Client ID "web" de Google (client_type 3) que Firebase pone en google-services.json.
 * El login con Google nativo lo necesita para pedir un idToken que Firebase acepte.
 */
function readGoogleWebClientId(file: string | undefined): string | undefined {
  if (!file || !existsSync(file)) return undefined;
  try {
    const json = JSON.parse(readFileSync(file, 'utf8')) as {
      client?: { oauth_client?: { client_id?: string; client_type?: number }[] }[];
    };
    for (const client of json.client ?? []) {
      const web = client.oauth_client?.find((o) => o.client_type === 3)?.client_id;
      if (web) return web;
    }
  } catch {
    // Archivo ilegible: se sigue sin login con Google.
  }
  return undefined;
}

/**
 * Configuración de la app. Los valores que dependen del entorno salen de
 * variables (ver .env.example):
 * - EXPO_PUBLIC_API_URL: URL del backend.
 * - EAS_PROJECT_ID: id del proyecto en EAS (por defecto, el del proyecto de Agus).
 * - GOOGLE_SERVICES_JSON: ruta a google-services.json (en EAS, como "file secret").
 * - ANDROID_ARCHS: arquitecturas a compilar, separadas por coma (ej.: arm64-v8a).
 *   Sin valor se compilan todas. eas.json la fija en arm64-v8a para los builds
 *   internos: el APK pesa y tarda mucho menos, y anda en cualquier celular de los
 *   últimos años. Producción (AAB) compila todas y Google Play entrega solo la necesaria.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  // Id del proyecto en EAS (no es secreto). Se puede pisar con EAS_PROJECT_ID.
  const easProjectId = process.env.EAS_PROJECT_ID || 'fd32d684-ce27-4e01-9a91-59c30bf71957';
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? undefined;
  const googleWebClientId =
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || readGoogleWebClientId(googleServicesFile);
  const androidArchs = (process.env.ANDROID_ARCHS as string | undefined)
    ?.split(',')
    .map((arch: string) => arch.trim())
    .filter(Boolean);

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
      'expo-web-browser',
      [
        // Mismas fuentes que la web. En Android se agrupan por familia y peso
        // (font-sans + font-bold → PlusJakartaSans 700); en iOS se usan por nombre de archivo.
        'expo-font',
        {
          android: {
            fonts: [
              {
                fontFamily: 'PlusJakartaSans',
                fontDefinitions: [
                  { path: './assets/fonts/PlusJakartaSans_400Regular.ttf', weight: 400 },
                  { path: './assets/fonts/PlusJakartaSans_500Medium.ttf', weight: 500 },
                  { path: './assets/fonts/PlusJakartaSans_600SemiBold.ttf', weight: 600 },
                  { path: './assets/fonts/PlusJakartaSans_700Bold.ttf', weight: 700 },
                  { path: './assets/fonts/PlusJakartaSans_800ExtraBold.ttf', weight: 800 },
                ],
              },
              {
                fontFamily: 'Fraunces',
                fontDefinitions: [
                  { path: './assets/fonts/Fraunces_600SemiBold.ttf', weight: 600 },
                  { path: './assets/fonts/Fraunces_700Bold.ttf', weight: 700 },
                ],
              },
            ],
          },
          ios: {
            fonts: [
              './assets/fonts/PlusJakartaSans_400Regular.ttf',
              './assets/fonts/PlusJakartaSans_500Medium.ttf',
              './assets/fonts/PlusJakartaSans_600SemiBold.ttf',
              './assets/fonts/PlusJakartaSans_700Bold.ttf',
              './assets/fonts/PlusJakartaSans_800ExtraBold.ttf',
              './assets/fonts/Fraunces_600SemiBold.ttf',
              './assets/fonts/Fraunces_700Bold.ttf',
            ],
          },
        },
      ],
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
      // Login con Google nativo: toma la configuración de google-services.json.
      ...(googleServicesFile ? ['@react-native-google-signin/google-signin'] : []),
      [
        'expo-build-properties',
        {
          android: {
            // R8 y recorte de recursos: achican los builds de release (preview y producción).
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
            ...(androidArchs?.length ? { buildArchs: androidArchs } : {}),
          },
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      eas: { projectId: easProjectId },
      ...(googleWebClientId ? { googleWebClientId } : {}),
    },
  };
};
