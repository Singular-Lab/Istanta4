import type { Request, Response } from 'express';
import type { ImmagineVolantino } from '../../../lib/sitoWeb/percorsi';
import type { AnteprimaRegia, ContenutoRegia, NegozioWeb } from '../../../lib/sitoWeb/regia/tipi';
import type {
  DatiPagina,
  ImmagineCaricata,
  ImpostazioniSito,
  IndirizziSito,
  RitocchiVolantino,
  VolantinoInElenco,
} from '../../../lib/sitoWeb/tipi';
import type { KitLetto, VolantinoLetto } from './IEdizioneWebService';
import type { AutorizzazioneOlimpo } from './IImpostazioniGdoService';

/** Un'immagine arrivata dal browser, con il passaporto dell'utente per Olimpo, chiesto solo se il file va bene. */
export interface FileImmagine {
  contenuto: Buffer;
  autorizzazione?: AutorizzazioneOlimpo;
}

/**
 * La gestione del sito web di una GDO (pagina Sito web). `idGdo` è la GDO di gdoDelSito. I corpi arrivano
 * come sono e si controllano con lib/sitoWeb/validatori.ts: non validi sono BadRequestError; una versione
 * superata è un 409; un kit, un indirizzo o un'altra voce non della GDO è un NotFoundError. La regia dei
 * volantini sta in IRegiaService.
 */
export interface ISitoWebService {
  impostazioni(idGdo: string): Promise<ImpostazioniSito>;
  /**
   * Con la data di avvio nascono gli indirizzi (AssicuraIndirizzi). Senza cliente la data è rifiutata.
   * Di urlPubblico si salva URL.origin: il validatore ammette la barra finale, il vincolo in tabella no.
   */
  salvaImpostazioni(idGdo: string, corpo: unknown, idUtente: string): Promise<ImpostazioniSito>;
  salvaStile(idGdo: string, corpo: unknown, idUtente: string): Promise<ImpostazioniSito>;
  caricaImmagine(file: FileImmagine): Promise<ImmagineCaricata>;

  indirizzi(idGdo: string): Promise<IndirizziSito>;
  salvaPercorso(idGdo: string, idIndirizzo: string, corpo: unknown): Promise<IndirizziSito>;

  volantini(idGdo: string): Promise<VolantinoInElenco[]>;
  modificaVolantino(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<VolantinoInElenco>;
  /** Sull'ultima edizione, o sui dati vivi per un kit che non è mai andato sul sito. */
  ritocchi(idGdo: string, idKit: string): Promise<RitocchiVolantino>;
  salvaRitocchi(idGdo: string, idKit: string, corpo: unknown, idUtente: string): Promise<RitocchiVolantino>;

  /** I punti vendita con insegna e area del sito, per "Chi lo vede" e per i loro QR. */
  negozi(idGdo: string): Promise<NegozioWeb[]>;
}

/*
 * Le funzioni del sito pubblico usate anche dalle pagine interne: qui la firma, accanto il file che le
 * esporta con quel nome.
 */

/** sitoPubblico/datiSito.ts, `paginaDelKit`: l'anteprima di un kit, con la regia pubblicata. */
export type PaginaDelKit = (idGdo: string, kit: KitLetto) => Promise<DatiPagina>;

/** sitoPubblico/datiSito.ts, `paginaInProva`: la pagina di un kit con una regia non salvata, in un giorno qualsiasi. */
export type PaginaInProva = (
  idGdo: string,
  kit: KitLetto,
  prova: ContenutoRegia & { giorno: string; idPuntoVendita: string | null }
) => Promise<AnteprimaRegia>;

/**
 * sitoPubblico/immagini.ts, `rispondiImmagine`: scrive la risposta, 404 compreso. Chi la chiama ha già
 * deciso che il volantino si può vedere: visibile sul sito, o con il permesso nelle anteprime. Quelle della
 * veste non vengono da Olimpo: accanto c'è `rispondiImmagineVeste`.
 */
export type RispondiImmagine = (
  req: Request, res: Response, volantino: VolantinoLetto, immagine: Exclude<ImmagineVolantino, { tipo: 'veste' }>
) => Promise<void>;

/** Un volantino con un'edizione, non ritirato e di un kit ammesso: le date dicono se e quando si vede. */
export interface CandidatoVolantino {
  idKit: string;
  dal: string;
  al: string;
  /** Il primo giorno in cui si vede: dal, meno i giorni di anticipo della promozione. */
  visibileDal: string;
  offerte: number;
  inEvidenza: boolean;
}

export interface SceltaVolantino {
  /** Quello dell'indirizzo; un volantino con dal > oggi è mostrato in anticipo. */
  principale: string | null;
  /** Gli altri visibili oggi. */
  altri: string[];
  /** Senza principale, il primo giorno del prossimo volantino. */
  prossimoDal: string | null;
}

/** sitoPubblico/sceltaVolantino.ts, `scegliVolantino`: pura, sui candidati di un solo indirizzo. */
export type ScegliVolantino = (candidati: readonly CandidatoVolantino[], oggi: string) => SceltaVolantino;

/** services/sitoWeb/indirizziWeb.ts, `assicuraIndirizzi`: crea quelli che mancano, si può ripetere. */
export type AssicuraIndirizzi = (idGdo: string) => Promise<void>;

/** services/sitoWeb/indirizziWeb.ts, `cambiaPercorso`: il percorso nuovo diventa il principale, il vecchio rimanda. */
export type CambiaPercorso = (idGdo: string, idIndirizzo: string, percorso: string) => Promise<void>;
