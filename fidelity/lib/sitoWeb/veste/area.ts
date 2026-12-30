import type { GeometriaPagina } from '../../insightVolantino/tipi';
import { RIGA } from './riconosci';
import type { ElementiPagina, ElementoPagina, GraficaLetta } from './tipi';

/** I quattro lati di un riquadro, in punti tipografici: le distanze valgono uguali in orizzontale e in verticale. */
export interface Area {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Un elemento della pagina con la sua area e il suo posto nell'elenco: i numeri degli elementi possono avere salti. */
export interface Pezzo {
  elemento: ElementoPagina;
  area: Area;
  posto: number;
}

export interface Gruppo {
  area: Area;
  pezzi: Pezzo[];
  /** Il primo e l'ultimo posto dei suoi pezzi. */
  da: number;
  a: number;
}

type Misure = Pick<ElementiPagina, 'larghezza' | 'altezza'>;

export const inPunti = ({ x, y, w, h }: GeometriaPagina, { larghezza, altezza }: Misure): Area =>
  ({ x0: x * larghezza, y0: y * altezza, x1: (x + w) * larghezza, y1: (y + h) * altezza });

export const pezziDi = (pagina: ElementiPagina): Pezzo[] =>
  pagina.elementi.map((elemento, posto) => ({ elemento, area: inPunti(elemento.riquadro, pagina), posto }));

export const larghezza = ({ x0, x1 }: Area): number => x1 - x0;
export const altezza = ({ y0, y1 }: Area): number => y1 - y0;
export const superficie = (area: Area): number => larghezza(area) * altezza(area);

export const unione = (a: Area, b: Area): Area =>
  ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });

/** Lo spazio vuoto fra due aree, il maggiore fra orizzontale e verticale; 0 se si toccano. */
export const distanza = (a: Area, b: Area): number =>
  Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1));

/** Quanto si sovrappongono almeno, in entrambe le direzioni: sotto zero non si toccano. */
export const sovrapposizione = (a: Area, b: Area): number =>
  Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

export const superficieComune = (a: Area, b: Area): number =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

export const isDentro = (area: Area, contenitore: Area, margine = 1.5): boolean =>
  area.x0 >= contenitore.x0 - margine && area.y0 >= contenitore.y0 - margine
  && area.x1 <= contenitore.x1 + margine && area.y1 <= contenitore.y1 + margine;

export const isCentroDentro = (area: Area, { x0, y0, x1, y1 }: Area): boolean => {
  const [x, y] = [(area.x0 + area.x1) / 2, (area.y0 + area.y1) / 2];
  return x > x0 && x < x1 && y > y0 && y < y1;
};

/** Un disegno con così pochi tratti è un riquadro o un filetto, non una lettera. */
const TRATTI_SEMPLICI = 12;

/** Un pezzo di una scritta o di un disegno: niente foto, fondi, etichette, fili sottili e ombre leggere. */
export const isDisegno = ({ elemento, area }: Pezzo, pagina: Misure): boolean => {
  const parte = superficie(area) / (pagina.larghezza * pagina.altezza);
  const semplice = !elemento.ritagliato && elemento.tratti <= TRATTI_SEMPLICI;
  return elemento.tipo !== 'foto' && (elemento.colore !== null || elemento.sfumatura !== null) && elemento.opacita >= 0.35
    && parte < (semplice ? 0.012 : 0.2) && altezza(area) > 2.5
    // Una scritta su una riga sola può prendere quasi tutta la pagina: un fondo ha meno tratti
    && larghezza(area) <= pagina.larghezza * (elemento.tratti > 100 ? 0.97 : 0.9);
};

const inUnGruppo = (a: Gruppo, b: Gruppo): Gruppo => ({
  area: unione(a.area, b.area), pezzi: a.pezzi.concat(b.pezzi), da: Math.min(a.da, b.da), a: Math.max(a.a, b.a),
});

/**
 * I gruppi di pezzi vicini: meno di `lontananza` fra i riquadri e, nell'ordine di disegno, al massimo
 * `stacco` elementi di distanza. Chi impagina disegna un oggetto tutto di seguito: due cose vicine nella
 * pagina ma lontane nell'ordine non sono la stessa.
 */
export const raggruppa = (pezzi: readonly Pezzo[], lontananza: number, stacco = Infinity): Gruppo[] => {
  // Il gruppo appena toccato finisce in fondo: sono sempre in ordine di ultimo posto
  const gruppi: Gruppo[] = [];
  for (const pezzo of pezzi) {
    let nuovo: Gruppo = { area: pezzo.area, pezzi: [pezzo], da: pezzo.posto, a: pezzo.posto };
    // Assorbendo un gruppo il riquadro cresce e può arrivare a un altro: si riguarda finché non ne resta. Quelli
    // finiti da più di `stacco` elementi non si guardano: in una pagina con migliaia di pezzi sono quasi tutti
    for (let i = gruppi.length - 1; i >= 0 && nuovo.da - gruppi[i].a <= stacco;) {
      if (distanza(gruppi[i].area, nuovo.area) < lontananza) {
        nuovo = inUnGruppo(gruppi.splice(i, 1)[0], nuovo);
        i = gruppi.length;
      }
      i -= 1;
    }
    gruppi.push(nuovo);
  }
  return gruppi;
};

const arrotonda = (valore: number): number => Math.round(valore * 10_000) / 10_000;

/**
 * Come un pezzo entra nel segno di tutta la riga: il posto della sua sagoma nell'elenco o, se è troppo semplice per
 * averne una, i suoi tratti e la sua larghezza; davanti, da che parte sta del pezzo di prima.
 */
export const nomeNellaRiga = ({ elemento: { segno, tipo, tratti }, area }: Pezzo, sagome: readonly string[], prima: Pezzo | null): string => {
  const centro = (area.x0 + area.x1) / 2;
  const verso = prima && centro > prima.area.x1 ? '>' : prima && centro < prima.area.x0 ? '<' : '.';
  const lato = Math.max(larghezza(area), altezza(area));
  return `${verso}${segno === null ? `${tipo}${tratti}-${Math.round(larghezza(area) / lato * 10)}` : sagome.indexOf(segno)}`;
};

/**
 * I segni di una grafica: le sagome diverse fra loro e, se i pezzi sono più di uno, la riga intera. Le sagome
 * da sole non dicono quante volte ci sono ("10%" e "100%"), in che ordine ("15" e "51"), né che cosa c'è fra
 * quelle troppo semplici per avere un segno (un "1", un "7").
 */
export const segniDi = (pezzi: readonly Pezzo[]): string[] => {
  const sagome = pezzi.map(({ elemento }) => elemento.segno).filter((segno, i, tutti): segno is string => segno !== null && tutti.indexOf(segno) === i);
  if (pezzi.length === 1 && sagome.length === 1) return sagome;
  return sagome.concat(RIGA + pezzi.map((pezzo, i) => nomeNellaRiga(pezzo, sagome, i > 0 ? pezzi[i - 1] : null)).join(''));
};

/** I pezzi come grafica del contratto; null se non ce n'è nessuno. */
export const graficaDi = (pezzi: readonly Pezzo[], pagina: Misure): GraficaLetta | null => {
  if (pezzi.length === 0) return null;
  const ordinati = pezzi.slice().sort((a, b) => a.posto - b.posto);
  const area = pezzi.map(pezzo => pezzo.area).reduce(unione);
  return {
    riquadro: {
      x: arrotonda(area.x0 / pagina.larghezza),
      y: arrotonda(area.y0 / pagina.altezza),
      w: arrotonda(larghezza(area) / pagina.larghezza),
      h: arrotonda(altezza(area) / pagina.altezza),
    },
    elementi: ordinati.map(({ elemento }) => elemento.n),
    // Senza nemmeno una sagoma non si riconoscerebbe altrove
    segni: ordinati.some(({ elemento }) => elemento.segno !== null) ? segniDi(ordinati) : [],
  };
};
