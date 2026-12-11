// Miniatura dinámica (JPEG cuadrado de 800x800) para los links públicos de
// wishlist y catálogo de venta: collage con hasta 4 portadas. Es cuadrada y sin
// texto porque WhatsApp y Facebook suelen mostrar el preview compacto, que
// recorta un cuadrado; el nombre y la cantidad ya van en el título y la bajada.
// Si algo falla, redirige a la imagen genérica.
import { readFile } from 'node:fs/promises';
import satori from 'satori';
import sharp from 'sharp';
import {
  MAX_COVERS,
  fetchShareData,
  isAllowedCoverUrl,
  isShareKind,
  resolveApiBase,
} from './_share.js';

// Debe coincidir con OG_IMAGE_SIZE de og-preview.js (los meta tags declaran 800x800).
const SIZE = 800;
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
    };
  }
  const parsed = new URL(req.url || '/', 'http://localhost');
  return {
    kind: parsed.searchParams.get('kind')?.trim() || '',
    shareToken: parsed.searchParams.get('shareToken')?.trim() || '',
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

const GRID_PADDING = 28;
const GRID_GAP = 14;

/**
 * Grilla que llena el cuadrado según cuántas portadas cargaron.
 * Las celdas que sobran se completan con la marca de la app.
 */
export function coverLayout(count) {
  // Celdas cuadradas: las cajas de BGG suelen ser cuadradas y así no se recortan.
  const [columns, rows] = count <= 1 ? [1, 1] : [2, 2];
  const inner = SIZE - 2 * GRID_PADDING;
  return {
    columns,
    rows,
    tileWidth: Math.floor((inner - (columns - 1) * GRID_GAP) / columns),
    tileHeight: Math.floor((inner - (rows - 1) * GRID_GAP) / rows),
  };
}

function tile(layout, children, style = {}) {
  return el(
    {
      position: 'relative',
      width: layout.tileWidth,
      height: layout.tileHeight,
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

export function buildImageTree({ itemsCount, covers, layout }) {
  const count = typeof itemsCount === 'number' ? itemsCount : covers.length;
  const hidden = Math.max(0, count - covers.length);

  const cells = covers.map((src, index) => {
    const image = {
      type: 'img',
      props: {
        src,
        width: layout.tileWidth,
        height: layout.tileHeight,
        style: { width: layout.tileWidth, height: layout.tileHeight, objectFit: 'cover' },
      },
    };
    const showMore = index === covers.length - 1 && hidden > 0;
    const overlay = showMore
      ? el(
          {
            position: 'absolute',
            top: 0,
            left: 0,
            width: layout.tileWidth,
            height: layout.tileHeight,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(22, 58, 44, 0.75)',
            color: COLORS.cream,
            fontSize: 88,
            fontWeight: 800,
          },
          `+${hidden}`,
        )
      : null;
    return tile(layout, overlay ? [image, overlay] : [image]);
  });

  // Celdas vacías: la primera lleva la marca, el resto queda liso.
  const empty = layout.columns * layout.rows - cells.length;
  for (let i = 0; i < empty; i += 1) {
    cells.push(
      i === 0
        ? tile(
            layout,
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
          )
        : tile(layout, [], { backgroundColor: 'rgba(22, 58, 44, 0.6)' }),
    );
  }

  return el(
    {
      width: SIZE,
      height: SIZE,
      padding: GRID_PADDING,
      backgroundColor: COLORS.bg,
      flexWrap: 'wrap',
      gap: GRID_GAP,
      alignContent: 'flex-start',
      fontFamily: 'Jakarta',
    },
    cells,
  );
}

function redirectToFallback(res) {
  res.statusCode = 302;
  // Cuadrada, para que coincida con las medidas que declara og-preview.
  res.setHeader('Location', '/og-image-square.jpg');
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.end();
}

export default async function handler(req, res) {
  const { kind, shareToken } = getParams(req);
  if (!isShareKind(kind)) return redirectToFallback(res);

  try {
    const share = await fetchShareData(resolveApiBase(), kind, shareToken);
    if (!share || share.covers.length === 0) return redirectToFallback(res);

    // Bajamos todas al tamaño más alto y elegimos la grilla con las que
    // cargaron de verdad; satori recorta con objectFit: 'cover'.
    const signal = AbortSignal.timeout(COVERS_TIMEOUT_MS);
    const loaded = await Promise.all(
      share.covers.slice(0, MAX_COVERS).map((url) => loadCover(url, 480, 480, signal)),
    );
    const covers = loaded.filter(Boolean);
    if (covers.length === 0) return redirectToFallback(res);
    const layout = coverLayout(covers.length);

    const svg = await satori(
      buildImageTree({ ...share, covers, layout }),
      { width: SIZE, height: SIZE, fonts: await loadFonts() },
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
    redirectToFallback(res);
  }
}
