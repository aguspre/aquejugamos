// Miniatura dinámica para los links públicos de wishlist y catálogo de venta:
// collage de portadas sin texto (el nombre y la cantidad ya van en el título y
// la bajada). Hay dos formatos, según el link que se comparta:
//  - compacto (default): cuadrado 800x800 con grilla 2x2. Para WhatsApp,
//    comentarios de Facebook y cualquier preview que recorte un cuadrado.
//  - completo (format=full): 1200x630 con hasta 8 portadas. Para publicaciones
//    de Facebook y redes que muestran el preview grande. Las 4 del centro
//    igual forman un cuadrado, por si alguna app lo recorta.
// Si algo falla, redirige a la imagen genérica del mismo formato.
import { readFile } from 'node:fs/promises';
import satori from 'satori';
import sharp from 'sharp';
import {
  fetchShareData,
  isAllowedCoverUrl,
  isShareKind,
  resolveApiBase,
} from './_share.js';

// Deben coincidir con las medidas que declara og-preview.js.
export const FORMATS = {
  compact: { width: 800, height: 800, maxCovers: 4, fallback: '/og-image-square.jpg' },
  full: { width: 1200, height: 630, maxCovers: 8, fallback: '/og-image.jpg' },
};
// Presupuesto total para bajar todas las portadas en paralelo.
const COVERS_TIMEOUT_MS = 4000;
const MAX_COVER_BYTES = 3 * 1024 * 1024;
const JPEG_QUALITY = 80;

const COLORS = {
  bg: '#1E4D3B',
  bgDeep: '#163A2C',
  cream: '#F6F1E7',
  accent: '#E9B949',
};

let fontsPromise;
function loadFonts() {
  fontsPromise ??= readFile(
    new URL('./_fonts/plus-jakarta-sans-latin-800-normal.woff', import.meta.url),
  ).then((data) => [{ name: 'Jakarta', data, weight: 800, style: 'normal' }]);
  return fontsPromise;
}

function firstValue(value) {
  if (Array.isArray(value)) return value[0];
  return typeof value === 'string' ? value : undefined;
}

function getParams(req) {
  if (req.query && Object.keys(req.query).length > 0) {
    return {
      kind: firstValue(req.query.kind)?.trim() || '',
      shareToken: firstValue(req.query.shareToken)?.trim() || '',
      format: firstValue(req.query.format) === 'full' ? 'full' : 'compact',
    };
  }
  const parsed = new URL(req.url || '/', 'http://localhost');
  return {
    kind: parsed.searchParams.get('kind')?.trim() || '',
    shareToken: parsed.searchParams.get('shareToken')?.trim() || '',
    format: parsed.searchParams.get('format') === 'full' ? 'full' : 'compact',
  };
}

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif']);

/** Lee el cuerpo cortando apenas supera el máximo, sin bajarlo entero. */
async function readLimited(response, maxBytes) {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Baja una portada de BGG y la recorta al tamaño de la tarjeta. null si falla. */
async function loadCover(url, width, height, signal) {
  if (!isAllowedCoverUrl(url)) return null;
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'AQueJugamos-OGImage/1.0', Accept: 'image/*' },
      // Sin redirects: un 3xx podría llevar fuera de los hosts permitidos.
      redirect: 'manual',
      signal,
    });
    if (response.status !== 200) return null;
    const declared = Number(response.headers.get('content-length'));
    if (declared > MAX_COVER_BYTES) return null;
    const buffer = await readLimited(response, MAX_COVER_BYTES);
    if (!buffer) return null;

    const options = { limitInputPixels: 25_000_000, failOn: 'error', animated: false };
    const { format } = await sharp(buffer, options).metadata();
    if (!ALLOWED_FORMATS.has(format)) return null;

    const jpeg = await sharp(buffer, options)
      .resize(width, height, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: 85 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  } catch (error) {
    console.warn('[og-image] portada descartada', new URL(url).host, error?.message);
    return null;
  }
}

function el(style, children) {
  return { type: 'div', props: { style: { display: 'flex', ...style }, children } };
}

const MARGIN = 24;
const GAP = 14;
const TILE_HEIGHT = (630 - 2 * MARGIN - GAP) / 2; // 284
const CENTER_TILE = 290;
// Separación mayor entre costados y centro para que los costados terminen
// justo donde empieza el recorte cuadrado (x = 285 y x = 915).
const SIDE_GAP = 18;
const SIDE_TILE = (1200 - 2 * MARGIN - 2 * CENTER_TILE - GAP - 2 * SIDE_GAP) / 2; // 261

/**
 * Grilla de 4 columnas x 2 filas. Las dos columnas del centro forman un
 * cuadrado de ~630px: es lo que queda visible cuando WhatsApp o Facebook
 * muestran el preview compacto. Las de los costados solo se ven en el
 * preview grande (publicaciones de Facebook, Telegram, Discord, etc.).
 * Las celdas del centro se llenan primero.
 */
export function wideCells() {
  const x = [
    MARGIN,
    MARGIN + SIDE_TILE + SIDE_GAP,
    MARGIN + SIDE_TILE + SIDE_GAP + CENTER_TILE + GAP,
    MARGIN + SIDE_TILE + 2 * SIDE_GAP + 2 * CENTER_TILE + GAP,
  ];
  const y = [MARGIN, MARGIN + TILE_HEIGHT + GAP];
  const cell = (col, row) => ({
    left: x[col],
    top: y[row],
    width: col === 0 || col === 3 ? SIDE_TILE : CENTER_TILE,
    height: TILE_HEIGHT,
  });
  return [
    cell(1, 0), cell(2, 0), cell(1, 1), cell(2, 1), // centro
    cell(0, 0), cell(3, 0), cell(0, 1), cell(3, 1), // costados
  ];
}

const SQUARE_MARGIN = 28;
const SQUARE_TILE = (800 - 2 * SQUARE_MARGIN - GAP) / 2; // 365

/** Grilla 2x2 que llena el cuadrado del formato compacto. */
export function squareCells() {
  const at = [SQUARE_MARGIN, SQUARE_MARGIN + SQUARE_TILE + GAP];
  return [
    [0, 0], [1, 0], [0, 1], [1, 1],
  ].map(([col, row]) => ({
    left: at[col],
    top: at[row],
    width: SQUARE_TILE,
    height: SQUARE_TILE,
  }));
}

function tile(cell, children, style = {}) {
  return el(
    {
      position: 'absolute',
      left: cell.left,
      top: cell.top,
      width: cell.width,
      height: cell.height,
      borderRadius: 20,
      overflow: 'hidden',
      backgroundColor: COLORS.bgDeep,
      alignItems: 'center',
      justifyContent: 'center',
      ...style,
    },
    children,
  );
}

function brandTile(cell) {
  return tile(
    cell,
    el(
      {
        flexDirection: 'column',
        alignItems: 'center',
        color: COLORS.accent,
        fontSize: 40,
        fontWeight: 800,
        lineHeight: 1.1,
      },
      [el({}, '¿A qué'), el({}, 'jugamos?')],
    ),
  );
}

export function buildImageTree({ itemsCount, covers, format = 'compact' }) {
  const { width, height } = FORMATS[format];
  const cells = format === 'full' ? wideCells() : squareCells();
  const count = typeof itemsCount === 'number' ? itemsCount : covers.length;
  // El "+N" tapa la última portada. N cuenta todo lo que no se ve (incluida
  // la portada tapada), así "portadas visibles + N" siempre suma el total.
  const moreIndex = covers.length - 1;
  const hidden = count > covers.length ? count - moreIndex : 0;

  const children = covers.map((src, index) => {
    const cell = cells[index];
    const image = {
      type: 'img',
      props: {
        src,
        width: cell.width,
        height: cell.height,
        style: { width: cell.width, height: cell.height, objectFit: 'cover' },
      },
    };
    const overlay =
      index === moreIndex && hidden > 0
        ? el(
            {
              position: 'absolute',
              top: 0,
              left: 0,
              width: cell.width,
              height: cell.height,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(22, 58, 44, 0.75)',
              color: COLORS.cream,
              fontSize: 80,
              fontWeight: 800,
            },
            `+${hidden}`,
          )
        : null;
    return tile(cell, overlay ? [image, overlay] : [image]);
  });

  // Celdas vacías: la primera lleva la marca, el resto queda liso.
  for (let i = covers.length; i < cells.length; i += 1) {
    children.push(
      i === covers.length
        ? brandTile(cells[i])
        : tile(cells[i], [], { backgroundColor: 'rgba(22, 58, 44, 0.6)' }),
    );
  }

  return el(
    {
      position: 'relative',
      width,
      height,
      backgroundColor: COLORS.bg,
      fontFamily: 'Jakarta',
    },
    children,
  );
}

function redirectToFallback(res, format) {
  res.statusCode = 302;
  // Genérica con las mismas medidas que declara og-preview para ese formato.
  res.setHeader('Location', FORMATS[format].fallback);
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.end();
}

export default async function handler(req, res) {
  const { kind, shareToken, format } = getParams(req);
  const { width, height, maxCovers } = FORMATS[format];
  if (!isShareKind(kind)) return redirectToFallback(res, format);

  try {
    const share = await fetchShareData(resolveApiBase(), kind, shareToken);
    if (!share || share.covers.length === 0) return redirectToFallback(res, format);

    // Bajamos todas al tamaño más alto y elegimos la grilla con las que
    // cargaron de verdad; satori recorta con objectFit: 'cover'.
    const signal = AbortSignal.timeout(COVERS_TIMEOUT_MS);
    const loaded = await Promise.all(
      share.covers.slice(0, maxCovers).map((url) => loadCover(url, 480, 480, signal)),
    );
    const covers = loaded.filter(Boolean);
    if (covers.length === 0) return redirectToFallback(res, format);

    const svg = await satori(
      buildImageTree({ ...share, covers, format }),
      { width, height, fonts: await loadFonts() },
    );
    const jpeg = await sharp(Buffer.from(svg)).jpeg({ quality: JPEG_QUALITY, mozjpeg: true }).toBuffer();

    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Content-Length', String(jpeg.length));
    // Cache en el CDN: evita regenerar (y volver a bajar portadas) en cada
    // request. Si el link se desactiva, a los pocos minutos vuelve la genérica.
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600');
    res.setHeader('X-Robots-Tag', 'noindex');
    if (req.method === 'HEAD') return res.end();
    res.end(jpeg);
  } catch (error) {
    console.error('[og-image] no se pudo generar la miniatura', error);
    redirectToFallback(res, format);
  }
}
