import { randomUUID } from 'node:crypto';
import type { GeometriaPagina } from '../../../../../lib/insightVolantino/tipi';
import { leggiCapitoli } from '../../../../../lib/sitoWeb/veste/capitoli';
import { leggiFondo } from '../../../../../lib/sitoWeb/veste/fondo';
import { riconosci, sagomeDi, segniInComune } from '../../../../../lib/sitoWeb/veste/riconosci';
import { leggiTitolo, ritrova } from '../../../../../lib/sitoWeb/veste/titolo';
import {
  QUOTA_RICONOSCIMENTO,
  type CapitoloLetto,
  type ElementiPagina,
  type GraficaConosciuta,
  type ImmagineVeste,
  type LarghezzaEstratto,
  type LetturaVeste,
  type PaginaDaLeggere,
} from '../../../../../lib/sitoWeb/veste/tipi';
import { ErroreRispostaOlimpo } from '../../../http/olimpo';
import { attesaDiOlimpo, elementiPagina, estrattoPagina, isPaginaNonLeggibile, type EstrattoVeste } from '../../../http/olimpoVeste';
import { log } from '../../../logger';
import type { LetturaDaSalvare, NuovaGrafica } from '../../../repositories/VesteWebRepository';

/**
 * Dal PDF di un volantino alla sua veste: chiede a Olimpo una pagina alla volta e lascia le scelte alle
 * funzioni pure di lib/sitoWeb/veste. Non scrive niente: chi chiama salva tutto insieme.
 *
 * Senza la copertina il volantino non si legge. Il resto si puo' perdere: una pagina interna resta senza
 * testata, un'immagine che non si estrae manca. Un intoppo passeggero pero' ferma la lettura, che si rifa'
 * intera piu' tardi; solo all'ultimo tentativo si va avanti senza. Se e' Olimpo a non poter lavorare
 * (attesaDiOlimpo) si rimanda sempre.
 */

/** La lettura si ferma senza un esito: il processo si chiude, o il volantino e' cambiato nel frattempo. */
export class LetturaFermata extends Error {}

interface VolantinoDaLeggere {
  idKit: string;
  /** L'id del PDF in Olimpo. */
  idPdf: string;
  /** Una per pagina, da ContenutoEdizione.proporzioni. */
  proporzioni: readonly number[];
  /** I riquadri delle offerte per numero di pagina. */
  box: ReadonlyMap<number, GeometriaPagina[]>;
}

export interface Conduzione {
  grafiche: readonly GraficaConosciuta[];
  /** Prima di ogni chiamata a Olimpo: rinnova la presa, o lancia LetturaFermata. */
  avanti: () => Promise<void>;
  ultimoTentativo: boolean;
  ferma?: AbortSignal;
}

/** Riprovare non cambia niente: la pagina non c'e' o non si legge. */
const isDefinitivo = (errore: unknown): boolean =>
  isPaginaNonLeggibile(errore) || (errore instanceof ErroreRispostaOlimpo && [400, 404].includes(errore.status));

const soloMisure = ({ impronta, larghezza, altezza }: ImmagineVeste): ImmagineVeste => ({ impronta, larghezza, altezza });

const isTitoloConfermato = ({ ruolo, confermata }: GraficaConosciuta): boolean => ruolo === 'titolo' && confermata;

/** Se fra questi segni, di una copertina, ci sono quasi tutti quelli di un titolo confermato: solo allora vale la pena guardarla. */
export const puoAvereUnTitolo = (segni: readonly string[], grafiche: readonly GraficaConosciuta[]): boolean => {
  const inCopertina = new Set(segni);
  return grafiche.filter(isTitoloConfermato).some(grafica => {
    const sagome = sagomeDi(grafica.segni);
    return sagome.length > 0 && segniInComune(sagome, inCopertina).length >= sagome.length * QUOTA_RICONOSCIMENTO;
  });
};

/**
 * Il titolo della copertina, se e' uno di quelli confermati; null se non se ne riconosce nessuno. Della grafica
 * confermata valgono l'id e il testo: il disegno e' quello letto in questo PDF. Solo un titolo che il lettore non
 * ha trovato da se', perche' scelto con un riquadro, prende l'immagine salvata: qui deve essere uguale in tutto.
 */
export function titoloConosciuto(copertina: ElementiPagina, letto: LetturaVeste['titolo'], grafiche: readonly GraficaConosciuta[]): LetturaVeste['titolo'] {
  const confermati = grafiche.filter(isTitoloConfermato);
  const conosciuto = letto && riconosci(letto.segni, confermati, 'titolo');
  if (conosciuto) return { ...letto, dubbi: [], grafica: conosciuto.id };
  for (const { id, segni, immagine } of confermati) {
    const uguale = immagine && ritrova(copertina, segni);
    if (uguale) return { ...uguale, dubbi: [], immagine, grafica: id };
  }
  return null;
}

export async function leggiVolantino({ idKit, idPdf, proporzioni, box }: VolantinoDaLeggere, { grafiche, avanti, ultimoTentativo, ferma }: Conduzione): Promise<LetturaDaSalvare> {
  const nuoveImmagini = new Map<string, EstrattoVeste>();
  const nuoveGrafiche: NuovaGrafica[] = [];
  const pagina = (numero: number) => ({ idPdf, pagina: numero, proporzione: proporzioni[numero - 1] });
  const boxDi = (numero: number): GeometriaPagina[] => box.get(numero) ?? [];

  /** Null se si va avanti senza. */
  const seSiPuo = async <T>(cosa: string, chiama: () => Promise<T>): Promise<T | null> => {
    await avanti();
    try {
      return await chiama();
    } catch (errore) {
      if (ferma?.aborted || attesaDiOlimpo(errore) !== null || (!isDefinitivo(errore) && !ultimoTentativo)) throw errore;
      log.warn(`Veste del sito: ${cosa} non si legge, il volantino vale lo stesso`, { idKit, motivo: String(errore) });
      return null;
    }
  };

  const estrai = async (cosa: string, numero: number, elementi: readonly number[], larghezza: LarghezzaEstratto): Promise<ImmagineVeste | null> => {
    const estratto = await seSiPuo(cosa, () => estrattoPagina(pagina(numero), elementi, larghezza, ferma));
    if (!estratto) return null;
    nuoveImmagini.set(estratto.impronta, estratto);
    return soloMisure(estratto);
  };

  const leggiInterne = async (copertina: ElementiPagina): Promise<PaginaDaLeggere[]> => {
    const pagine: PaginaDaLeggere[] = [];
    for (let numero = 2; numero <= proporzioni.length; numero += 1) {
      const elementi = await seSiPuo(`la pagina ${numero}`, () => elementiPagina(pagina(numero), ferma));
      // Senza elementi la pagina continua il capitolo di prima
      pagine.push({ pagina: numero, elementi: elementi ?? { ...copertina, elementi: [] }, box: boxDi(numero) });
    }
    return pagine;
  };

  const leggiTitoloDi = async (copertina: ElementiPagina): Promise<LetturaVeste['titolo']> => {
    const servizio = grafiche.filter(({ ruolo, confermata }) => ruolo === 'servizio' && confermata);
    const letto = leggiTitolo(copertina, { box: boxDi(1), servizio });
    const immagine = letto && await estrai('il titolo', 1, letto.elementi, 1200);
    const titolo = letto && immagine && { ...letto, immagine, grafica: null };
    return titoloConosciuto(copertina, titolo, grafiche) ?? titolo;
  };

  /**
   * Le testate gia' viste che in questo volantino nessun capitolo ha ancora. Due capitoli non prendono mai la
   * stessa: il sito li unirebbe, e "Sconti" puo' essere il nome sia di quello al 40% sia di quello al 50%.
   */
  const testate = new Set(grafiche.filter(({ ruolo }) => ruolo === 'testata'));
  const leggiTestata = async (testata: CapitoloLetto['testata']): Promise<LetturaVeste['capitoli'][number]['testata']> => {
    if (!testata) return null;
    const immagine = await estrai(`la testata di pagina ${testata.pagina}`, testata.pagina, testata.elementi, 600);
    if (!immagine) return null;
    const vista = riconosci(testata.segni, [...testate], 'testata');
    if (vista) {
      testate.delete(vista);
      return { ...testata, grafica: vista.id, immagine };
    }
    const id = randomUUID();
    nuoveGrafiche.push({ id, ruolo: 'testata', segni: testata.segni, testo: null, improntaImmagine: immagine.impronta, confermataDa: null });
    return { ...testata, grafica: id, immagine };
  };

  await avanti();
  const copertina = await elementiPagina(pagina(1), ferma);
  const interne = await leggiInterne(copertina);

  const titolo = await leggiTitoloDi(copertina);
  const { scena, ...fondo } = leggiFondo(copertina, { box: boxDi(1), titolo });
  const immagineScena = scena === null ? null : await estrai('la foto di fondo', 1, [scena], 1200);
  const capitoli: LetturaVeste['capitoli'] = [];
  for (const { testata, ...capitolo } of leggiCapitoli(interne, copertina)) capitoli.push({ ...capitolo, testata: await leggiTestata(testata) });

  return {
    lettura: { titolo, fondo: { ...fondo, scena: immagineScena }, capitoli },
    copertina,
    nuoveImmagini: [...nuoveImmagini.values()],
    nuoveGrafiche,
  };
}
