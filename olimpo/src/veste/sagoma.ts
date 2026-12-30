import { createHash } from 'crypto';
import { Disegno, Segmento } from './disegni';
import { applica, IDENTITA, Lati, NESSUNA_AREA } from './svg';
import { ElementoPagina, TRATTI_DI_UNA_SAGOMA } from './tipi';

/*
 * Il segno di una sagoma: la sequenza dei comandi, le misure dell'insieme e il verso di ogni contorno.
 * Deve restare uguale per la stessa sagoma in un altro punto, a un'altra grandezza, in un altro PDF, dove
 * cairo arrotonda le coordinate in un altro modo. Per questo ogni misura è grossolana: l'indice del punto più
 * alto, per esempio, cambierebbe con l'arrotondamento a ogni cima piatta.
 */

type Punto = readonly [number, number];

const impronta = (testo: string): string => createHash('sha1').update(testo).digest('hex').slice(0, 12);

function latiDi(punti: readonly Punto[]): Lati {
  let [x0, y0, x1, y1] = NESSUNA_AREA;
  for (const [x, y] of punti) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

const mediaSuAsse = (punti: readonly Punto[], asse: 0 | 1): number => punti.reduce((somma, punto) => somma + punto[asse], 0) / punti.length;

/** Larghezza, altezza e baricentro divisi per il lato maggiore, a passi di un ventesimo. */
function misureGrossolane(punti: readonly Punto[]): string {
  const [x0, y0, x1, y1] = latiDi(punti);
  const [larghezza, altezza] = [x1 - x0 || 1e-6, y1 - y0 || 1e-6];
  const lato = Math.max(larghezza, altezza);
  return [larghezza / lato, altezza / lato, (mediaSuAsse(punti, 0) - x0) / lato, (mediaSuAsse(punti, 1) - y0) / lato].map((misura) => Math.round(misura * 20)).join();
}

// ─── Il verso dei contorni ──────────────────────────────────────────

/*
 * In molti caratteri il 9 è il 6 girato, con gli stessi comandi e quasi le stesse misure, e in qualcuno 1 e 7
 * hanno gli stessi comandi. Dentro un titolo in un tracciato unico le misure dell'insieme non bastano: di ogni
 * contorno si guarda dove sta il buco e se è stretto. Le soglie sono state scelte su 129 caratteri e sulle
 * pagine di 163 volantini: sono quelle vicino a cui cade meno spesso una sagoma ripetuta.
 */

/** Quanti punti ha ogni comando, con quelli di controllo. */
const PUNTI_DEL_COMANDO: Record<string, number> = { M: 1, L: 1, C: 3, Z: 0 };

/** Lo spostamento del centro di un buco, sull'altezza di chi lo contiene, che lo dice in alto o in basso. */
const BUCO_FUORI_CENTRO = 0.11;
/** Un contorno è stretto se la larghezza sta sotto questa parte dell'altezza: l'1 lo è, il 7 no. */
const STRETTO = 0.46;
/** 1 e 7 hanno gli stessi comandi solo se sono fatti di linee, e con meno vertici di così è un rettangolo o poco più. */
const VERTICI_MINIMI = 6;
/** I contorni più bassi di così, sul lato maggiore della sagoma, sono punti e accenti: troppo piccoli da misurare. */
const CONTORNO_PICCOLO = 0.03;
/**
 * Con più contorni di così è un carattere sporcato, pieno di macchie: due cifre non hanno mai gli stessi
 * comandi, e fra tante macchie una sta sempre vicino a una soglia.
 */
const CONTORNI_MASSIMI = 45;

interface Contorno {
  comandi: string;
  lati: Lati;
}

/** Solo i contorni con almeno un tratto: dopo ogni Z cairo aggiunge una M che non disegna niente. */
function contorniDi(comandi: string, punti: readonly Punto[]): Contorno[] {
  let i = 0;
  return (comandi.match(/M[^M]*/g) ?? [])
    .map((suoi) => {
      const da = i;
      for (const comando of suoi) i += PUNTI_DEL_COMANDO[comando];
      return { comandi: suoi, lati: latiDi(punti.slice(da, i)) };
    })
    .filter(({ comandi: suoi }) => /[LC]/.test(suoi));
}

const contiene = (fuori: Lati, dentro: Lati): boolean =>
  dentro[0] >= fuori[0] && dentro[1] >= fuori[1] && dentro[2] <= fuori[2] && dentro[3] <= fuori[3];

/** Dove sta un buco in chi lo contiene: in alto nel 9, in basso nel 6. Al centro come nello 0, o se non è un buco, niente. */
function postoDelBuco(prima: Lati, dopo: Lati): string {
  const [fuori, buco] = contiene(prima, dopo) ? [prima, dopo] : [dopo, prima];
  if (!contiene(fuori, buco)) return '';
  const scarto = (buco[1] + buco[3] - fuori[1] - fuori[3]) / 2 / (fuori[3] - fuori[1] || 1);
  if (Math.abs(scarto) <= BUCO_FUORI_CENTRO) return '';
  return scarto < 0 ? 'alto' : 'basso';
}

function isStretto({ comandi, lati: [x0, y0, x1, y1] }: Contorno, lato: number): boolean {
  const altezza = y1 - y0;
  const diLinee = !comandi.includes('C') && comandi.replace('Z', '').length >= VERTICI_MINIMI;
  return diLinee && altezza > CONTORNO_PICCOLO * lato && x1 - x0 < STRETTO * altezza;
}

function versoDeiContorni(comandi: string, punti: readonly Punto[]): string {
  const tutti = contorniDi(comandi, punti);
  if (tutti.length > CONTORNI_MASSIMI) return '';
  const [x0, y0, x1, y1] = latiDi(punti);
  const lato = Math.max(x1 - x0, y1 - y0);
  return tutti.map((contorno, i) => (isStretto(contorno, lato) ? 'stretto' : '') + (i > 0 ? postoDelBuco(tutti[i - 1].lati, contorno.lati) : '')).join();
}

// ─── Il segno ───────────────────────────────────────────────────────

function segnoDi({ tracciato: { comandi, tratti, punti }, matrice }: Segmento): string {
  const alLoroPosto = Array.from({ length: Math.floor(punti.length / 2) }, (_, i) => applica(matrice, punti[2 * i], punti[2 * i + 1]));
  return `${tratti}.${impronta([comandi, misureGrossolane(alLoroPosto), versoDeiContorni(comandi, alLoroPosto)].join(' '))}`;
}

export function sagomaDi({ tipo, segmenti, sagoma }: Disegno): Pick<ElementoPagina, 'segno' | 'tratti'> {
  if (tipo === 'testo') {
    const tratti = segmenti.reduce((somma, { tracciato }) => somma + tracciato.tratti, 0);
    return { tratti, segno: `${tratti}.${impronta(segmenti.map(segnoDi).join())}` };
  }
  const segmento = sagoma ? { tracciato: sagoma, matrice: IDENTITA } : segmenti[0];
  const tratti = segmento?.tracciato.tratti ?? 0;
  return { tratti, segno: tratti < TRATTI_DI_UNA_SAGOMA ? null : segnoDi(segmento) };
}
