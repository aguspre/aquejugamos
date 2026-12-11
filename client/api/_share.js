// Helpers compartidos por og-preview.js y og-image.js para los links públicos
// de wishlist (/wishlist/:token) y catálogo de venta (/venta/:token).
// El prefijo "_" hace que Vercel no lo publique como función.

const FETCH_TIMEOUT_MS = 4500;
// Mismo formato que valida el backend en /api/public/:kind/:token.
const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{16,32}$/;
export const MAX_COVERS = 8;

export function isShareKind(kind) {
  return kind === 'sale' || kind === 'wishlist';
}

export function isValidShareToken(token) {
  return typeof token === 'string' && SHARE_TOKEN_RE.test(token);
}

export function resolveApiBase() {
  return (
    process.env.API_BASE_URL ||
    process.env.VITE_API_BASE_URL ||
    process.env.VITE_API_URL ||
    ''
  ).replace(/\/+$/, '');
}

// Solo bajamos portadas de BGG: las imágenes que carga el usuario en la
// wishlist pueden apuntar a cualquier host (riesgo de SSRF desde la función).
const COVER_HOST_RE = /(^|\.)(geekdo-images\.com|geekdo-static\.com)$/i;

export function isAllowedCoverUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      (parsed.port === '' || parsed.port === '443') &&
      COVER_HOST_RE.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function pickCover(item) {
  const game = item?.game;
  // Preferimos la miniatura: pesa poco y alcanza para el collage.
  return [game?.thumbnailUrl, game?.imageUrl].find(isAllowedCoverUrl) ?? null;
}

/** Datos mínimos de un link público, o null si no existe o falló el backend. */
export async function fetchShareData(apiBase, kind, shareToken) {
  if (!apiBase || !isShareKind(kind) || !isValidShareToken(shareToken)) return null;

  const endpoint = `${apiBase}/api/public/${kind}/${encodeURIComponent(shareToken)}`;
  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AQueJugamos-OGPreview/1.0',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!response.ok) return null;
    const data = await response.json();
    const ownerName = data?.owner?.displayName;
    if (typeof ownerName !== 'string' || !ownerName.trim()) return null;
    const items = Array.isArray(data.items) ? data.items : [];
    const covers = [];
    for (const item of items) {
      const cover = pickCover(item);
      if (cover && !covers.includes(cover)) covers.push(cover);
      if (covers.length >= MAX_COVERS) break;
    }
    return {
      kind,
      ownerName,
      itemsCount: Array.isArray(data.items) ? data.items.length : null,
      covers,
    };
  } catch {
    return null;
  }
}

/** Cache igual al del backend: si el dueño desactiva el link, deja de verse enseguida. */
export function setShareHeaders(res) {
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  res.setHeader('X-Robots-Tag', 'noindex');
}
