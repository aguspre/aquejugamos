import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { badGateway, badRequest, serviceUnavailable } from '../../utils/errors.js';

/**
 * Lectura de links de tiendas para la wishlist.
 *
 * Se descarga la página del producto y se extraen los metadatos públicos
 * (Open Graph, JSON-LD de schema.org y microdatos) para prellenar el ítem:
 * título, imagen, precio, moneda y nombre de la tienda.
 *
 * Como el servidor hace un request a una URL que elige el usuario, se aplican
 * defensas contra SSRF: solo http/https en puertos estándar, se bloquean IPs
 * privadas/reservadas validando la dirección real de conexión (lookup propio,
 * así un DNS rebinding no esquiva el chequeo), redirects limitados y
 * revalidados, timeout y tamaño máximo de respuesta.
 */

export interface StoreLinkPreview {
  url: string;
  title: string | null;
  imageUrl: string | null;
  price: number | null;
  currency: string | null;
  storeName: string | null;
}

const MAX_REDIRECTS = 4;
const REQUEST_TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 1_500_000;
const USER_AGENT =
  'Mozilla/5.0 (compatible; AQueJugamosBot/1.0; +https://aquejugamos.net.ar)';

const blockedAddresses = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blockedAddresses.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 96], // incluye ::, ::1 e IPv4-compatible (::7f00:1)
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['2001::', 32], // Teredo
  ['2002::', 16], // 6to4 (puede embeber IPv4 privadas)
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blockedAddresses.addSubnet(network, prefix, 'ipv6');
}

/** true si la IP es privada, loopback, link-local, reservada o multicast. */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return blockedAddresses.check(address, 'ipv4');
  if (family === 6) {
    const lower = address.toLowerCase();
    // IPv4 mapeada en IPv6 (::ffff:10.0.0.1) → validar la IPv4 embebida.
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return blockedAddresses.check(mapped[1]!, 'ipv4');
    if (lower.startsWith('::ffff:')) return true;
    return blockedAddresses.check(lower, 'ipv6');
  }
  return true;
}

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

function blockedLookupError(hostname: string): NodeJS.ErrnoException {
  const error = new Error(`Dirección no permitida para ${hostname}`) as NodeJS.ErrnoException;
  error.code = 'EBLOCKEDADDRESS';
  return error;
}

/** lookup de DNS que rechaza cualquier resolución hacia una red interna. */
export function safeLookup(
  hostname: string,
  options: { all?: boolean; family?: number | string } | number | undefined,
  callback: LookupCallback,
): void {
  const opts = typeof options === 'object' && options !== null ? options : {};
  dnsLookup(hostname, { all: true, family: 0 }, (err, addresses) => {
    if (err) {
      callback(err, '');
      return;
    }
    const list = addresses as LookupAddress[];
    if (list.length === 0 || list.some((entry) => isBlockedAddress(entry.address))) {
      callback(blockedLookupError(hostname), '');
      return;
    }
    if (opts.all) {
      callback(null, list);
      return;
    }
    callback(null, list[0]!.address, list[0]!.family);
  });
}

/** Normaliza y valida la URL ingresada por el usuario. */
export function parseStoreUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw badRequest('El link no es una URL válida', undefined, 'INVALID_STORE_URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw badRequest('Solo se admiten links http o https', undefined, 'INVALID_STORE_URL');
  }
  if (url.username || url.password) {
    throw badRequest('El link no puede incluir credenciales', undefined, 'INVALID_STORE_URL');
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw badRequest('El link usa un puerto no permitido', undefined, 'INVALID_STORE_URL');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(hostname) && isBlockedAddress(hostname)) {
    throw badRequest('El link apunta a una dirección no permitida', undefined, 'INVALID_STORE_URL');
  }
  if (!hostname.includes('.') || /\.(local|internal|localhost)$/i.test(hostname)) {
    throw badRequest('El link apunta a una dirección no permitida', undefined, 'INVALID_STORE_URL');
  }
  url.hash = '';
  return url;
}

interface FetchedPage {
  finalUrl: URL;
  html: string;
}

// Agentes propios: el lookup seguro se aplica siempre a la conexión real y no
// se hereda un agente/proxy global (NODE_USE_ENV_PROXY, etc.).
const httpAgent = new http.Agent({ keepAlive: false, lookup: safeLookup as unknown as typeof dnsLookup });
const httpsAgent = new https.Agent({ keepAlive: false, lookup: safeLookup as unknown as typeof dnsLookup });

function requestOnce(url: URL): Promise<{ status: number; location?: string; contentType: string; body: string }> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === 'https:';
    const client = isHttps ? https : http;
    const req = client.request(
      url,
      {
        method: 'GET',
        agent: isHttps ? httpsAgent : httpAgent,
        lookup: safeLookup as unknown as typeof dnsLookup,
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'Accept-Language': 'es-AR,es;q=0.9,en;q=0.6',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers['content-type'] ?? '');
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          resolve({ status, location: res.headers.location, contentType, body: '' });
          return;
        }
        if (status < 200 || status >= 300 || (contentType && !/html/i.test(contentType))) {
          // No hace falta descargar el cuerpo de errores o de archivos que no son HTML.
          res.destroy();
          resolve({ status, contentType, body: '' });
          return;
        }
        const chunks: Buffer[] = [];
        let received = 0;
        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (received > MAX_BODY_BYTES) {
            // Los metadatos están en el <head>: alcanza con lo ya descargado.
            chunks.push(chunk.subarray(0, Math.max(0, chunk.length - (received - MAX_BODY_BYTES))));
            res.destroy();
            resolve({ status, contentType, body: Buffer.concat(chunks).toString('utf8') });
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () =>
          resolve({ status, contentType, body: Buffer.concat(chunks).toString('utf8') }),
        );
        res.on('error', reject);
      },
    );
    // Deadline total (el timeout del socket solo mide inactividad).
    const deadline = setTimeout(() => req.destroy(new Error('timeout')), REQUEST_TIMEOUT_MS);
    req.on('close', () => clearTimeout(deadline));
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

async function fetchStorePage(initialUrl: URL): Promise<FetchedPage> {
  let current = initialUrl;
  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt += 1) {
    let response: Awaited<ReturnType<typeof requestOnce>>;
    try {
      response = await requestOnce(current);
    } catch {
      // Mismo mensaje para cualquier fallo (incluida una IP interna): no revelar
      // qué hosts resuelven a direcciones privadas.
      throw badGateway('No pudimos abrir el link de la tienda. Probá de nuevo o cargalo a mano.', 'STORE_FETCH_FAILED');
    }

    if (response.location) {
      current = parseStoreUrl(new URL(response.location, current).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw badGateway(
        `La tienda respondió con un error (${response.status}). Podés cargar los datos a mano.`,
        'STORE_FETCH_FAILED',
      );
    }
    if (response.contentType && !/html/i.test(response.contentType)) {
      throw badRequest('El link no parece ser la página de un producto', undefined, 'STORE_NOT_HTML');
    }
    return { finalUrl: current, html: response.body };
  }
  throw badGateway('El link redirige demasiadas veces', 'STORE_FETCH_FAILED');
}

// ---------------------------------------------------------------------------
// Parsing de metadatos
// ---------------------------------------------------------------------------

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeFromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => safeFromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function safeFromCodePoint(code: number): string {
  try {
    return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
  } catch {
    return '';
  }
}

function cleanText(value: string | null | undefined, maxLength: number): string | null {
  if (!value) return null;
  const cleaned = decodeEntities(value).replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1).trimEnd()}…` : cleaned;
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tag)) !== null) {
    attrs[match[1]!.toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

/**
 * Convierte precios en formato local o internacional a número:
 * "45999", "45.999", "45.999,50", "45,999.50", "$ 45.999" → 45999 / 45999.5
 */
export function parsePriceValue(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
  if (typeof raw !== 'string') return null;
  let value = raw.replace(/[^\d.,]/g, '');
  if (!value) return null;

  const lastDot = value.lastIndexOf('.');
  const lastComma = value.lastIndexOf(',');
  if (lastDot !== -1 && lastComma !== -1) {
    // El último separador es el decimal.
    if (lastComma > lastDot) value = value.replace(/\./g, '').replace(',', '.');
    else value = value.replace(/,/g, '');
  } else if (lastComma !== -1) {
    const decimals = value.length - lastComma - 1;
    value = decimals === 3 && value.split(',').length >= 2 ? value.replace(/,/g, '') : value.replace(/,/g, '.');
  } else if (lastDot !== -1) {
    const parts = value.split('.');
    const decimals = value.length - lastDot - 1;
    // "45.999" o "1.234.567" → separador de miles (formato es-AR)
    if (decimals === 3 || parts.length > 2) value = value.replace(/\./g, '');
  }

  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1_000_000_000) return null;
  return Math.round(parsed * 100) / 100;
}

function normalizeCurrency(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(upper) ? upper : null;
}

interface JsonLdOffer {
  price: number | null;
  currency: string | null;
  name: string | null;
  image: string | null;
}

function pickImage(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return pickImage(value[0]);
  if (value && typeof value === 'object') {
    const url = (value as Record<string, unknown>).url ?? (value as Record<string, unknown>).contentUrl;
    return typeof url === 'string' ? url : null;
  }
  return null;
}

function findJsonLdProduct(node: unknown, depth = 0): JsonLdOffer | null {
  if (!node || typeof node !== 'object' || depth > 6) return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findJsonLdProduct(child, depth + 1);
      if (found) return found;
    }
    return null;
  }

  const record = node as Record<string, unknown>;
  const type = record['@type'];
  const types = Array.isArray(type) ? type : [type];
  if (types.some((t) => typeof t === 'string' && /product/i.test(t))) {
    const offersRaw = record.offers;
    const offers = Array.isArray(offersRaw) ? offersRaw[0] : offersRaw;
    let price: number | null = null;
    let currency: string | null = null;
    if (offers && typeof offers === 'object') {
      const offer = offers as Record<string, unknown>;
      price = parsePriceValue(offer.price ?? offer.lowPrice);
      currency = normalizeCurrency(offer.priceCurrency);
      if (price === null && offer.priceSpecification && typeof offer.priceSpecification === 'object') {
        const spec = offer.priceSpecification as Record<string, unknown>;
        price = parsePriceValue(spec.price);
        currency = currency ?? normalizeCurrency(spec.priceCurrency);
      }
    }
    return {
      price,
      currency,
      name: typeof record.name === 'string' ? record.name : null,
      image: pickImage(record.image),
    };
  }

  if (record['@graph']) return findJsonLdProduct(record['@graph'], depth + 1);
  return null;
}

function toAbsoluteHttpUrl(value: string | null, base: URL): string | null {
  if (!value) return null;
  try {
    const url = new URL(decodeEntities(value.trim()), base);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

function storeNameFromHost(url: URL): string {
  const host = url.hostname.replace(/^www\./i, '');
  const known: Record<string, string> = {
    'mercadolibre.com.ar': 'Mercado Libre',
    'articulo.mercadolibre.com.ar': 'Mercado Libre',
    'amazon.com': 'Amazon',
    'cazagangas.com.ar': 'Cazagangas',
  };
  return known[host] ?? host;
}

/** Extrae título, imagen, precio y tienda del HTML de una página de producto. */
export function parseProductMetadata(html: string, pageUrl: URL): StoreLinkPreview {
  const head = html.slice(0, MAX_BODY_BYTES);
  const meta = new Map<string, string>();
  const itemprops = new Map<string, string>();

  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = parseAttributes(tag);
    const key = (attrs.property ?? attrs.name ?? '').toLowerCase();
    const content = attrs.content;
    if (key && content !== undefined && !meta.has(key)) meta.set(key, content);
    if (attrs.itemprop && content !== undefined && !itemprops.has(attrs.itemprop.toLowerCase())) {
      itemprops.set(attrs.itemprop.toLowerCase(), content);
    }
  }

  let jsonLd: JsonLdOffer | null = null;
  const scriptRegex = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let scriptMatch: RegExpExecArray | null;
  while (!jsonLd && (scriptMatch = scriptRegex.exec(head)) !== null) {
    try {
      jsonLd = findJsonLdProduct(JSON.parse(scriptMatch[1]!.trim()));
    } catch {
      // JSON-LD inválido: se ignora
    }
  }

  const titleTag = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? null;
  const title = cleanText(
    meta.get('og:title') ?? jsonLd?.name ?? meta.get('twitter:title') ?? itemprops.get('name') ?? titleTag,
    200,
  );

  const imageUrl = toAbsoluteHttpUrl(
    meta.get('og:image:secure_url') ??
      meta.get('og:image') ??
      jsonLd?.image ??
      meta.get('twitter:image') ??
      itemprops.get('image') ??
      null,
    pageUrl,
  );

  const price =
    parsePriceValue(meta.get('product:price:amount')) ??
    parsePriceValue(meta.get('og:price:amount')) ??
    jsonLd?.price ??
    parsePriceValue(itemprops.get('price')) ??
    null;

  const currency =
    normalizeCurrency(meta.get('product:price:currency')) ??
    normalizeCurrency(meta.get('og:price:currency')) ??
    jsonLd?.currency ??
    normalizeCurrency(itemprops.get('pricecurrency')) ??
    null;

  const storeName = cleanText(meta.get('og:site_name'), 120) ?? storeNameFromHost(pageUrl);

  return {
    url: pageUrl.toString(),
    title,
    imageUrl,
    price,
    currency: price !== null ? currency : null,
    storeName,
  };
}

const MAX_CONCURRENT_FETCHES = 10;
let activeFetches = 0;

export async function fetchStoreLinkPreview(rawUrl: string): Promise<StoreLinkPreview> {
  const url = parseStoreUrl(rawUrl);
  if (activeFetches >= MAX_CONCURRENT_FETCHES) {
    throw serviceUnavailable('Estamos leyendo muchos links a la vez. Probá de nuevo en unos segundos.');
  }
  activeFetches += 1;
  try {
    return await fetchAndParse(url);
  } finally {
    activeFetches -= 1;
  }
}

async function fetchAndParse(url: URL): Promise<StoreLinkPreview> {
  const { finalUrl, html } = await fetchStorePage(url);
  const preview = parseProductMetadata(html, finalUrl);
  // Se conserva el link que pegó el usuario (suele ser más limpio que el final).
  return { ...preview, url: url.toString(), storeName: preview.storeName ?? storeNameFromHost(finalUrl) };
}
