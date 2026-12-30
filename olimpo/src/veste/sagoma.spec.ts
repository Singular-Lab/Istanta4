import { Disegno } from './disegni';
import { sagomaDi } from './sagoma';
import { applica, leggiTracciato, Matrice, Tracciato, unisciTracciati } from './svg';

// Cifre inventate, alte 140. Come in molti caratteri veri, ogni coppia ha gli stessi comandi
const UNO = leggiTracciato('M 60 0 L 60 140 L 36 140 L 36 30 L 0 40 L 0 20 L 57 0 Z');
const SETTE = leggiTracciato('M 90 0 L 90 14 L 38 140 L 14 140 L 64 20 L 0 20 L 0 0 Z');
const SEI = leggiTracciato(
  'M 82 4 C 36 0 5 30 5 90 C 5 125 25 140 50 140 C 78 140 95 120 95 95 C 95 70 78 52 52 52 L 82 20 Z M 82 4 ' +
    'M 50 72 C 65 72 72 82 72 96 C 72 110 64 120 50 120 C 36 120 28 110 28 96 C 28 82 36 72 50 72 Z M 50 72',
);
const LETTERA = leggiTracciato('M 0 0 L 80 0 L 80 20 L 25 20 L 25 58 L 70 58 L 70 78 L 25 78 L 25 120 L 80 120 L 80 140 L 0 140 Z');

/** Il tracciato con la matrice già applicata e le coordinate arrotondate: cairo scrive a passi di 1/64 o 1/256. */
const arrotondato = (t: Tracciato, m: Matrice, passo = 256): Tracciato => ({
  ...t,
  punti: Array.from({ length: t.punti.length / 2 }, (_, i) => applica(m, t.punti[2 * i], t.punti[2 * i + 1]).map((v) => Math.round(v * passo) / passo)).flat(),
});
const NOVE = arrotondato(SEI, [-1, 0, 0, -1, 100, 140]);

/** Una cifra dentro una scritta in un tracciato unico, come un titolo convertito in tracciati. */
const scritta = (cifra: Tracciato): Tracciato =>
  unisciTracciati([...Array.from({ length: 6 }, () => LETTERA), cifra, LETTERA].map((t, i) => arrotondato(t, [1, 0, 0, 1, 110 * i, 0])));

const segno = (t: Tracciato, tipo: Disegno['tipo']): string => {
  const disegno: Partial<Disegno> = { tipo, sagoma: null, segmenti: [{ tracciato: t, matrice: [1, 0, 0, 1, 0, 0] }] };
  return sagomaDi(disegno as Disegno).segno;
};

const COPPIE: Array<[string, Tracciato, Tracciato]> = [
  ['6 e 9', SEI, NOVE],
  ['1 e 7', UNO, SETTE],
];

describe('veste: il segno distingue le cifre con gli stessi comandi', () => {
  it.each(COPPIE)('%s, da sole e in un tracciato unico', (_, a, b) => {
    expect(a.comandi).toBe(b.comandi);
    expect(segno(a, 'testo')).not.toBe(segno(b, 'testo'));
    expect(segno(scritta(a), 'forma')).not.toBe(segno(scritta(b), 'forma'));
    // Chi legge il segno ne ricava i tratti
    expect(segno(a, 'testo')).toMatch(new RegExp(`^${a.tratti}\\.[0-9a-f]{12}$`));
  });
});

describe('veste: il segno non cambia con la posizione, la grandezza e gli arrotondamenti', () => {
  // Un carattere sporcato: cinquanta macchie intorno alla misura sotto cui un contorno non si guarda, larghe
  // quasi metà della loro altezza
  const macchie = Array.from({ length: 50 }, (_, i) => {
    const [x, y, altezza] = [10 * i, 300, 14.7 + i / 80];
    const larghezza = altezza * (0.45 + i / 2500);
    return leggiTracciato(`M ${x} ${y} L ${x + larghezza} ${y} L ${x + larghezza} ${y + altezza} L ${x} ${y + altezza} Z`);
  });
  const sagome: Array<[string, Tracciato, Disegno['tipo']]> = [
    ...COPPIE.flatMap(([nome, ...cifre]) =>
      cifre.flatMap((cifra, i): typeof sagome => [
        [`${nome}, la ${i + 1}a da sola`, cifra, 'testo'],
        [`${nome}, la ${i + 1}a in una scritta`, scritta(cifra), 'forma'],
      ]),
    ),
    ['un carattere sporcato', unisciTracciati([LETTERA, ...macchie]), 'testo'],
  ];

  it.each(sagome)('%s', (_, sagoma, tipo) => {
    const segni = [0.08, 0.31, 1, 2.7].flatMap((scala) =>
      [0, 13.337, 401.73].flatMap((dove) => [64, 256].map((passo) => segno(arrotondato(sagoma, [scala, 0, 0, scala, dove, 2 * dove], passo), tipo))),
    );
    expect(new Set(segni).size).toBe(1);
  });
});
