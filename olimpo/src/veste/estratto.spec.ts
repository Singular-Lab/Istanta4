import * as sharp from 'sharp';
import { leggiDisegni } from './disegni';
import { disegnaEstratto, filtraSvg, misureEstratto } from './estratto';
import { PaginaNonLeggibile } from './svg';

const RITAGLIO = '<clipPath id="ritaglio"><path d="M 0 0 L 50 0 L 50 50 L 0 50 Z"/></clipPath>';
const pagina = (definizioni: string, corpo: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 200 100"><defs>${definizioni}</defs><g id="surface1">${corpo}</g></svg>`;
const rosso = '<path fill="rgb(100%, 0%, 0%)" d="M 10 10 L 90 10 L 90 40 L 10 40 Z"/>';
const blu = '<path fill="rgb(0%, 0%, 100%)" d="M 100 10 L 190 10 L 190 90 L 100 90 Z"/>';
const misure = { larghezza: 80, altezza: 30 };

const filtra = (svg: string, ...scelti: number[]) => {
  const { disegni } = leggiDisegni(svg);
  return filtraSvg(svg, new Set(scelti.flatMap((n) => disegni[n].posizioni)), [10, 10, 90, 40], misure);
};

describe('veste: il filtro dell\'SVG', () => {
  it('tiene solo gli oggetti scelti, con i gruppi che li contengono', () => {
    const svg = pagina('', `<g opacity="0.5">${rosso}</g><g opacity="0.7">${blu}</g>`);
    const filtrato = filtra(svg, 0);
    expect(filtrato).toContain(`<g id="surface1"><g opacity="0.5">${rosso}</g></g></svg>`);
    expect(filtrato).not.toContain(blu);
    expect(filtrato).not.toContain('0.7');
  });

  it('tiene le definizioni usate, anche da altre definizioni e dentro un gruppo senza id', () => {
    const definizioni =
      '<g><symbol id="glyph0-1"><path d="M 0 0 L 9 0 L 9 9 Z"/></symbol></g>' +
      '<mask id="mask0"><use xlink:href="#image5"/></mask>' +
      '<image id="image5" width="1" height="1" xlink:href="data:image/png;base64,AAAA"/>' +
      `${RITAGLIO}<clipPath id="inutile"><path d="M 1 1 L 2 2 Z"/></clipPath>`;
    const testo = '<g clip-path="url(#ritaglio)"><g mask="url(#mask0)"><use xlink:href="#glyph0-1" x="20" y="20"/></g></g>';
    const filtrato = filtra(pagina(definizioni, testo + blu), 0);
    for (const tenuta of ['id="glyph0-1"', 'id="mask0"', 'id="image5"', 'id="ritaglio"']) expect(filtrato).toContain(tenuta);
    expect(filtrato).not.toContain('inutile');
  });

  it.each([
    ['un\'immagine da un altro server', '<use xlink:href="#esterna"/>', '<g id="esterna"><image id="i" width="1" height="1" xlink:href="https://esempio.test/a.png"/></g>'],
    ['un file', '<g mask="url(file:///etc/hostname)"><use xlink:href="#esterna"/></g>', '<g id="esterna"></g>'],
    ['un SVG dentro l\'SVG', '<use xlink:href="#esterna"/>', '<g id="esterna"><image id="i" width="1" height="1" xlink:href="data:image/svg+xml;base64,AAAA"/></g>'],
  ])('rifiuta %s', (_, corpo, definizioni) => {
    expect(() => filtra(pagina(definizioni, corpo + blu), 0)).toThrow(PaginaNonLeggibile);
  });

  it('un rimando esterno fuori dalla scelta non conta e non passa', () => {
    const svg = pagina('<image id="i" width="1" height="1" xlink:href="https://esempio.test/a.png"/>', `${rosso}<use xlink:href="#i"/>`);
    expect(filtra(svg, 0)).not.toContain('esempio.test');
  });
});

describe('veste: la resa', () => {
  it('disegna gli oggetti scelti su fondo trasparente, alle misure date', async () => {
    const svg = filtra(pagina(RITAGLIO, `<g clip-path="url(#ritaglio)">${rosso}</g>${blu}`), 0);
    const { data, info } = await sharp(await disegnaEstratto(svg, misure)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([80, 30]);
    const pixel = (x: number, y: number) => Array.from(data.subarray((y * 80 + x) * 4, (y * 80 + x) * 4 + 4));
    const [r, g, b, a] = pixel(20, 15);
    expect(r).toBeGreaterThan(240);
    expect(Math.max(g, b)).toBeLessThan(15);
    expect(a).toBe(255);
    // Oltre la maschera, che finisce a 50 punti, non c'è niente
    expect(pixel(60, 15)[3]).toBe(0);
  });

  it.each([
    [[0, 0, 100, 50], 600, { larghezza: 600, altezza: 300 }],
    [[0, 0, 100, 1000], 600, { larghezza: 120, altezza: 1200 }],
    [[0, 0, 1000, 0.4], 600, { larghezza: 600, altezza: 1 }],
  ] as const)('non supera la larghezza chiesta né il doppio in altezza: %j', (lati, larghezza, attese) => {
    expect(misureEstratto(lati, larghezza)).toEqual(attese);
  });

  it('un SVG che non si apre è un errore, non un\'immagine vuota', async () => {
    await expect(disegnaEstratto('<svg><g></svg>', misure)).rejects.toThrow();
  });
});
