import { describe, expect, it } from 'vitest';
import { graficaDiElementi, graficaNelRiquadro, leggiTitolo, ritrova } from '../titolo';
import { ETICHETTA_DUBBIO, type DubbioTitolo } from '../tipi';
import { disegno, foto, grafica, pagina, riquadro, scritta, testo, type Lati } from './finti';

const FONDO = disegno([0, 0, 500, 700], { colore: '#0055aa' });
const INSEGNA = scritta('INSEGNA', [150, 10, 20, 40]);
const TITOLO: Lati = [130, 200, 40, 60];
const PREZZI = [100, 200, 300, 400].map(x => testo([x, 600, 40, 20], { cifre: true }));

/** Fondo, insegna, titolo di cinque lettere (elementi da 8 a 12) e prezzi in basso. */
const copertina = (titolo = scritta('FESTA', TITOLO), dopo: ReturnType<typeof scritta> = []) => pagina([FONDO, ...INSEGNA, ...titolo, ...PREZZI, ...dopo]);
const leggi = (elementi = copertina(), box: Lati[] = [], servizio: ReturnType<typeof grafica>[] = []) =>
  leggiTitolo(elementi, { box: box.map(riquadro), servizio });

describe('titolo in copertina', () => {
  it('prende tutte e sole le lettere della scritta grande, con certezza', () => {
    const titolo = leggi();
    expect(titolo).toMatchObject({ elementi: [8, 9, 10, 11, 12], segni: ['20.F', '20.E', '20.S', '20.T', '20.A', 'riga..0>1>2>3>4'], dubbi: [] });
    expect(titolo?.riquadro.x).toBeCloseTo(0.26, 3);
    expect(titolo?.riquadro.w).toBeCloseTo((5 * 44 - 4) / 500, 3);
  });

  it('non cambia se i numeri degli elementi hanno dei salti', () => {
    const conSalti = pagina([FONDO, ...INSEGNA, ...scritta('FESTA', TITOLO), ...PREZZI], posto => posto * 30 + 7);
    expect(leggi(conSalti)).toMatchObject({ elementi: [247, 277, 307, 337, 367], dubbi: [] });
  });

  it('prende con le lettere il filetto disegnato insieme a loro, ma non una foto', () => {
    const conFiletto = [...scritta('FESTA', TITOLO), disegno([130, 255, 216, 2])];
    expect(leggi(copertina(conFiletto))?.elementi).toEqual([8, 9, 10, 11, 12, 13]);
    expect(leggi(copertina([...scritta('FESTA', TITOLO), foto([130, 220, 100, 30])]))?.elementi).toEqual([8, 9, 10, 11, 12]);
  });

  it('non unisce una cosa vicina nella pagina ma disegnata lontano', () => {
    const vicino = scritta('OK', [352, 200, 40, 60]);
    expect(leggi(copertina(undefined, vicino))?.elementi).toEqual([8, 9, 10, 11, 12]);
    expect(leggi(copertina([...scritta('FESTA', TITOLO), ...vicino]))?.elementi).toHaveLength(7);
  });

  it('non è mai l\'insegna, una scritta piccola o ciò che sta nel box di un\'offerta', () => {
    expect(leggi(pagina([FONDO, ...INSEGNA]))).toBeNull();
    expect(leggi(pagina([FONDO, testo([100, 200, 200, 12])]))).toBeNull();
    expect(leggi(copertina(), [[100, 180, 300, 100]])).toBeNull();
  });

  it('una pagina vuota o di sole foto non ha un titolo', () => {
    expect(leggi(pagina([]))).toBeNull();
    expect(leggi(pagina([foto([0, 0, 500, 700], '#aa2233'), foto([100, 200, 200, 200])]))).toBeNull();
  });

  it('si trova anche in una pagina con tremila disegni', () => {
    const polvere = Array.from({ length: 3000 }, (_, i) => disegno([(i * 37) % 480, 300 + (i * 53) % 380, 4, 4], { tratti: 20, segno: `20.p${i}` }));
    expect(leggi(pagina([FONDO, ...INSEGNA, ...scritta('FESTA', TITOLO), ...PREZZI, ...polvere]))?.elementi).toEqual([8, 9, 10, 11, 12]);
  });
});

describe('dubbi sul titolo', () => {
  const parola = scritta('FESTA', TITOLO);
  const casi: Record<DubbioTitolo, () => ReturnType<typeof leggi>> = {
    cifre: () => leggi(copertina([...parola, testo([130, 262, 200, 30], { cifre: true })])),
    box: () => leggi(copertina(), [[100, 250, 300, 200]]),
    'altro-gruppo': () => leggi(copertina(undefined, scritta('BUONA', [130, 330, 40, 60]))),
    alto: () => leggi(copertina(scritta('FESTA', [130, 100, 40, 330]))),
    bordo: () => leggi(copertina(scritta('FESTA', [0, 200, 40, 60]))),
    'pezzi-fuori': () => leggi(copertina(undefined, [disegno([200, 210, 30, 30])])),
    foto: () => leggi(copertina(undefined, [foto([200, 210, 30, 30])])),
    'riga-a-meta': () => leggi(copertina([...parola, testo([130, 262, 200, 30])], [testo([130, 294, 200, 12])])),
  };

  it.each(Object.keys(ETICHETTA_DUBBIO) as DubbioTitolo[])('%s', (dubbio) => {
    expect(casi[dubbio]()?.dubbi).toEqual([dubbio]);
  });

  it('non nascono da un box lontano, da una scritta molto più piccola o dal fondo', () => {
    expect(leggi(copertina(undefined, scritta('BUONA', [130, 330, 20, 30])), [[20, 500, 200, 150]])?.dubbi).toEqual([]);
    expect(leggi(copertina(undefined, [foto([0, 100, 500, 500], '#aa2233')]))?.dubbi).toEqual([]);
  });
});

describe('riquadri che non sono un titolo', () => {
  /** Un invito più grande del titolo, con le sue istruzioni in piccolo. */
  const invito = (righe: number) => [
    disegno([20, 300, 250, 200], { colore: '#118833' }), ...scritta('CLUB', [40, 310, 50, 80]),
    ...Array.from({ length: righe }, (_, i) => testo([40, 400 + i * 10, 150, 8])),
  ];

  it('un riquadro con molto testo piccolo si salta', () => {
    expect(leggi(copertina(undefined, invito(8)))).toMatchObject({ elementi: [8, 9, 10, 11, 12], dubbi: [] });
  });

  it('con poco testo piccolo resta un candidato', () => {
    expect(leggi(copertina(undefined, invito(7)))?.segni).toEqual(['20.C', '20.L', '20.U', '20.B', 'riga..0>1>2>3']);
  });

  it('il testo piccolo disegnato molto dopo non è del riquadro', () => {
    const [fondo, ...resto] = invito(0);
    const lontani = Array.from({ length: 150 }, () => disegno([480, 680, 5, 2]));
    const righe = invito(8).slice(-8);
    expect(leggi(copertina(undefined, [fondo, ...resto, ...lontani, ...righe]))?.segni).toEqual(['20.C', '20.L', '20.U', '20.B', 'riga..0>1>2>3']);
  });

  it('una grafica segnata di servizio si salta, ma non le sue lettere usate nel titolo', () => {
    const club = grafica('g-1', ['20.C', '20.L', '20.U', '20.B'], { ruolo: 'servizio' });
    expect(leggi(copertina(undefined, invito(0)), [], [club])).toMatchObject({ elementi: [8, 9, 10, 11, 12], dubbi: [] });
    expect(leggi(copertina(scritta('BLU', TITOLO)), [], [club])?.segni).toEqual(['20.B', '20.L', '20.U', 'riga..0>1>2']);
  });
});

describe('titolo scelto a mano', () => {
  const elementi = copertina([...scritta('FESTA', TITOLO), foto([140, 210, 50, 40])]);

  it('dal riquadro prende ciò che ci sta quasi tutto, foto escluse', () => {
    expect(graficaNelRiquadro(elementi, riquadro([133, 195, 210, 70]))?.elementi).toEqual([8, 9, 10, 11, 12]);
    expect(graficaNelRiquadro(elementi, riquadro([150, 195, 200, 70]))?.elementi).toEqual([9, 10, 11, 12]);
    expect(graficaNelRiquadro(elementi, riquadro([400, 300, 50, 50]))).toBeNull();
  });

  it('dagli elementi toccati prende quelli che esistono, crescenti', () => {
    expect(graficaDiElementi(elementi, [10, 8, 9999])).toMatchObject({ elementi: [8, 10], segni: ['20.F', '20.S', 'riga..0>1'] });
    expect(graficaDiElementi(elementi, [9999])).toBeNull();
    expect(graficaDiElementi(elementi, [])).toBeNull();
  });
});

describe('grafica scelta a mano in un\'altra copertina', () => {
  /** La stessa scritta altrove, fra altri disegni che ne hanno qualche lettera. */
  const altrove = (parola: string) => copertina(scritta('SALE', [40, 100, 40, 40]), [disegno([10, 300, 300, 80]), ...scritta(parola, [60, 400, 24, 40])]);
  const scelta = (parola: string) => graficaNelRiquadro(pagina(scritta(parola, TITOLO)), riquadro([125, 195, 370, 70]))?.segni ?? [];

  it('si ritrova dov\'è ora, più piccola e in un altro punto', () => {
    const trovata = ritrova(altrove('BUONO15'), scelta('BUONO15'));
    expect(trovata?.elementi).toHaveLength(7);
    expect(trovata?.segni).toEqual(scelta('BUONO15'));
    expect(trovata?.riquadro.y).toBeCloseTo(400 / 700, 3);
  });

  it('con una cifra diversa, in più, in meno o scambiata non è lei', () => {
    for (const altra of ['BUONO16', 'BUONO155', 'BUONO1', 'BUONO51', 'BUONO1 5'.replace(' ', 'B')]) expect(ritrova(altrove(altra), scelta('BUONO15'))).toBeNull();
    expect(ritrova(altrove('SCONTI100'), scelta('SCONTI10'))).toBeNull();
  });

  it('una grafica di un pezzo solo si ritrova dal suo segno, e senza segni non si cerca', () => {
    const bis = disegno([200, 300, 80, 80], { tratti: 231, segno: '231.bis' });
    expect(ritrova(copertina(undefined, [bis]), ['231.bis'])?.elementi).toHaveLength(1);
    expect(ritrova(copertina(), ['231.bis'])).toBeNull();
    expect(ritrova(copertina(), [])).toBeNull();
  });
});
