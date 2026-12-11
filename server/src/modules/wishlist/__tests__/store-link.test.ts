import { describe, expect, it } from 'vitest';
import {
  isBlockedAddress,
  parsePriceValue,
  parseProductMetadata,
  parseStoreUrl,
} from '../store-link.js';

describe('isBlockedAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.10',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::7f00:1',
    '2002:a00:1::1',
    '64:ff9b:1::a00:1',
    '2001:0:4136:e378::1',
  ])('bloquea %s', (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(['8.8.8.8', '151.101.1.69', '2606:4700:4700::1111'])('permite %s', (address) => {
    expect(isBlockedAddress(address)).toBe(false);
  });
});

describe('parseStoreUrl', () => {
  it('acepta links https de tiendas', () => {
    expect(parseStoreUrl(' https://www.tienda.com.ar/juego?id=1#foto ').toString()).toBe(
      'https://www.tienda.com.ar/juego?id=1',
    );
  });

  it.each([
    'javascript:alert(1)',
    'file:///etc/passwd',
    'ftp://tienda.com/juego',
    'http://localhost/admin',
    'http://127.0.0.1/',
    'http://[::1]/',
    'http://169.254.169.254/latest/meta-data',
    'https://tienda.com:8443/juego',
    'https://user:pass@tienda.com/juego',
    'http://intranet/',
    'http://servidor.internal/',
    'no es un link',
  ])('rechaza %s', (url) => {
    expect(() => parseStoreUrl(url)).toThrow();
  });
});

describe('parsePriceValue', () => {
  it.each([
    ['45999', 45999],
    ['45999.00', 45999],
    ['45.999', 45999],
    ['45.999,50', 45999.5],
    ['45,999.50', 45999.5],
    ['$ 1.234.567', 1234567],
    ['49,90', 49.9],
    ['49.90', 49.9],
    [52000, 52000],
  ])('%s → %s', (raw, expected) => {
    expect(parsePriceValue(raw)).toBe(expected);
  });

  it.each(['', 'consultar', '0', -5, null])('devuelve null para %s', (raw) => {
    expect(parsePriceValue(raw)).toBeNull();
  });
});

describe('parseProductMetadata', () => {
  const pageUrl = new URL('https://www.tiendajuegos.com.ar/productos/cascadia');

  it('lee Open Graph y metadatos de producto', () => {
    const html = `<!doctype html><html><head>
      <title>Cascadia | Tienda Juegos</title>
      <meta property="og:title" content="Cascadia &amp; Landmarks - Juego de mesa">
      <meta property="og:image" content="/img/cascadia.jpg">
      <meta property="og:site_name" content="Tienda Juegos">
      <meta property="product:price:amount" content="62.500,00">
      <meta property="product:price:currency" content="ars">
    </head><body></body></html>`;

    expect(parseProductMetadata(html, pageUrl)).toEqual({
      url: pageUrl.toString(),
      title: 'Cascadia & Landmarks - Juego de mesa',
      imageUrl: 'https://www.tiendajuegos.com.ar/img/cascadia.jpg',
      price: 62500,
      currency: 'ARS',
      storeName: 'Tienda Juegos',
    });
  });

  it('usa JSON-LD de schema.org cuando no hay precio en meta tags', () => {
    const html = `<html><head><title>Wingspan</title>
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[
        {"@type":"BreadcrumbList"},
        {"@type":"Product","name":"Wingspan (Español)","image":["https://cdn.tienda.com/w.jpg"],
         "offers":{"@type":"Offer","price":"89999.00","priceCurrency":"ARS"}}]}</script>
    </head></html>`;

    const preview = parseProductMetadata(html, new URL('https://tienda.com/wingspan'));
    expect(preview.title).toBe('Wingspan (Español)');
    expect(preview.imageUrl).toBe('https://cdn.tienda.com/w.jpg');
    expect(preview.price).toBe(89999);
    expect(preview.currency).toBe('ARS');
    expect(preview.storeName).toBe('tienda.com');
  });

  it('cae al <title> y descarta imágenes con esquemas peligrosos', () => {
    const html = `<html><head><title> Azul  -  Mi Tienda </title>
      <meta property="og:image" content="javascript:alert(1)"></head></html>`;
    const preview = parseProductMetadata(html, pageUrl);
    expect(preview.title).toBe('Azul - Mi Tienda');
    expect(preview.imageUrl).toBeNull();
    expect(preview.price).toBeNull();
    expect(preview.currency).toBeNull();
  });

  it('ignora JSON-LD inválido', () => {
    const html = `<html><head><script type="application/ld+json">{roto</script>
      <meta itemprop="price" content="15000"><meta itemprop="priceCurrency" content="USD">
      <meta name="twitter:title" content="Patchwork"></head></html>`;
    const preview = parseProductMetadata(html, pageUrl);
    expect(preview.title).toBe('Patchwork');
    expect(preview.price).toBe(15000);
    expect(preview.currency).toBe('USD');
  });
});
