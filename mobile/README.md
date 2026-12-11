# ¿A qué jugamos? — app mobile

App Expo (React Native) que usa el mismo backend que la web. Etapa 1: login,
próximas juntadas, historial y avisos push.

## Puesta en marcha

1. Instalar dependencias desde la raíz del repo: `npm install`.
2. Copiar `.env.example` a `.env` y completar `EXPO_PUBLIC_API_URL` con la URL del backend.
3. El proyecto de EAS ya está vinculado en `app.config.ts` (id `fd32d684-…`). Iniciá sesión con `npx eas-cli@latest login`.
4. En Firebase (proyecto `aquejugamos-81425`) agregar una app Android con el paquete
   `com.aquejugamos.app`, bajar `google-services.json` a esta carpeta (no se sube al repo)
   y, en EAS, subirlo como secreto de tipo archivo `GOOGLE_SERVICES_JSON`.
5. Subir a EAS la credencial FCM v1 (clave de cuenta de servicio de Firebase):
   `npx eas credentials` → Android → Push Notifications.
6. Compilar el build de desarrollo e instalarlo en el celular:
   `npx eas build --profile development --platform android`.
7. Levantar Metro: `npm run dev:mobile` (desde la raíz).

Expo Go no alcanza: los avisos push necesitan el build de desarrollo.

## Avisos push

El backend guarda el token de Expo de cada dispositivo (`/api/push/devices`) y manda
los avisos por el servicio de push de Expo. Tocar un aviso abre la juntada o el historial.

## Notas

- `react` está fijado en la misma versión que la web (19.3.1) para que haya una sola
  copia en el monorepo; Expo espera 19.3.0, por eso está en `expo.install.exclude`.
- Verificación sin dispositivo: `npm run typecheck` y `npm run export:android`.
