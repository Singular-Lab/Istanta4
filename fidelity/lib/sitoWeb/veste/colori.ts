import { superficie, superficieComune, type Area, type Gruppo, type Pezzo } from './area';
import { BIANCO, contrasto } from './contrasto';
import type { ElementoPagina } from './tipi';

/** Sotto, due colori sono quasi lo stesso: una scritta non si leggerebbe, una tinta sul bianco non si vede. */
const CONTRASTO_VISIBILE = 1.3;

export const isQuasiBianco = (colore: string): boolean => contrasto(colore, BIANCO) < CONTRASTO_VISIBILE;

/** Il colore di un elemento; di una sfumatura la fermata più lontana dal bianco, che le dà il carattere. */
export const coloreDi = ({ colore, sfumatura }: Pick<ElementoPagina, 'colore' | 'sfumatura'>): string | null =>
  colore ?? (sfumatura === null ? null : sfumatura.fermate
    .map(fermata => fermata.colore)
    .reduce((forte, altro) => (contrasto(altro, BIANCO) > contrasto(forte, BIANCO) ? altro : forte)));

/** Il colore con più superficie, con quanta ne ha e quanta parte è di quella di tutti i colori. */
export const colorePrevalente = (pezzi: readonly Pezzo[]): { colore: string; superficie: number; quota: number } | null => {
  const superfici = new Map<string, number>();
  let totale = 0;
  for (const { elemento, area } of pezzi) {
    const colore = coloreDi(elemento);
    if (colore === null) continue;
    superfici.set(colore, (superfici.get(colore) ?? 0) + superficie(area));
    totale += superficie(area);
  }
  const [primo] = Array.from(superfici).sort((a, b) => b[1] - a[1]);
  return primo ? { colore: primo[0], superficie: primo[1], quota: primo[1] / totale } : null;
};

/** Un rettangolo ha pochi tratti; una cornice intorno alla pagina ne ha di più, e il suo riquadro copre anche il vuoto. */
const TRATTI_DI_UN_RETTANGOLO = 4;

/**
 * Un elemento che fa da fondo. Olimpo dà un colore solo alle foto grandi; le ombre dei prodotti, anche a tutta
 * pagina, non ce l'hanno. Niente cornici, e niente rettangoli neri senza tratti, che sono l'ombra di una maschera.
 */
const isFondo = ({ tipo, tratti, colore, sfumatura, opacita, riquadro }: ElementoPagina): boolean => {
  if (tipo === 'testo' || opacita < 0.9 || (colore === null && sfumatura === null)) return false;
  if (tipo === 'foto' || sfumatura !== null) return true;
  const cornice = tratti > TRATTI_DI_UN_RETTANGOLO && riquadro.w > 0.95 && riquadro.h > 0.8;
  return !cornice && !(tratti === 0 && colore === '#000000');
};

/**
 * Lo strato visibile dietro una grafica: il più alto, fra quelli disegnati prima del suo ultimo pezzo e non
 * suoi, che la copre e su cui il suo colore si distingue. Null: nessuno, o non si sa.
 */
export const stratoDietro = (pezzi: readonly Pezzo[], { area, elementi, colore }: { area: Area; elementi: readonly number[]; colore: string | null }): Pezzo | null => {
  const suoi = new Set(elementi);
  const ultimo = elementi[elementi.length - 1];
  const copre = ({ elemento, area: sotto }: Pezzo): boolean => elemento.n <= ultimo && !suoi.has(elemento.n) && isFondo(elemento)
    && superficieComune(sotto, area) >= superficie(area) * 0.9
    && (colore === null || contrasto(coloreDi(elemento) as string, colore) >= CONTRASTO_VISIBILE);
  return pezzi.reduce<Pezzo | null>((alto, pezzo) => (copre(pezzo) ? pezzo : alto), null);
};

/** Due tinte di pari luminosità si distinguono lo stesso; questa è la distanza fra i canali rosso, verde e blu. */
const DISTANZA_VISIBILE = 60;

const siDistinguono = (a: string, b: string): boolean => contrasto(a, b) >= CONTRASTO_VISIBILE
  || Math.sqrt([1, 3, 5].reduce((somma, i) => somma + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0)) >= DISTANZA_VISIBILE;

/**
 * Se una grafica è un motivo del fondo: del suo colore, o quasi, è tutto ciò che ha dietro, dal rettangolo più alto
 * che la copre in su. Senza un rettangolo, o con una foto, che ha tanti colori, non si può dire.
 */
export const isTonoSuTono = (pagina: readonly Pezzo[], { area, pezzi, a: ultimo }: Gruppo, colore: string): boolean => {
  const suoi = new Set(pezzi.map(({ posto }) => posto));
  const dietro = pagina.slice(0, ultimo).filter(({ elemento, area: sotto, posto }) => superficieComune(sotto, area) >= superficie(area) * 0.9
    && !suoi.has(posto) && elemento.tipo !== 'testo' && elemento.opacita >= 0.9);
  const isRettangolo = ({ elemento }: Pezzo): boolean => isFondo(elemento) && !elemento.ritagliato && elemento.tratti <= TRATTI_DI_UN_RETTANGOLO;
  const visibili = dietro.slice(dietro.reduce((alto, pezzo, i) => (isRettangolo(pezzo) ? i : alto), dietro.length));
  return visibili.length > 0 && visibili.every(({ elemento: { tipo, colore: tinta, sfumatura } }) => {
    const tinte = sfumatura === null ? [tinta] : sfumatura.fermate.map(fermata => fermata.colore);
    return tipo !== 'foto' && tinte.every(suo => suo !== null && !siDistinguono(suo, colore));
  });
};

/** Il colore dei fondi di una pagina che si vedono; null se è quasi bianco o se nessuno occupa almeno un quinto della pagina. */
export const coloreDellaPagina = (pezzi: readonly Pezzo[], superficiePagina: number): string | null => {
  const fondi = pezzi.filter(({ elemento, area }) => isFondo(elemento) && superficie(area) > superficiePagina * 0.1);
  const siVede = ({ area }: Pezzo, i: number): boolean => !fondi.slice(i + 1).some(sopra => superficieComune(sopra.area, area) > superficie(area) * 0.9);
  const prevalente = colorePrevalente(fondi.filter((fondo, i) => siVede(fondo, i) && !isQuasiBianco(coloreDi(fondo.elemento) as string)));
  return prevalente && prevalente.superficie > superficiePagina * 0.2 ? prevalente.colore : null;
};
