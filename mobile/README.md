# ¿A qué jugamos? — app mobile

App Android (y más adelante iOS) hecha con **Expo SDK 58 + Expo Router**. Usa el mismo backend y la misma cuenta de Firebase que la web.

| Qué | Dónde |
| --- | --- |
| Pantallas (rutas de Expo Router) | `src/app/` |
| Login, API, push, tema | `src/context/`, `src/lib/` |
| Tipos y cliente HTTP compartidos con la web | `../packages/shared/` |
| Configuración de la app (nombre, paquete, plugins, proyecto EAS) | `app.config.ts` |
| Perfiles de compilación | `eas.json` |

> **Importante:** el repo es un monorepo con npm workspaces. `npm install` se corre **en la raíz** del repo. Los comandos de Expo y EAS se corren **dentro de `mobile/`**.

---

## 1. Requisitos

- **Git**.
- **Node.js 22** (con npm 10 o superior). Verificá con `node -v`.
- **Una cuenta de Expo** con acceso al proyecto [`tallmeeple/a-que-jugamos`](https://expo.dev/accounts/tallmeeple/projects/a-que-jugamos). Pedile a quien lo administra que te sume.
- **Un celular Android** con la depuración USB o la instalación de apps desconocidas habilitada, **o** un emulador de Android Studio.
- Opcional, solo para compilar en tu máquina: **Android Studio** con el SDK de Android y **JDK 17**.

No hace falta instalar `eas-cli` globalmente: se usa con `npx eas-cli@latest`.

## 2. Primera vez

```bash
git clone https://github.com/aguspre/aquejugamos.git
cd aquejugamos
git checkout feature/mobile-app   # mientras la app viva en esta rama
npm install                       # en la raíz: instala web, backend, app y paquete compartido
cd mobile
cp .env.example .env              # en PowerShell: copy .env.example .env
npx eas-cli@latest login
```

### Variables de entorno (`mobile/.env`)

| Variable | Para qué | Ejemplo |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | URL del backend, sin barra final. Se incrusta en la app al compilar. | `http://192.168.0.10:3001` (local) o la URL de producción |
| `EAS_PROJECT_ID` | Opcional. Solo para usar otro proyecto de EAS; por defecto va el de `app.config.ts`. | |
| `GOOGLE_SERVICES_JSON` | Ruta a `google-services.json` (ver sección 5). | `./google-services.json` |

`.env`, `google-services.json` y las claves **no se suben al repo** (están en `.gitignore`).

## 3. Instalar el build de desarrollo en el celular

La app usa módulos nativos (notificaciones, almacenamiento), así que **Expo Go no alcanza**. Hay que instalar un "development build" una vez, y después el código se recarga en caliente sin recompilar.

```bash
cd mobile
npx eas-cli@latest build --profile development --platform android
```

EAS compila en la nube (tarda unos 10–20 minutos) y al final muestra un link y un QR para bajar el APK. Instalalo en el celular.

Hay que volver a compilar solo si cambian dependencias nativas, plugins o `app.config.ts`. Si solo cambia código en `src/`, no.

## 4. Desarrollo diario

### Levantar el backend (opcional)

Podés apuntar la app al backend de producción o a uno local. Para el local, seguí el README de la raíz (Postgres + `npm run dev:server`). El backend escucha en `0.0.0.0:3001`.

El celular **no ve `localhost` de tu compu**. En `EXPO_PUBLIC_API_URL` poné la IP de tu compu en la red local (por ejemplo `http://192.168.0.10:3001`). En Windows la ves con `ipconfig`, en macOS/Linux con `ipconfig getifaddr en0` o `ip addr`. Compu y celular tienen que estar en la misma red Wi-Fi.

### Levantar la app

```bash
# desde la raíz
npm run dev:mobile
# o desde mobile/
npx expo start
```

Abrí la app de desarrollo en el celular y escaneá el QR, o elegí el servidor que aparece en la lista. Si la red no deja conectar (Wi-Fi corporativa, VPN), usá `npx expo start --tunnel`.

### Antes de subir cambios

```bash
cd mobile
npm run typecheck          # TypeScript
npm run export:android     # arma el bundle de Android sin dispositivo, para ver que compile
cd ..
npm run build              # web y backend siguen compilando
npm test --workspace=server
```

Los cambios de la app van a la rama `feature/mobile-app` (o a ramas que salen de ahí).

## 5. Notificaciones push

El backend guarda el token de Expo de cada dispositivo (`POST/DELETE /api/push/devices`) y manda los avisos por el servicio de push de Expo, que en Android los entrega por Firebase Cloud Messaging (FCM). Avisos actuales:

- Juntada nueva en tu grupo.
- Juntada cerrada (se eligió el juego) o cancelada.
- Partida registrada en un grupo en la que jugaste.

Tocar un aviso abre la juntada o el historial.

Configuración, una sola vez por proyecto:

1. **App Android en Firebase.** En la consola de Firebase, proyecto `aquejugamos-81425`, agregá una app Android con el paquete `com.aquejugamos.app` y bajá `google-services.json` a `mobile/`.
2. **Subirlo a EAS** para que los builds en la nube lo tengan:
   ```bash
   npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret --environment development --environment preview --environment production
   ```
3. **Credencial FCM v1.** En Firebase, *Configuración del proyecto → Cuentas de servicio*, generá una clave privada (JSON). Después:
   ```bash
   npx eas-cli@latest credentials
   ```
   Elegí Android → `development` (o el perfil que corresponda) → *Google Service Account* → *Push Notifications (FCM V1)* y subí ese JSON. **No subas esa clave al repo.**
4. Recompilá el build de desarrollo (sección 3).

Para probar: iniciá sesión en la app, aceptá el permiso de notificaciones y, desde la web con **otra cuenta** del mismo grupo, creá una juntada. También podés mandar un aviso de prueba desde la [herramienta de push de Expo](https://expo.dev/notifications) con el token que muestra el log de Metro.

En la pantalla **Cuenta** hay un botón para reintentar la activación de los avisos si algo falló.

## 6. Compilar para probar o publicar

| Perfil (`eas.json`) | Qué genera | Para qué |
| --- | --- | --- |
| `development` | APK con el cliente de desarrollo | Programar con recarga en caliente |
| `preview` | APK independiente | Pasárselo a testers sin Play Store |
| `production` | AAB firmado | Subir a Google Play |

Para `preview` y `production` la URL del backend se toma en el momento del build. Definila en EAS una vez:

```bash
npx eas-cli@latest env:create --name EXPO_PUBLIC_API_URL --value https://<backend-de-produccion> --visibility plaintext --environment preview --environment production
```

Después:

```bash
npx eas-cli@latest build --profile preview --platform android
npx eas-cli@latest build --profile production --platform android
npx eas-cli@latest submit --platform android   # sube el último AAB a Google Play
```

**Tamaño y arquitecturas.** Los perfiles `development` y `preview` compilan solo `arm64-v8a` (variable `ANDROID_ARCHS` en `eas.json`), que cubre cualquier celular Android de los últimos años: el APK pesa una fracción y Gradle tarda bastante menos. Para un emulador x86 o un celular muy viejo, cambiá ese valor (por ejemplo `arm64-v8a,armeabi-v7a`) o borralo para compilar todas. `production` compila todas, y Google Play entrega a cada celular solo la suya. Los builds de release (`preview` y `production`) además pasan por R8 y recorte de recursos (`expo-build-properties` en `app.config.ts`). El APK de `development` siempre va a pesar más que el final porque trae las herramientas de desarrollo.

La primera vez, EAS ofrece generar y guardar el keystore de firma: aceptá y **no lo pierdas**, porque Play Store exige la misma firma en cada versión. Los números de versión de Android los incrementa EAS solo (`autoIncrement`).

### Builds desde GitHub

`.github/workflows/eas-build.yml` dispara un build de Android en EAS (perfil `preview`) cuando se abre, se reabre o se marca como lista una PR hacia `main` que toca `mobile/`, `packages/shared/` o el lockfile. Para pedir otro build después de nuevos commits, poné la etiqueta `eas-build` en la PR (sacala y volvé a ponerla para el siguiente). También se puede correr a mano desde la pestaña **Actions** → *EAS build (Android)* → *Run workflow*, eligiendo rama y perfil. El workflow comenta en la PR el link al build en expo.dev.

No corre en cada commit para no gastar el cupo mensual del plan gratis de EAS. Para sumar otras ramas destino, agregalas en `branches` del workflow.

Necesita una sola vez el secret `EXPO_TOKEN` en GitHub (*Settings → Secrets and variables → Actions*), con un token personal creado en expo.dev (*Account settings → Access tokens*). Las PRs desde forks no corren porque no tienen acceso al secret.

### Compilar en tu máquina (sin EAS)

Con Android Studio, el SDK y JDK 17 instalados:

```bash
cd mobile
npx expo run:android            # genera android/, compila e instala en el celular o emulador conectado
```

La carpeta `android/` es generada y no se sube al repo. También existe `npx eas-cli@latest build --local`, que usa los mismos perfiles de `eas.json` pero compila en tu máquina.

## 7. Problemas comunes

| Síntoma | Solución |
| --- | --- |
| `The expo package was not found` o EAS crea un `eas.json` nuevo | Estás en la raíz del repo. Corré los comandos de Expo/EAS desde `mobile/`. Borrá el `eas.json` que se haya creado en la raíz. |
| Expo dice que `react` debería ser 19.3.0 | Es a propósito: la app usa la misma versión que la web (19.3.1) para que haya una sola copia de React en el monorepo. Está en `expo.install.exclude`. |
| `Invalid hook call` o "más de una copia de React" | Borrá `node_modules` (raíz y `mobile/`) y corré `npm install` en la raíz. No corras `npm install` dentro de `mobile/`. |
| La app no conecta con el backend local | Usá la IP de la red local, no `localhost`. Revisá el firewall de Windows para el puerto 3001. |
| "Falta configurar el proyecto de EAS" en Cuenta | Revisá `extra.eas.projectId` en `app.config.ts` (o `EAS_PROJECT_ID`). |
| No llegan los avisos | Que el build tenga `google-services.json` (sección 5), que esté cargada la credencial FCM en EAS, que el permiso esté aceptado y que la acción la haga otra cuenta (a quien la hace no se le avisa). |
| EAS se queja del slug o del dueño | `owner` y `slug` en `app.config.ts` tienen que coincidir con `tallmeeple/a-que-jugamos` en expo.dev. |
