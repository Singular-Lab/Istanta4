import { Disegno, PaginaDisegnata } from './disegni';
import { elementiDellaPagina, latiDellaRifilata, paroleConCifre } from './elementi';
import { componi, IDENTITA, latiDeiPunti, leggiTracciato, Matrice } from './svg';

const STELLA = leggiTracciato('M 0 0 L 10 2 L 20 0 L 18 10 L 20 20 C 15 18 12 18 10 18 L 0 20 L 2 10 L 0 0 Z');
const STELLA_ALTA = leggiTracciato('M 0 0 L 10 2 L 20 0 L 18 10 L 20 60 C 15 58 12 58 10 58 L 0 60 L 2 10 L 0 0 Z');
const RETTANGOLO = leggiTracciato('M 0 0 L 20 0 L 20 20 L 0 20 Z');

const disegno = (parti: Partial<Disegno>): Disegno => ({
  posizioni: [0],
  tipo: 'forma',
  immagine: null,
  lati: [10, 10, 30, 30],
  colore: '#ff0000',
  sfumatura: null,
  opacita: 1,
  segmenti: [],
  sagoma: null,
  ...parti,
});
const forma = (tracciato: typeof STELLA, matrice: Matrice): Disegno =>
  disegno({ segmenti: [{ tracciato, matrice }], lati: latiDeiPunti(tracciato.punti, matrice) });
const elementi = (disegni: Disegno[], cifre: Parameters<typeof elementiDellaPagina>[2] = []) => {
  const pagina: PaginaDisegnata = { larghezza: 200, altezza: 400, disegni };
  return elementiDellaPagina(pagina, latiDellaRifilata(pagina, null), cifre).elementi;
};

describe('veste: il segno di una sagoma', () => {
  it('è uguale in un altro punto e a un\'altra grandezza, diverso per un\'altra sagoma', () => {
    const [qui, spostata, ingrandita, altra] = elementi([
      forma(STELLA, IDENTITA),
      forma(STELLA, [1, 0, 0, 1, 57.3, 101.9]),
      forma(STELLA, [2.5, 0, 0, 2.5, 3, 7]),
      forma(STELLA_ALTA, IDENTITA),
    ]);
    expect(qui.segno).toMatch(/^8\.[0-9a-f]{12}$/);
    expect(spostata.segno).toBe(qui.segno);
    expect(ingrandita.segno).toBe(qui.segno);
    expect(altra.segno).toMatch(/^8\./);
    expect(altra.segno).not.toBe(qui.segno);
  });

  it('manca per un rettangolo e per una foto', () => {
    const [rettangolo, foto] = elementi([forma(RETTANGOLO, IDENTITA), disegno({ tipo: 'foto', colore: null })]);
    expect(rettangolo).toMatchObject({ segno: null, tratti: 3, ritagliato: false });
    expect(foto).toMatchObject({ segno: null, tratti: 0 });
  });

  it('con una maschera è quello della maschera', () => {
    const [nuda, ritagliata] = elementi([forma(STELLA, IDENTITA), { ...forma(RETTANGOLO, [3, 0, 0, 3, 50, 50]), sagoma: STELLA }]);
    expect(ritagliata).toMatchObject({ segno: nuda.segno, tratti: 8, ritagliato: true });
  });

  it('di un testo dipende da tutte le sue lettere', () => {
    const lettere = (...tracciati: Array<typeof STELLA>) =>
      disegno({ tipo: 'testo', segmenti: tracciati.map((tracciato, i) => ({ tracciato, matrice: componi(IDENTITA, [1, 0, 0, 1, 20 * i, 0]) })) });
    const [ab, abAltrove, ba] = elementi([lettere(STELLA, RETTANGOLO), lettere(STELLA, RETTANGOLO), lettere(RETTANGOLO, STELLA)]);
    expect(ab).toMatchObject({ lettere: 2, tratti: 11 });
    expect(abAltrove.segno).toBe(ab.segno);
    expect(ba.segno).not.toBe(ab.segno);
  });
});

describe('veste: gli elementi in frazioni della pagina rifilata', () => {
  // Pagina di 200 x 400 punti con 10 di abbondanza per lato: l'SVG è 220 x 420
  const conAbbondanza = (disegni: Disegno[]): PaginaDisegnata => ({ larghezza: 220, altezza: 420, disegni });

  it('toglie l\'abbondanza e taglia al bordo', () => {
    const pagina = conAbbondanza([disegno({ lati: [10, 10, 110, 210] }), disegno({ lati: [0, 0, 220, 420] })]);
    const letta = elementiDellaPagina(pagina, latiDellaRifilata(pagina, 0.5), []);
    expect(letta.proporzione).toBeCloseTo(0.5, 6);
    expect(letta.larghezza).toBeCloseTo(200, 6);
    expect(letta.altezza).toBeCloseTo(400, 6);
    expect(letta.elementi.map((e) => e.riquadro)).toEqual([
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0, w: 1, h: 1 },
    ]);
  });

  it('senza proporzione la pagina è tutta l\'immagine', () => {
    const pagina = conAbbondanza([disegno({ lati: [0, 0, 110, 210] })]);
    const letta = elementiDellaPagina(pagina, latiDellaRifilata(pagina, null), []);
    expect(letta).toMatchObject({ larghezza: 220, altezza: 420, elementi: [{ riquadro: { x: 0, y: 0, w: 0.5, h: 0.5 } }] });
  });

  it('non elenca ciò che sta nell\'abbondanza, e gli altri tengono il loro numero', () => {
    const pagina = conAbbondanza([disegno({ lati: [0, 0, 10, 420] }), disegno({})]);
    expect(elementiDellaPagina(pagina, latiDellaRifilata(pagina, 0.5), []).elementi.map((e) => e.n)).toEqual([1]);
    expect(elementiDellaPagina(pagina, latiDellaRifilata(pagina, null), []).elementi.map((e) => e.n)).toEqual([0, 1]);
  });
});

describe('veste: le cifre nei testi', () => {
  const uscita = `<page width="200" height="400">
    <word xMin="10.0" yMin="10.0" xMax="30.0" yMax="30.0">1,99</word>
    <word xMin="100.0" yMin="100.0" xMax="130.0" yMax="110.0">Offerta</word>
    <word xMin="-5.0" yMin="300.0" xMax="20.0" yMax="310.0">x2</word>`;

  it('tiene solo dove stanno le parole con una cifra', () => {
    expect(paroleConCifre(uscita)).toEqual([
      [10, 10, 30, 30],
      [-5, 300, 20, 310],
    ]);
  });

  it('segna i testi che le toccano, non le forme', () => {
    const cifre = paroleConCifre(uscita);
    const [prezzo, parola, forma] = elementi(
      [disegno({ tipo: 'testo', lati: [12, 12, 28, 28] }), disegno({ tipo: 'testo', lati: [100, 100, 130, 110] }), disegno({ lati: [12, 12, 28, 28] })],
      cifre,
    );
    expect([prezzo.cifre, parola.cifre, forma.cifre]).toEqual([true, false, false]);
  });
});
