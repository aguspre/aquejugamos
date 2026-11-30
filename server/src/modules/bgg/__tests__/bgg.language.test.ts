import { describe, expect, it } from 'vitest';
import { inferLanguageFromVersionText, parseBggCollectionXml } from '../bgg.parser.js';

const versionXml = (versionName: string | null, objectId = '1') => `<?xml version="1.0" encoding="utf-8"?>
<items totalitems="1">
  <item objecttype="thing" objectid="${objectId}" subtype="boardgame" collid="9">
    <name sortindex="1">Juego ${objectId}</name>
    <yearpublished>2020</yearpublished>
    <stats><rating value="N/A" /></stats>
    ${
      versionName
        ? `<version><item type="boardgameversion" id="55">
      <link type="boardgameversion" id="55" value="${versionName}" inbound="true" />
      <name type="primary" sortindex="1" value="${versionName}" />
    </item></version>`
        : ''
    }
  </item>
</items>`;

describe('inferLanguageFromVersionText', () => {
  it('detecta un único idioma claro', () => {
    expect(inferLanguageFromVersionText('Spanish edition')).toBe('es');
    expect(inferLanguageFromVersionText('Edición en español')).toBe('es');
    expect(inferLanguageFromVersionText('German edition')).toBe('de');
    expect(inferLanguageFromVersionText('Edição em Português')).toBe('pt');
  });

  it('devuelve null si no hay idioma o es ambiguo', () => {
    expect(inferLanguageFromVersionText('Second Printing')).toBeNull();
    expect(inferLanguageFromVersionText('English / Spanish multilingual')).toBeNull();
    expect(inferLanguageFromVersionText('')).toBeNull();
  });
});

describe('parseBggCollectionXml language', () => {
  it('toma el idioma de la versión de la copia', () => {
    const [item] = parseBggCollectionXml(versionXml('Spanish edition'));
    expect(item?.language).toBe('es');
  });

  it('queda en null sin versión o con versión sin idioma', () => {
    expect(parseBggCollectionXml(versionXml(null))[0]?.language).toBeNull();
    expect(parseBggCollectionXml(versionXml('Kickstarter edition'))[0]?.language).toBeNull();
  });

  it('ignora links de editorial/artista y tolera versiones vacías o en array', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<items totalitems="2">
  <item objecttype="thing" objectid="1" subtype="boardgame" collid="1">
    <name sortindex="1">Uno</name>
    <version>
      <item type="boardgameversion" id="1">
        <link type="boardgamepublisher" id="9" value="Deutsch Verlag" />
        <name type="primary" sortindex="1" value="Spanish edition" />
      </item>
      <item type="boardgameversion" id="2"></item>
    </version>
  </item>
  <item objecttype="thing" objectid="2" subtype="boardgame" collid="2">
    <name sortindex="1">Dos</name>
    <version></version>
  </item>
</items>`;
    const items = parseBggCollectionXml(xml);
    expect(items.find((i) => i.bggId === 1)?.language).toBe('es');
    expect(items.find((i) => i.bggId === 2)?.language).toBeNull();
  });
});
