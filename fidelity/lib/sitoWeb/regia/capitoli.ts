import { giorniDelPeriodo } from '../../consultazione/calendarioPromo';
import { aggiungiGiorni } from '../../pianificazione/lineaDelTempo';
import { pasqua } from '../../pianificazione/ricorrenze';
import { segmentoDaNome } from '../percorsi';
import type { OffertaRitoccata } from '../tipi';
import type { FormaPagina, GraficaConosciuta, LetturaVeste } from '../veste/tipi';
import type { CapitoliDelVolantino, CapitoloDelVolantino, FormaCapitolo, FormaDellaPagina } from './tipi';

// ─── Capitoli ───────────────────────────────────────────────────────

/** Il nome di un capitolo le cui offerte non hanno un reparto. */
const SENZA_REPARTO = 'Altre offerte';
/** Fino a quante offerte un capitolo le mostra grandi. */
export const OFFERTE_IN_VETRINA = 3;

const repartoDi = ({ reparto }: OffertaRitoccata): string => reparto?.trim() || SENZA_REPARTO;

/** Il reparto con più offerte; a parità quello che viene prima nel volantino. */
function repartoPrevalente(offerte: readonly OffertaRitoccata[]): string {
  const quante = new Map<string, number>();
  offerte.forEach(offerta => quante.set(repartoDi(offerta), (quante.get(repartoDi(offerta)) ?? 0) + 1));
  let prevalente = SENZA_REPARTO;
  let massimo = 0;
  quante.forEach((numero, reparto) => {
    if (numero > massimo) [prevalente, massimo] = [reparto, numero];
  });
  return prevalente;
}

/** Un capitolo con le sue offerte, prima di avere un id e un nome. `grafica` null: si chiama come il suo reparto. */
type Gruppo = Pick<CapitoloDelVolantino, 'testata' | 'tinta' | 'pagine'> & { grafica: string | null; offerte: OffertaRitoccata[] };

/** I capitoli letti, senza offerte: la stessa testata trovata due volte è un capitolo solo. */
function gruppiLetti(letti: LetturaVeste['capitoli']): Gruppo[] {
  const gruppi: Gruppo[] = [];
  letti.forEach(({ pagine, testata, tinta }) => {
    const gia = testata && gruppi.find(({ grafica }) => grafica === testata.grafica);
    if (gia) {
      gia.pagine = [...gia.pagine, ...pagine].sort((a, b) => a - b);
      gia.tinta = gia.tinta ?? tinta;
      return;
    }
    gruppi.push({
      grafica: testata?.grafica ?? null,
      testata: testata && { ...testata.immagine, colore: testata.colore ?? null },
      tinta,
      pagine: [...pagine],
      offerte: [],
    });
  });
  return gruppi;
}

/**
 * Mette ogni offerta nel capitolo della sua prima pagina letta: la copertina non è di nessun capitolo.
 * Una pagina che la lettura non conosce continua quella prima. Le offerte che restano, solo in copertina o
 * senza pagina, vanno nel primo capitolo.
 */
function perPagine(offerte: readonly OffertaRitoccata[], letti: LetturaVeste['capitoli']): Gruppo[] {
  const gruppi = gruppiLetti(letti);
  const conPagina = (pagina: number): Gruppo | undefined => gruppi.find(({ pagine }) => pagine.indexOf(pagina) !== -1);
  const capitoloDi = ({ posizioni }: OffertaRitoccata): Gruppo | null => {
    const interne = posizioni.map(({ pagina }) => pagina).filter(pagina => pagina > 1);
    for (const pagina of interne) {
      const gruppo = conPagina(pagina);
      if (gruppo) return gruppo;
    }
    for (let pagina = (interne[0] ?? 1) - 1; pagina > 1; pagina -= 1) {
      const gruppo = conPagina(pagina);
      if (gruppo) return gruppo;
    }
    return null;
  };

  const scelti = offerte.map(capitoloDi);
  const primo = gruppi.find(gruppo => scelti.indexOf(gruppo) !== -1) ?? gruppi[0];
  // Nell'ordine del volantino, anche per quelle di copertina
  offerte.forEach((offerta, indice) => (scelti[indice] ?? primo).offerte.push(offerta));
  return gruppi.filter(gruppo => gruppo.offerte.length > 0);
}

function perReparto(offerte: readonly OffertaRitoccata[]): Gruppo[] {
  const gruppi: Gruppo[] = [];
  const delReparto = new Map<string, Gruppo>();
  offerte.forEach((offerta) => {
    const reparto = repartoDi(offerta);
    let gruppo = delReparto.get(reparto);
    if (!gruppo) {
      gruppo = { grafica: null, testata: null, tinta: null, pagine: [], offerte: [] };
      delReparto.set(reparto, gruppo);
      gruppi.push(gruppo);
    }
    gruppo.offerte.push(offerta);
  });
  gruppi.forEach((gruppo) => {
    const pagine = new Set<number>();
    gruppo.offerte.forEach(({ posizioni }) => posizioni.forEach(({ pagina }) => pagine.add(pagina)));
    gruppo.pagine = Array.from(pagine).sort((a, b) => a - b);
  });
  return gruppi;
}

/** Il testo confermato di una testata; null se nessuno l'ha ancora scritto. */
const testoConfermato = (grafica: string | null, grafiche: readonly GraficaConosciuta[]): string | null =>
  grafiche.find(({ id, confermata }) => confermata && id === grafica)?.testo?.trim() || null;

/** Le prime pagine di un volantino con testate sono della promozione e hanno offerte di ogni reparto: il prevalente non le descrive. */
const IN_PRIMO_PIANO = 'In primo piano';

export const capitoliDelVolantino: CapitoliDelVolantino = ({ offerte, lettura, grafiche, forma }) => {
  const letti = lettura?.capitoli ?? [];
  const conTestate = letti.some(({ testata }) => testata !== null);

  const numeri = new Map<string, number>();
  const idDelReparto = (reparto: string): string => {
    // Due nomi diversi possono dare lo stesso segmento: il numero li tiene separati
    const segmento = segmentoDaNome(reparto) || 'reparto';
    const numero = (numeri.get(segmento) ?? 0) + 1;
    numeri.set(segmento, numero);
    // Un gruppo di pagine ha anche offerte di altri reparti: una scelta su di lui non vale per il reparto intero
    return `r-${segmento}-${numero}${conTestate ? '-pagine' : ''}`;
  };
  const formaDi = (gruppo: Gruppo, indice: number): FormaCapitolo => {
    // Le prime pagine lette sono quelle della promozione; un reparto no, anche se è il primo
    if (conTestate && indice === 0) return forma === 'festa' ? 'tavola' : 'protagonista';
    return gruppo.offerte.length <= OFFERTE_IN_VETRINA ? 'vetrina' : 'reparto';
  };

  return (conTestate ? perPagine(offerte, letti) : perReparto(offerte)).map((gruppo, indice): CapitoloDelVolantino => {
    const reparto = repartoPrevalente(gruppo.offerte);
    const testo = testoConfermato(gruppo.grafica, grafiche);
    return {
      id: gruppo.grafica === null ? idDelReparto(reparto) : `g-${gruppo.grafica}`,
      nome: testo ?? (conTestate && indice === 0 ? IN_PRIMO_PIANO : reparto),
      nomeDaConfermare: testo === null,
      pagine: gruppo.pagine,
      testata: gruppo.testata,
      tinta: gruppo.tinta,
      offerte: gruppo.offerte.map(({ id }) => id),
      forma: formaDi(gruppo, indice),
    };
  });
};

// ─── Forma della pagina ─────────────────────────────────────────────

/** Dove una promozione mostra la sua meccanica: in tutto il volantino sarebbe una piccola parte. */
const PRIME_PAGINE = 4;
/** Un periodo più lungo contiene la festa, ma non è della festa. */
const GIORNI_DI_UNA_FESTA = 31;

/** "1+1", "3x2", "2 pezzi", "50% sul secondo"; non "Spendi punti". */
const PIU_PEZZI = /^\d+ ?[x+] ?\d+$|^\d+ pezzi$|\bsecondo\b/i;

const HA_LA_FORMA: ReadonlyArray<[FormaPagina, (offerta: OffertaRitoccata) => boolean]> = [
  ['coppia', ({ etichettaMeccanica }) => etichettaMeccanica !== null && PIU_PEZZI.test(etichettaMeccanica.trim())],
  // Uno sconto deciso è tondo; quello calcolato dai due prezzi quasi mai (-27%, -64%)
  ['percentuale', ({ sconto }) => sconto !== null && sconto > 0 && sconto % 5 === 0],
  ['sottocosto', ({ sottocosto }) => sottocosto],
];

/** Il periodo comprende la vigilia di Natale, di Capodanno o di Pasqua: la spesa della festa si fa entro quel giorno. */
function isPeriodoDiFesta(periodo: { dal: string; al: string }): boolean {
  if (giorniDelPeriodo(periodo) > GIORNI_DI_UNA_FESTA) return false;
  return [periodo.dal, periodo.al]
    .map(giorno => Number(giorno.slice(0, 4)))
    .some(anno => [`${anno}-12-24`, `${anno}-12-31`, aggiungiGiorni(pasqua(anno), -1)].some(vigilia => vigilia >= periodo.dal && vigilia <= periodo.al));
}

/**
 * La meccanica di più della metà delle offerte delle prime pagine; senza, il calendario. Due meccaniche con
 * lo stesso numero di offerte sono un dubbio, non una festa.
 */
export const formaDellaPagina: FormaDellaPagina = (offerte, periodo) => {
  const prime = offerte.filter(({ posizioni }) => posizioni.some(({ pagina }) => pagina <= PRIME_PAGINE));
  const [prima, seconda] = HA_LA_FORMA
    .map(([forma, vale]) => ({ forma, quante: prime.filter(vale).length }))
    .filter(({ quante }) => quante * 2 > prime.length)
    .sort((a, b) => b.quante - a.quante);
  if (prima) return seconda?.quante === prima.quante ? 'grande' : prima.forma;
  return isPeriodoDiFesta(periodo) ? 'festa' : 'grande';
};
