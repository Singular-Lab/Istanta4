import { aggiungiGiorni } from '../../../lib/pianificazione/lineaDelTempo';
import { validitaOfferta } from '../../../lib/sitoWeb/offerte';
import { percorsoImmaginePagina, percorsoImmagineVeste } from '../../../lib/sitoWeb/percorsi';
import { capitoliDelVolantino, formaDellaPagina } from '../../../lib/sitoWeb/regia/capitoli';
import { componiPagina, immaginiVisibili, offerteDellaPagina, offerteInApertura, regiaDellArea } from '../../../lib/sitoWeb/regia/regia';
import {
  type BlocchiFissi, BLOCCHI_PREDEFINITI, type CapitoloDelVolantino, type ContestoVisita, type OrfanoRegia, type Regia, REGIA_VUOTA,
  type VesteScelta, type VoceRegia,
} from '../../../lib/sitoWeb/regia/tipi';
import { componiVeste } from '../../../lib/sitoWeb/regia/veste';
import { isRiservato } from '../../../lib/sitoWeb/regia/visibilita';
import type {
  DatiPagina, ImmagineCaricata, ImmaginePagina, OffertaRitoccata, PaginaVolantino, SezionePagina, StileSito, VestePagina,
} from '../../../lib/sitoWeb/tipi';
import type { FormaPagina, GraficaConosciuta, ImmagineVeste } from '../../../lib/sitoWeb/veste/tipi';
import type { VolantinoLetto } from '../interfaces/IEdizioneWebService';
import { log } from '../logger';
import type { VesteLetta } from '../repositories/SitoPubblicoRepository';

/**
 * Un volantino con la sua veste e la sua regia, per chi lo guarda: funzioni pure, usate dalle pagine e dai
 * controlli sulle immagini, cosi' un'immagine risponde solo a chi la vede nella pagina.
 *
 * Una lettura o una regia scritta male non ferma il sito: si torna all'aspetto dell'insegna e lo dice il log.
 */

/** Un volantino da mostrare. `offerte` ha gia' i ritocchi: le nascoste non ci sono piu'. */
export interface VolantinoPronto {
  idKit: string;
  idCanale: string;
  idArea: string;
  nome: string;
  href: string;
  dal: string;
  al: string;
  letto: VolantinoLetto;
  offerte: OffertaRitoccata[];
  regia: Regia;
  letta: VesteLetta | null;
  /** Almeno quelle citate dalla lettura e dalla regia. */
  grafiche: GraficaConosciuta[];
}

/** Come si scrivono gli indirizzi: quelli pubblici, o quelli che nelle anteprime chiedono la sessione. */
export interface Indirizzi {
  anteprima: boolean;
  /** Il logo o la firma. */
  srcInsegna: (immagine: ImmagineCaricata) => string;
  /** `idPuntoVendita`: solo se la pagina ha contenuti riservati, cosi' le altre usano le stesse immagini dell'area. */
  srcBlocco: (immagine: ImmagineCaricata, idKit: string, idPuntoVendita: string | null) => string;
  baseImmagini: (idKit: string, improntaPdf: string, idPuntoVendita: string | null) => string;
}

/** Chi guarda e quando. */
export interface Visitatore {
  oggi: string;
  idPuntoVendita: string | null;
}

export interface Visita extends Visitatore {
  fissi: BlocchiFissi;
  stile: StileSito;
  indirizzi: Indirizzi;
}

/** Il giorno per le date delle offerte: oggi, riportato dentro il periodo del volantino. */
export const giornoDelVolantino = (oggi: string, { dal, al }: Pick<VolantinoPronto, 'dal' | 'al'>): string =>
  (oggi < dal ? dal : oggi > al ? al : oggi);

// ─── Ripiego ────────────────────────────────────────────────────────

/**
 * Prima tutto; se non riesce, senza la lettura del PDF; se non riesce ancora, senza la regia. Allora non si sa
 * che cosa nascondeva: restano la copertina e il volantino da sfogliare, senza offerte.
 */
function conRipiego<T>(volantino: VolantinoPronto, calcola: (volantino: VolantinoPronto, regiaLetta: boolean) => T): T {
  const { idKit } = volantino;
  const senzaVeste: VolantinoPronto = { ...volantino, letta: null, grafiche: [] };
  try {
    return calcola(volantino, true);
  } catch (errore) {
    log.error('Sito delle offerte: veste non applicata, resta l\'aspetto dell\'insegna', errore, { idKit });
  }
  try {
    return calcola(senzaVeste, true);
  } catch (errore) {
    log.error('Sito delle offerte: regia non applicata, restano la copertina e il volantino da sfogliare', errore, { idKit });
  }
  return calcola({ ...senzaVeste, regia: REGIA_VUOTA, offerte: [] }, false);
}

// ─── La pagina ──────────────────────────────────────────────────────

interface Composto {
  scelta: VesteScelta;
  forma: FormaPagina;
  capitoli: CapitoloDelVolantino[];
  contesto: ContestoVisita;
}

/** I capitoli si fanno con tutte le offerte, anche fuori dalle loro date: i loro id non cambiano da un giorno all'altro. */
function componi({ idCanale, idArea, dal, al, offerte, regia, letta, grafiche }: VolantinoPronto, { oggi, idPuntoVendita }: Visitatore): Composto {
  const giorno = giornoDelVolantino(oggi, { dal, al });
  const scelta = regiaDellArea(regia, idArea);
  const forma = scelta.forma ?? formaDellaPagina(offerte.filter(offerta => validitaOfferta(offerta, giorno) === 'valida'), { dal, al });
  return {
    scelta,
    forma,
    capitoli: capitoliDelVolantino({ offerte, lettura: letta?.lettura ?? null, grafiche, forma }),
    contesto: { oggi, giorno, idCanale, idArea, idPuntoVendita },
  };
}

const haRiservati = ({ capitoli, blocchi }: Regia, fissi: BlocchiFissi): boolean =>
  [...Object.values(capitoli), ...blocchi, ...fissi.blocchi.map(({ blocco }) => blocco)].some(({ visibilita }) => isRiservato(visibilita));

/** Pixel dichiarati per la copertina: contano le proporzioni, la larghezza vera la da' la pagina. */
const LARGHEZZA_COPERTINA = 1200;

/** La prima pagina stampata; null senza le sue misure. */
const copertinaDi = (base: string, [proporzione]: readonly number[]): ImmaginePagina | null =>
  (proporzione > 0
    ? { src: percorsoImmaginePagina(base, 1, 'normale'), larghezza: LARGHEZZA_COPERTINA, altezza: Math.round(LARGHEZZA_COPERTINA / proporzione) }
    : null);

export interface Allestito {
  veste: VestePagina;
  /** C'e' una lettura del PDF: la scheda del volantino puo' mostrare il suo titolo. */
  conLettura: boolean;
  sezioni: SezionePagina[];
  voci: VoceRegia[];
  orfani: OrfanoRegia[];
  /** Quelle che questo visitatore puo' vedere: nessun'altra deve arrivare al browser. */
  offerte: OffertaRitoccata[];
  /** Per id, l'ultimo giorno delle offerte che la regia toglie prima della fine del volantino. */
  ultimiGiorni: ReadonlyMap<string, string>;
  baseImmagini: string;
}

/** Senza le sezioni di un tipo che non ha niente da mostrare. */
export const senzaSezioni = <T extends Pick<Allestito, 'sezioni' | 'voci'>>(allestito: T, tipo: SezionePagina['tipo']): T => {
  const tolte = new Set(allestito.sezioni.filter(sezione => sezione.tipo === tipo).map(({ id }) => id));
  return {
    ...allestito,
    sezioni: allestito.sezioni.filter(({ id }) => !tolte.has(id)),
    voci: allestito.voci.map(voce => (tolte.has(voce.id) ? { ...voce, nonSiVede: 'vuoto' } : voce)),
  };
};

/**
 * Fino a quando le offerte di oggi restano sul sito senza interruzioni, solo per quelle che finiscono prima del
 * volantino. Le regole della regia sono tante (date, ricorrenze, offerte passate a un altro capitolo): si chiede a
 * lei, giorno per giorno, e solo se una scelta dipende dal giorno.
 */
function ultimiGiorni({ regia, offerte, dal, al }: VolantinoPronto, { capitoli, contesto }: Composto, visibili: readonly OffertaRitoccata[]): Map<string, string> {
  const ultimi = new Map<string, string>();
  const dipendeDalGiorno = Object.values(regia.capitoli)
    .some(({ visibilita }) => visibilita.al !== null || visibilita.ricorrenza !== null || visibilita.seOfferte !== null);
  if (!dipendeDalGiorno) return ultimi;

  let restano = visibili.map(({ id }) => id);
  for (let giorno = contesto.oggi; giorno < al && restano.length > 0; giorno = aggiungiGiorni(giorno, 1)) {
    const domani = aggiungiGiorni(giorno, 1);
    const diDomani = new Set(offerteDellaPagina({
      capitoli, regia, offerte, contesto: { ...contesto, oggi: domani, giorno: giornoDelVolantino(domani, { dal, al }) },
    }).map(({ id }) => id));
    restano.filter(id => !diDomani.has(id)).forEach(id => ultimi.set(id, giorno));
    restano = restano.filter(id => diDomani.has(id));
  }
  return ultimi;
}

export const allestisci = (volantino: VolantinoPronto, { fissi, stile, indirizzi, ...visitatore }: Visita): Allestito =>
  conRipiego(volantino, (usato, regiaLetta) => {
    const { idKit, letto: { contenuto: { improntaPdf, proporzioni } }, offerte, regia, letta, grafiche } = usato;
    const blocchiFissi = regiaLetta ? fissi : BLOCCHI_PREDEFINITI;
    const composto = componi(usato, visitatore);
    const { scelta, forma, capitoli, contesto } = composto;

    const idPuntoVendita = haRiservati(regia, blocchiFissi) ? visitatore.idPuntoVendita : null;
    const baseImmagini = indirizzi.baseImmagini(idKit, improntaPdf, idPuntoVendita);
    const srcVeste = ({ impronta }: ImmagineVeste): string => percorsoImmagineVeste(baseImmagini, impronta);
    const { sezioni, voci, orfani, riservate } = componiPagina({
      capitoli, regia, fissi: blocchiFissi, offerte, contesto, srcVeste, srcImmagine: immagine => indirizzi.srcBlocco(immagine, idKit, idPuntoVendita),
    });
    const nonVisibili = new Set(riservate);
    const visibili = offerte.filter(({ id }) => !nonVisibili.has(id));
    const veste = componiVeste({
      scelta, letta, grafiche, forma, stile, srcVeste, copertina: copertinaDi(baseImmagini, proporzioni), offerte: offerteInApertura(visibili, contesto.giorno),
    });
    const allestito = {
      veste, conLettura: letta !== null, sezioni, voci, orfani, offerte: visibili, ultimiGiorni: ultimiGiorni(usato, composto, visibili), baseImmagini,
    };
    return proporzioni.length > 0 ? allestito : senzaSezioni(allestito, 'sfogliabile');
  });

/** La pagina quando non si riesce a disegnare intera: l'insegna, la copertina e il volantino da sfogliare. */
export const paginaEssenziale = (dati: DatiPagina & PaginaVolantino): DatiPagina => {
  const { cornice: { stile }, volantino: { proporzioni, baseImmagini } } = dati;
  return {
    ...dati,
    veste: componiVeste({
      scelta: { titolo: null, fondo: null, forma: null }, letta: null, grafiche: [], forma: 'grande', stile,
      copertina: copertinaDi(baseImmagini, proporzioni), offerte: [], srcVeste: () => '',
    }),
    negozi: [],
    offerte: [],
    sezioni: proporzioni.length > 0
      ? BLOCCHI_PREDEFINITI.blocchi.flatMap(({ blocco: { id, titolo, tipo } }) => (tipo === 'sfogliabile' ? [{ id, titolo, tipo }] : []))
      : [],
    altri: [],
  };
};

// ─── Le immagini ────────────────────────────────────────────────────

/** Le offerte che questo visitatore puo' vedere, per il loro box stampato. */
export const offertePerVisitatore = (volantino: VolantinoPronto, visitatore: Visitatore): OffertaRitoccata[] =>
  conRipiego(volantino, usato => offerteDellaPagina({ ...componi(usato, visitatore), regia: usato.regia, offerte: usato.offerte }));

/** Le immagini caricate nei blocchi che questo visitatore puo' vedere. */
export const immaginiDeiBlocchi = (volantino: VolantinoPronto, visitatore: Visitatore, fissi: BlocchiFissi): ImmagineCaricata[] =>
  conRipiego(volantino, (usato, regiaLetta) => (regiaLetta
    ? immaginiVisibili({ ...componi(usato, visitatore), regia: usato.regia, fissi, offerte: usato.offerte })
    : []));

/** Le impronte delle immagini della veste che la pagina di questo visitatore usa: si raccolgono mentre ne chiede l'indirizzo. */
export const immaginiDellaVeste = (volantino: VolantinoPronto, visitatore: Visitatore): ReadonlySet<string> =>
  conRipiego(volantino, (usato) => {
    const { offerte, regia, letta, grafiche } = usato;
    const { scelta, forma, capitoli, contesto } = componi(usato, visitatore);
    const usate = new Set<string>();
    const srcVeste = ({ impronta }: ImmagineVeste): string => {
      usate.add(impronta);
      return '';
    };
    componiVeste({ scelta, letta, grafiche, forma, stile: { marchio: '#000000', accento: '#000000' }, copertina: null, offerte: [], srcVeste });
    componiPagina({ capitoli, regia, fissi: BLOCCHI_PREDEFINITI, offerte, contesto, srcImmagine: () => '', srcVeste });
    return usate;
  });
