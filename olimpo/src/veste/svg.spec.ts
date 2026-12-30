import { applica, etichette, leggiTracciato, matrice, PaginaNonLeggibile } from './svg';

describe('veste: le etichette di un SVG di pdftocairo', () => {
  const leggi = (svg: string) => Array.from(etichette(svg));

  it('legge nome, attributi e posizione, saltando l\'intestazione XML', () => {
    const svg = '<?xml version="1.0"?>\n<g id="a"><path d="M 0 0 "/></g>';
    const [apre, tracciato, chiude] = leggi(svg);
    expect(apre).toMatchObject({ nome: 'g', chiude: false, sola: false });
    expect(apre.attributi.get('id')).toBe('a');
    expect(tracciato).toMatchObject({ nome: 'path', sola: true });
    expect(svg.slice(tracciato.inizio, tracciato.fine)).toBe('<path d="M 0 0 "/>');
    expect(chiude).toMatchObject({ nome: 'g', chiude: true });
  });

  it('mette le proprietà di style accanto agli attributi, che valgono di più', () => {
    const [{ attributi }] = leggi('<path fill="none" style=" stroke:none;fill:rgb(100%,0%,0%);fill-opacity:0.5;"/>');
    expect(attributi.get('fill')).toBe('none');
    expect(attributi.get('fill-opacity')).toBe('0.5');
  });

  it('legge un attributo di molti MB', () => {
    const immagine = 'A'.repeat(12 * 1024 * 1024);
    const [{ attributi }] = leggi(`<image xlink:href="data:image/png;base64,${immagine}"/>`);
    expect(attributi.get('xlink:href')).toHaveLength(immagine.length + 'data:image/png;base64,'.length);
  });

  it.each(['<g id="a', '<g id=a>', '<g <g>', '<!DOCTYPE svg>', '<'])('si ferma davanti a ciò che cairo non scrive: %s', (svg) => {
    expect(() => leggi(svg)).toThrow(PaginaNonLeggibile);
  });

  it('un testo ostile non rallenta la lettura', () => {
    const inizio = Date.now();
    expect(() => leggi('<g a'.repeat(500_000))).toThrow(PaginaNonLeggibile);
    expect(() => leggi(`<g ${'a'.repeat(2_000_000)}`)).toThrow(PaginaNonLeggibile);
    expect(() => leggi(`<g${' '.repeat(2_000_000)}x`)).toThrow(PaginaNonLeggibile);
    leggiTracciato('1'.repeat(2_000_000) + '-'.repeat(2_000_000));
    expect(Date.now() - inizio).toBeLessThan(2000);
  });
});

describe('veste: matrici e tracciati', () => {
  it('conta linee e curve e tiene tutti i punti', () => {
    const tracciato = leggiTracciato('M 0 0 L 10 -0.5 C 1 2 3 4 5e-05 6 Z M 0 0 ');
    expect(tracciato).toEqual({ comandi: 'MLCZM', tratti: 2, punti: [0, 0, 10, -0.5, 1, 2, 3, 4, 5e-5, 6, 0, 0] });
  });

  it('applica matrix e translate; senza trasformazione il punto resta dov\'è', () => {
    expect(applica(matrice('matrix(2,0,0,3,10,20)'), 1, 1)).toEqual([12, 23]);
    expect(applica(matrice('translate(30, 20)'), 1, 1)).toEqual([31, 21]);
    expect(applica(matrice(undefined), 1, 1)).toEqual([1, 1]);
  });
});
