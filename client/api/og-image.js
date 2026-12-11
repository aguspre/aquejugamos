// Miniatura dinámica (1200x630 JPEG) para los links públicos de wishlist y
// catálogo de venta: collage con hasta 6 portadas, el nombre del dueño y la
// cantidad de juegos. Si algo falla, redirige a la imagen genérica.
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

const WIDTH = 1200;
const HEIGHT = 630;
const PADDING = 56;
// Presupuesto total para bajar todas las portadas en paralelo.
const COVERS_TIMEOUT_MS = 4000;
const MAX_COVER_BYTES = 3 * 1024 * 1024;
const JPEG_QUALITY = 80;

const COLORS = {
  bg: '#1E4D3B',
  bgDeep: '#163A2C',
  cream: '#F6F1E7',
  muted: '#BFD3C6',
  accent: '#E9B949',
};

let fontsPromise;
function loadFonts() {
  fontsPromise ??= Promise.all([
    readFile(new URL('./_fonts/plus-jakarta-sans-latin-700-normal.woff', import.meta.url)),
    readFile(new URL('./_fonts/plus-jakarta-sans-latin-800-normal.woff', import.meta.url)),
  ]).then(([bold, extraBold]) => [
    { name: 'Jakarta', data: bold, weight: 700, style: 'normal' },
    { name: 'Jakarta', data: extraBold, weight: 800, style: 'normal' },
  ]);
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

function truncate(text, max) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function coverLayout(count) {
  // Una fila con tarjetas altas si hay pocas portadas; si no, grilla de 3x2.
  if (count <= 3) return { columns: count, tileWidth: 200, tileHeight: 300 };
  if (count === 4) return { columns: 2, tileWidth: 200, tileHeight: 240 };
  return { columns: 3, tileWidth: 200, tileHeight: 240 };
}

// Satori no reduce el texto solo: achicamos según el largo para que el nombre
// entre en la columna (y wordBreak corta nombres de una sola palabra).
export function nameFontSize(name) {
  if (name.length <= 12) return 60;
  if (name.length <= 20) return 48;
  return 40;
}

export function buildImageTree({ kind, ownerName, itemsCount, covers, layout }) {
  const isSale = kind === 'sale';
  const name = truncate(ownerName, 28);
  const heading = isSale ? 'Juegos en venta de' : 'Los juegos que quiere';
  const count = typeof itemsCount === 'number' ? itemsCount : covers.length;
  const countLabel = isSale
    ? `${count} ${count === 1 ? 'juego' : 'juegos'} en venta`
    : `${count} ${count === 1 ? 'juego' : 'juegos'} en su wishlist`;
  const hidden = Math.max(0, count - covers.length);

  const tiles = covers.map((src, index) => {
    const isLast = index === covers.length - 1;
    const image = {
      type: 'img',
      props: {
        src,
        width: layout.tileWidth,
        height: layout.tileHeight,
        style: { width: layout.tileWidth, height: layout.tileHeight, objectFit: 'cover' },
      },
    };
    const overlay =
      isLast && hidden > 0
        ? el(
            {
              position: 'absolute',
              top: 0,
              left: 0,
              width: layout.tileWidth,
              height: layout.tileHeight,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(22, 58, 44, 0.72)',
              color: COLORS.cream,
              fontSize: 56,
              fontWeight: 800,
            },
            `+${hidden}`,
          )
        : null;
    return el(
      {
        position: 'relative',
        width: layout.tileWidth,
        height: layout.tileHeight,
        borderRadius: 18,
        overflow: 'hidden',
        backgroundColor: COLORS.bgDeep,
        boxShadow: '0 10px 24px rgba(0,0,0,0.35)',
      },
      overlay ? [image, overlay] : [image],
    );
  });

  const gridWidth = layout.columns * layout.tileWidth + (layout.columns - 1) * 18;

  return el(
    {
      width: WIDTH,
      height: HEIGHT,
      backgroundColor: COLORS.bg,
      backgroundImage: `linear-gradient(135deg, ${COLORS.bg} 0%, ${COLORS.bgDeep} 100%)`,
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: 'Jakarta',
      color: COLORS.cream,
    },
    el({ width: WIDTH - 2 * PADDING, height: HEIGHT - 2 * PADDING, alignItems: 'center' }, [
      el({ flexDirection: 'column', flexGrow: 1, flexShrink: 1, minWidth: 0, paddingRight: 40 }, [
        el({ fontSize: 26, fontWeight: 700, color: COLORS.accent, marginBottom: 28 }, '¿A qué jugamos?'),
        el({ fontSize: 36, fontWeight: 700, color: COLORS.muted, lineHeight: 1.15 }, heading),
        el(
          {
            fontSize: nameFontSize(name),
            fontWeight: 800,
            lineHeight: 1.1,
            marginTop: 6,
            wordBreak: 'break-all',
            overflow: 'hidden',
            maxHeight: nameFontSize(name) * 1.1 * 3,
          },
          name,
        ),
        el(
          {
            marginTop: 36,
            alignSelf: 'flex-start',
            padding: '10px 22px',
            borderRadius: 999,
            backgroundColor: 'rgba(246, 241, 231, 0.12)',
            fontSize: 28,
            fontWeight: 700,
          },
          countLabel,
        ),
      ]),
      el(
        { flexWrap: 'wrap', width: gridWidth, flexShrink: 0, gap: 18, justifyContent: 'center' },
        tiles,
      ),
    ]),
  );
}

function redirectToFallback(res) {
  res.statusCode = 302;
  res.setHeader('Location', '/og-image.jpg');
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
      share.covers.slice(0, MAX_COVERS).map((url) => loadCover(url, 200, 300, signal)),
    );
    const covers = loaded.filter(Boolean);
    if (covers.length === 0) return redirectToFallback(res);
    const layout = coverLayout(covers.length);

    const svg = await satori(
      buildImageTree({ ...share, covers, layout }),
      { width: WIDTH, height: HEIGHT, fonts: await loadFonts() },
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
