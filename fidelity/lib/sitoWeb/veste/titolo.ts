import {
  altezza, distanza, graficaDi, inPunti, isCentroDentro, isDentro, isDisegno, nomeNellaRiga, pezziDi, raggruppa, superficie, superficieComune, unione,
  type Area, type Gruppo, type Pezzo,
} from './area';
import { dubbiDelTitolo } from './certezza';
import { RIGA, sagomeDi, stessiSegni } from './riconosci';
import { zoneDiServizio } from './servizio';
import type { ElementiPagina, GraficaDiElementi, GraficaLetta, GraficaNelRiquadro, LeggiTitolo } from './tipi';

/** Quanti elementi possono stare, nell'ordine di disegno, fra due pezzi dello stesso titolo. */
const STACCO = 4;

/** Quanto spazio vuoto può stare fra due pezzi dello stesso titolo, in parti della larghezza della pagina. */
const LONTANANZA = 0.018;

/** Un testo più piccolo, in punti, non fa un titolo da solo. */
const TESTO_GRANDE = 17;

/** I disegni che possono far parte di un titolo: sotto l'insegna, fuori dalle zone di servizio e dai box. */
const candidati = (pezzi: readonly Pezzo[], pagina: ElementiPagina, zone: readonly Area[], box: readonly Area[]): Pezzo[] =>
  pezzi.filter(pezzo => isDisegno(pezzo, pagina)
    && (pezzo.elemento.tipo === 'forma' || altezza(pezzo.area) > TESTO_GRANDE)
    && pezzo.area.y0 > pagina.altezza * 0.1
    && !zone.some(zona => isDentro(pezzo.area, zona))
    && !box.some(offerta => isCentroDentro(pezzo.area, offerta)));

/** Quanto un gruppo sembra un titolo: grande, in alto, non troppo alto. */
const peso = ({ area, pezzi }: Gruppo, pagina: ElementiPagina): number =>
  pezzi.reduce((somma, pezzo) => somma + superficie(pezzo.area), 0) / (pagina.larghezza * pagina.altezza)
  * (1 - 0.5 * Math.max(0, area.y0 / pagina.altezza - 0.3))
  * (altezza(area) > pagina.altezza * 0.44 ? 0.25 : 1);

/**
 * Il titolo con i pezzi che da soli non ne fanno uno (un fondino, una lettera ripetuta, un filetto): quelli
 * disegnati di seguito ai suoi e che stanno per più di metà sopra o sotto di lui. Le foto no.
 */
const completa = (gruppo: Gruppo, pezzi: readonly Pezzo[]): Pezzo[] => {
  let { area, da, a } = gruppo;
  const presi = new Set(gruppo.pezzi);
  const prendi = (pezzo: Pezzo | undefined): boolean => {
    if (!pezzo || pezzo.elemento.tipo === 'foto' || superficieComune(pezzo.area, area) < superficie(pezzo.area) / 2) return false;
    presi.add(pezzo);
    area = unione(area, pezzo.area);
    return true;
  };
  for (const pezzo of pezzi.slice(da, a)) if (!presi.has(pezzo)) prendi(pezzo);
  while (prendi(pezzi[da - 1])) da -= 1;
  while (prendi(pezzi[a + 1])) a += 1;
  return Array.from(presi);
};

export const leggiTitolo: LeggiTitolo = (copertina, { box, servizio }) => {
  const pezzi = pezziDi(copertina);
  const zone = zoneDiServizio(pezzi, copertina, servizio);
  const offerte = box.map(riquadro => inPunti(riquadro, copertina));
  const gruppi = raggruppa(candidati(pezzi, copertina, zone, offerte), copertina.larghezza * LONTANANZA, STACCO)
    .filter(({ area }) => (area.y0 + area.y1) / 2 < copertina.altezza * 0.74)
    .map(gruppo => ({ ...gruppo, peso: peso(gruppo, copertina) }))
    .sort((a, b) => b.peso - a.peso);
  const [primo, secondo] = gruppi;
  if (!primo) return null;
  const scelti = completa(primo, pezzi);
  const grafica = graficaDi(scelti, copertina);
  return grafica && {
    ...grafica,
    dubbi: dubbiDelTitolo({
      scelti, box: offerte, pagina: copertina,
      altri: pezzi.filter(({ area }) => !zone.some(zona => isCentroDentro(area, zona))),
      unAltroSimile: secondo !== undefined && secondo.peso > primo.peso * 0.6,
    }),
  };
};

/** Quanto di un pezzo deve stare nel riquadro disegnato: chi disegna a mano taglia sempre qualche bordo. */
const PARTE_NEL_RIQUADRO = 0.8;

export const graficaNelRiquadro: GraficaNelRiquadro = (pagina, riquadro) => {
  const area = inPunti(riquadro, pagina);
  return graficaDi(pezziDi(pagina).filter(pezzo => pezzo.elemento.tipo !== 'foto'
    && superficieComune(pezzo.area, area) >= superficie(pezzo.area) * PARTE_NEL_RIQUADRO), pagina);
};

export const graficaDiElementi: GraficaDiElementi = (pagina, elementi) => {
  const scelti = new Set(elementi);
  return graficaDi(pezziDi(pagina).filter(({ elemento }) => scelti.has(elemento.n)), pagina);
};

/** Due pezzi alti uguali, sulla stessa riga e accanto: due cifre dello stesso numero, o due lettere della stessa parola. */
const isAccanto = (a: Area, b: Area, lontananza: number): boolean =>
  distanza(a, b) < lontananza && Math.abs(altezza(a) - altezza(b)) < altezza(b) * 0.25
  && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > altezza(b) * 0.7;

/** Se la grafica continua oltre i pezzi trovati: "100%" comincia come "10%". */
const continua = ({ elementi }: GraficaLetta, pagina: ElementiPagina): boolean => {
  const scelti = new Set(elementi);
  const pezzi = pezziDi(pagina).filter(pezzo => isDisegno(pezzo, pagina));
  const suoi = pezzi.filter(({ elemento }) => scelti.has(elemento.n));
  return pezzi.some(pezzo => !scelti.has(pezzo.elemento.n)
    && suoi.some(suo => Math.abs(suo.posto - pezzo.posto) <= STACCO && isAccanto(pezzo.area, suo.area, pagina.larghezza * LONTANANZA)));
};

/**
 * Dove sta in questa pagina una grafica scelta con un riquadro in un'altra: solo se è uguale in tutto, pezzo per
 * pezzo e senza niente in più. Null se non c'è, o se è cambiata anche solo una cifra.
 */
export const ritrova = (pagina: ElementiPagina, segni: readonly string[]): GraficaLetta | null => {
  const sagome = sagomeDi(segni);
  const riga = segni.find(segno => segno.startsWith(RIGA))?.slice(RIGA.length).split(/(?=[<>.])/) ?? ['.0'];
  const pezzi = pezziDi(pagina).filter(({ elemento }) => elemento.tipo !== 'foto' && (elemento.segno === null || sagome.indexOf(elemento.segno) !== -1));
  if (sagome.length === 0 || sagome.some(sagoma => !pezzi.some(({ elemento }) => elemento.segno === sagoma))) return null;
  for (let inizio = 0; inizio < pezzi.length; inizio += 1) {
    const trovati: Pezzo[] = [];
    for (let i = inizio; i < pezzi.length && trovati.length < riga.length; i += 1) {
      if (nomeNellaRiga(pezzi[i], sagome, trovati[trovati.length - 1] ?? null) === riga[trovati.length]) trovati.push(pezzi[i]);
      else if (trovati.length === 0) break;
    }
    const suo = trovati.length === riga.length ? graficaDi(trovati, pagina) : null;
    const intero = suo && graficaNelRiquadro(pagina, suo.riquadro);
    if (intero && stessiSegni(intero.segni, segni) && !continua(intero, pagina)) return intero;
  }
  return null;
};
