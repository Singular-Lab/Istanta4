import { leggiDisegni } from './disegni';
import { PaginaNonLeggibile } from './svg';

/** La stessa pagina come la scrivono cairo 1.16 (l'immagine Docker di Olimpo) e cairo 1.18. */
const STELLA = `M 0 0 ${Array.from({ length: 40 }, (_, i) => `L ${i * 2} ${i % 2 ? 10 : 30} `).join('')}Z M 0 0 `;
const IMMAGINE = 'data:image/png;base64,iVBORw0KGgo=';

const CAIRO_1_16 = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200pt" height="100pt" viewBox="0 0 200 100" version="1.2">
<defs>
<g>
<symbol overflow="visible" id="glyph0-0"><path style="stroke:none;" d=""/></symbol>
<symbol overflow="visible" id="glyph0-1"><path style="stroke:none;" d="M 0 0 L 5 0 L 5 -10 Z M 0 0 "/></symbol>
</g>
<clipPath id="clip1"><path d="M 0 0 L 20 0 L 20 50 L 0 50 Z M 0 0 "/></clipPath>
<clipPath id="clip2"><path d="${STELLA}"/></clipPath>
<image id="image5" width="100" height="50" xlink:href="${IMMAGINE}"/>
<linearGradient id="linear0" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1" y2="0" gradientTransform="matrix(0,100,100,0,0,0)">
<stop offset="0" style="stop-color:rgb(100%,100%,100%);stop-opacity:1;"/>
<stop offset="1" style="stop-color:rgb(0%,0%,100%);stop-opacity:1;"/>
</linearGradient>
</defs>
<g id="surface1">
<path style=" stroke:none;fill-rule:nonzero;fill:rgb(100%,0%,0%);fill-opacity:0.5;" d="M 10 10 L 60 10 L 60 30 L 10 30 Z M 10 10 "/>
<g style="fill:rgb(0%,0%,100%);fill-opacity:1;">
  <use xlink:href="#glyph0-1" x="100" y="50"/>
  <use xlink:href="#glyph0-0" x="105" y="50"/>
  <use xlink:href="#glyph0-1" x="110" y="50"/>
</g>
<g clip-path="url(#clip1)" clip-rule="nonzero">
<use xlink:href="#image5" transform="matrix(1,0,0,1,0,40)"/>
</g>
<g clip-path="url(#clip2)" clip-rule="nonzero">
<path style=" stroke:none;fill-rule:nonzero;fill:url(#linear0);" d="M 0 0 L 200 0 L 200 100 L 0 100 Z M 0 0 "/>
</g>
<path style="fill:none;stroke-width:1;stroke:rgb(0%,0%,0%);" d="M 300 300 L 400 300 "/>
</g>
</svg>`;

const CAIRO_1_18 = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200" height="100" viewBox="0 0 200 100">
<defs>
<g>
<g id="glyph-0-0"><path d=""/></g>
<g id="glyph-0-1"><path d="M 0 0 L 5 0 L 5 -10 Z M 0 0 "/></g>
</g>
<clipPath id="clip-0"><path clip-rule="nonzero" d="M 0 0 L 20 0 L 20 50 L 0 50 Z M 0 0 "/></clipPath>
<clipPath id="clip-1"><path clip-rule="nonzero" d="${STELLA}"/></clipPath>
<image id="source-5" x="0" y="0" width="100" height="50" xlink:href="${IMMAGINE}"/>
<linearGradient id="linear-pattern-0" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1" y2="0" gradientTransform="matrix(0, 100, 100, 0, 0, 0)">
<stop offset="0" stop-color="rgb(100%, 100%, 100%)" stop-opacity="1"/>
<stop offset="1" stop-color="rgb(0%, 0%, 100%)" stop-opacity="1"/>
</linearGradient>
</defs>
<path fill-rule="nonzero" fill="rgb(100%, 0%, 0%)" fill-opacity="0.5" d="M 10 10 L 60 10 L 60 30 L 10 30 Z M 10 10 "/>
<g fill="rgb(0%, 0%, 100%)" fill-opacity="1">
<use xlink:href="#glyph-0-1" x="100" y="50"/>
<use xlink:href="#glyph-0-0" x="105" y="50"/>
<use xlink:href="#glyph-0-1" x="110" y="50"/>
</g>
<g clip-path="url(#clip-0)">
<use xlink:href="#source-5" transform="matrix(1, 0, 0, 1, 0, 40)"/>
</g>
<g clip-path="url(#clip-1)">
<path fill-rule="nonzero" fill="url(#linear-pattern-0)" d="M 0 0 L 200 0 L 200 100 L 0 100 Z M 0 0 "/>
</g>
<path fill="none" stroke-width="1" stroke="rgb(0%, 0%, 0%)" stroke-opacity="1" d="M 300 300 L 400 300 "/>
</svg>`;

describe('veste: gli oggetti disegnati in una pagina', () => {
  it.each([
    ['cairo 1.16', CAIRO_1_16],
    ['cairo 1.18', CAIRO_1_18],
  ])('legge forma, testo, foto e sfumatura scritti da %s', (_, svg) => {
    const { larghezza, altezza, disegni } = leggiDisegni(svg);
    expect([larghezza, altezza]).toEqual([200, 100]);
    // La riga fuori dalla pagina non c'è
    expect(disegni.map((d) => d.tipo)).toEqual(['forma', 'testo', 'foto', 'forma']);

    const [forma, testo, foto, sfumata] = disegni;
    expect(forma).toMatchObject({ colore: '#ff0000', opacita: 0.5, lati: [10, 10, 60, 30], sagoma: null });
    expect(svg.slice(forma.posizioni[0])).toMatch(/^<path/);
    // Lo spazio non è una lettera; il colore viene dal gruppo
    expect(testo).toMatchObject({ colore: '#0000ff', lati: [100, 40, 115, 50] });
    expect(testo.posizioni).toHaveLength(2);
    // L'immagine è di 100 x 50 punti, la maschera ne lascia vedere 20 x 10
    expect(foto).toMatchObject({ colore: null, lati: [0, 40, 20, 50], immagine: { w: 100, h: 50, dati: IMMAGINE } });
    expect(sfumata.colore).toBeNull();
    expect(sfumata.sfumatura).toEqual({ angolo: 180, fermate: [{ a: 0, colore: '#ffffff' }, { a: 1, colore: '#0000ff' }] });
    // La maschera ha una sagoma sua: si vede solo quella parte
    expect(sfumata.lati).toEqual([0, 0, 78, 30]);
    expect(sfumata.sagoma?.tratti).toBe(40);
  });

  it('una pagina vuota non ha oggetti', () => {
    expect(leggiDisegni('<svg viewBox="0 0 200 100"><g id="surface1"></g></svg>').disegni).toEqual([]);
  });

  const conDefinizioni = (corpo: string) =>
    `<svg viewBox="0 0 200 100"><defs><g id="gruppo-1"><path fill="rgb(0%, 0%, 0%)" d="M 0 0 L 9 0 L 9 9 Z "/></g></defs>${corpo}</svg>`;

  it('rifiuta la pagina che cairo 1.18 mette tutta nelle definizioni per una fusione', () => {
    const svg = conDefinizioni('<g filter="url(#filter-1)"><rect x="0" y="0" width="200" height="100" fill="rgb(0%, 0%, 0%)"/></g>');
    expect(() => leggiDisegni(svg)).toThrow(PaginaNonLeggibile);
  });

  it('rifiuta la pagina fatta di soli gruppi, e accetta un gruppo accanto ad altri oggetti', () => {
    const gruppo = '<use xlink:href="#gruppo-1"/>';
    expect(() => leggiDisegni(conDefinizioni(gruppo))).toThrow(PaginaNonLeggibile);
    const { disegni } = leggiDisegni(conDefinizioni(`${gruppo}<rect x="0" y="0" width="10" height="10" fill="rgb(0%, 0%, 0%)"/>`));
    expect(disegni).toMatchObject([
      { tipo: 'foto', immagine: null, lati: [0, 0, 200, 100] },
      { tipo: 'forma', colore: '#000000', lati: [0, 0, 10, 10] },
    ]);
  });

  it('una forma del tutto trasparente ha opacità 0; senza indicazione è piena', () => {
    const forma = (attributi: string) => `<path fill="rgb(0%, 0%, 0%)" ${attributi}d="M 0 0 L 9 0 L 9 9 Z "/>`;
    const { disegni } = leggiDisegni(`<svg viewBox="0 0 200 100">${forma('fill-opacity="0" ')}${forma('')}</svg>`);
    expect(disegni.map((d) => d.opacita)).toEqual([0, 1]);
  });

  it('rifiuta un SVG senza misure e una pagina con troppi oggetti', () => {
    expect(() => leggiDisegni('<svg><g></g></svg>')).toThrow(PaginaNonLeggibile);
    const rettangoli = '<rect x="0" y="0" width="10" height="10"/>'.repeat(20_001);
    expect(() => leggiDisegni(`<svg viewBox="0 0 200 100">${rettangoli}</svg>`)).toThrow('troppi oggetti');
  });
});
