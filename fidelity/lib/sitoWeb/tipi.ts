import type { GeometriaPagina } from '../insightVolantino/tipi';
import type { FormaCapitolo } from './regia/tipi';
import type { FormaPagina, Sfumatura } from './veste/tipi';

/**
 * Contratto del sito web delle offerte, condiviso fra server, sito e pagine interne. I percorsi e le
 * rotte, con permessi, corpi e risposte, stanno in percorsi.ts; i validatori dei corpi in validatori.ts.
 * La veste letta dal volantino sta in veste/tipi.ts, le scelte della GDO sopra la veste in regia/tipi.ts.
 *
 * - Un giorno è una data AAAA-MM-GG del calendario di Roma, estremi compresi. Un istante è ISO 8601.
 * - Quello che arriva al browser del cliente è DatiPagina: nessun codice, EAN, chiave di prodotto, titolo
 *   tecnico o guid del PDF. Ciò che non deve uscire sta in PrivatoEdizione (server) e in ChiaviOfferte.
 * - I tipi di funzione (ComponiPagina, ApplicaRitocchi...) sono le firme delle funzioni pure degli
 *   altri file di questa cartella: chi le scrive le annota con questi tipi, chi le usa le importa da lì.
 */

// ─── Offerte ed edizione ────────────────────────────────────────────

export type UnitaPrezzo = 'pezzo' | 'kg' | 'etto';

/** Dove l'offerta è stampata. */
export interface PosizioneOfferta {
  /** Pagina del PDF, da 1. */
  pagina: number;
  /** Il box, tagliato al bordo della pagina; null se la geometria manca o è fuori pagina. */
  riquadro: GeometriaPagina | null;
}

/** Un'offerta come è stampata. I campi con lo stesso nome di BoxInsight hanno lo stesso significato. */
export interface OffertaPubblica {
  /** Id pubblico, unico nell'edizione e uguale nelle edizioni dello stesso prodotto (isIdOfferta in percorsi.ts). */
  id: string;
  nome: string;
  marca: string | null;
  tipo: string | null;
  formato: string | null;
  /** Le diciture stampate accanto al prezzo, una per riga; vuoto se la descrizione non ha stili riconosciuti. */
  condizioni: string[];
  /** Null quando il box non stampa un prezzo o quando prezzoIncerto. */
  prezzo: number | null;
  /**
   * Il prezzo non si può scrivere senza rischiare di sbagliarlo (illeggibile, N x M, secondo pezzo, 1+1,
   * sola percentuale): prezzo e barrato sono null e la scheda mostra il box stampato.
   */
  prezzoIncerto: boolean;
  barrato: number | null;
  /** L'unità di prezzo e barrato: si scrive sempre accanto all'importo. */
  unita: UnitaPrezzo;
  /** Come è stampato. */
  prezzoAlKg: string | null;
  /** Sconto stampato in % (0-100). */
  sconto: number | null;
  /** Punti o bollini, come sono stampati. */
  punti: string | null;
  sottocosto: boolean;
  /** Il prezzo vale solo con la carta. */
  conCarta: boolean;
  /** L'etichetta della libreria agenzia per una meccanica che il prezzo da solo non dice ("2x1", "50% sul secondo"). */
  etichettaMeccanica: string | null;
  /** Nome del reparto per il marketing. */
  reparto: string | null;
  /** Le date proprie, solo se diverse dall'arco complessivo del kit; null: vale la data della promozione. */
  dal: string | null;
  al: string | null;
  /** Nell'ordine delle pagine: più d'una quando lo stesso prodotto allo stesso prezzo è stampato più volte. */
  posizioni: PosizioneOfferta[];
  /** Guid delle foto in Olimpo (percorsoFoto). */
  foto: string[];
  /** Almeno una posizione ha il riquadro: il box stampato si può mostrare (percorsoRitaglio). */
  haRitaglio: boolean;
}

/** Il formato del contenuto salvato: si alza quando la forma cambia e le edizioni vecchie vanno adattate. */
export const FORMATO_CONTENUTO = 1;

/** La parte pubblica di un'edizione (edizioni_web.contenuto): non cambia più dopo la creazione. */
export interface ContenutoEdizione {
  formato: number;
  /** I nomi dell'insegna e dell'area al momento della creazione. */
  insegna: string;
  area: string;
  /** 16 cifre esadecimali ricavate dall'id del PDF: sta negli indirizzi delle immagini al posto del guid. */
  improntaPdf: string;
  /** Larghezza/altezza di ogni pagina del PDF: il numero di pagine è la lunghezza. */
  proporzioni: number[];
  /** Nell'ordine del volantino: pagina, poi posizione. */
  offerte: OffertaPubblica[];
}

/**
 * Per id dell'offerta, le chiavi dei prodotti del suo box, la principale per prima (chiaveProdotto degli
 * insight). Vuoto per un'offerta senza codice né testi, che non accetta ritocchi. Mai al sito.
 */
export type ChiaviOfferte = Record<string, string[]>;

export type OrigineEdizione = 'pubblicazione' | 'aggiornamento';

export type ValiditaOfferta = 'valida' | 'futura' | 'terminata';
/** offerte.ts, `validitaOfferta`: guarda solo le date proprie; senza, l'offerta è valida. `giorno` è PaginaVolantino.giorno. */
export type CalcolaValidita = (offerta: Pick<OffertaPubblica, 'dal' | 'al'>, giorno: string) => ValiditaOfferta;

// ─── Semaforo ───────────────────────────────────────────────────────

/** Cosa impedisce all'edizione di nascere, con il testo per l'operatore. */
export const ETICHETTA_IMPEDIMENTO = {
  'nessun-box': 'Il volantino non ha offerte',
  'nessun-pdf': 'Manca il PDF del volantino',
  'altra-gdo': 'Area o canale non sono della stessa GDO',
} as const;
export type Impedimento = keyof typeof ETICHETTA_IMPEDIMENTO;

/** Cosa conviene controllare: il volantino va sul sito lo stesso. */
export const ETICHETTA_SEGNALE = {
  'prezzo-illeggibile': 'Prezzo illeggibile: esce il box stampato',
  'riquadro-assente': 'Box senza posizione nella pagina',
  'barrato-non-maggiore': 'Prezzo barrato non maggiore del prezzo',
  'sconto-diverso': 'Sconto stampato diverso da quello calcolato',
  'ean-errato': 'EAN con una cifra errata',
  'foto-mancante': 'Foto mancante',
} as const;
export type Segnale = keyof typeof ETICHETTA_SEGNALE;

/** `esempi`: le prime offerte da guardare, "Pasta di prova (pagina 3)". */
export type Semaforo =
  | { colore: 'rosso'; impedimenti: Impedimento[] }
  | { colore: 'giallo'; segnali: Array<{ tipo: Segnale; quanti: number; esempi: string[] }> }
  | { colore: 'verde' };

// ─── Confronto e aggiornamento ──────────────────────────────────────

export interface Confronto {
  /** Null alla prima edizione: tutte le offerte sono aggiunte. */
  paginePrima: number | null;
  pagineDopo: number;
  /** Il PDF è un altro: le pagine possono essere cambiate anche se le offerte sono uguali. */
  pdfCambiato: boolean;
  aggiunte: OffertaPubblica[];
  tolte: OffertaPubblica[];
  /** Stesso id; `campi` sono quelli diversi. */
  cambiate: Array<{ prima: OffertaPubblica; dopo: OffertaPubblica; campi: Array<keyof OffertaPubblica> }>;
}
/** confronto.ts, `confrontaContenuti`. */
export type ConfrontaContenuti = (prima: ContenutoEdizione | null, dopo: ContenutoEdizione) => Confronto;

export type StatoSito = 'non-sul-sito' | 'online' | 'dati-nuovi' | 'ritirato';

export const ETICHETTA_STATO_SITO: Readonly<Record<StatoSito, string>> = {
  'non-sul-sito': 'Non ancora sul sito',
  online: 'Sul sito',
  'dati-nuovi': 'Dati nuovi, non ancora sul sito',
  ritirato: 'Tolto dal sito',
};

/** Lo stato di un kit sul sito, per il dettaglio del kit e per la correzione. Senza sito configurato non si mostra niente. */
export type StatoSitoKit =
  | { stato: 'non-configurato' }
  | {
      stato: StatoSito;
      /** Il giorno in cui il sito apre, se deve ancora aprire: fino ad allora i clienti non vedono niente. */
      apreIl: string | null;
      /** Perché il kit non può andare sul sito (non pubblicato, promozione finita...); null se può. */
      nonAmmesso: string | null;
      semaforo: Semaforo;
      /** L'ultima edizione; null se non è mai andato sul sito. */
      edizione: { versione: number; creataIl: string } | null;
      /** L'indirizzo del volantino sul sito, senza origine; null se non è mai andato sul sito. */
      href: string | null;
    };

/** Il confronto fra il sito e i dati di oggi, prima di "Metti online" o "Aggiorna il sito". */
export interface ConfrontoKit {
  idKit: string;
  /** Nome leggibile del kit. */
  nome: string;
  /** L'impronta dei dati mostrati: va rimandata con l'aggiornamento. */
  impronta: string;
  nonAmmesso: string | null;
  semaforo: Semaforo;
  /** Null con il semaforo rosso: non c'è un contenuto da confrontare. */
  confronto: Confronto | null;
  /** Ritocchi rimasti senza il loro prodotto: un "nascondi" qui vuol dire che il prodotto tornerebbe sul sito. */
  orfani: Ritocco[];
  /** Gli altri kit dello stesso kit maschera; `uguale`: stesso contenuto, basta questo confronto anche per lui. */
  gruppo: Array<KitDaAggiornare & { nome: string; uguale: boolean }>;
}

/** Corpo di apiEdizioni.aggiorna. */
export interface RichiestaAggiornamento {
  impronta: string;
}

export interface KitDaAggiornare extends RichiestaAggiornamento {
  idKit: string;
}

/** Corpo di apiEdizioni.aggiornaKit: uno alla volta, nell'ordine. */
export interface RichiestaAggiornamentoKit {
  kit: KitDaAggiornare[];
}

/**
 * - aggiornato: è nata l'edizione;
 * - dati-cambiati: l'impronta vista è superata, si ricarica il confronto (409 per un kit solo);
 * - impedito: semaforo rosso, resta sul sito quello che c'era;
 * - nascosti-orfani: con più kit insieme o alla pubblicazione, un "nascondi" ha perso il prodotto e il kit va guardato da solo;
 * - non-ammesso: il kit non può andare sul sito;
 * - errore: imprevisto, scritto nel log.
 */
export type EsitoAggiornamento = 'aggiornato' | 'dati-cambiati' | 'impedito' | 'nascosti-orfani' | 'non-ammesso' | 'errore';

export interface EsitoKit {
  idKit: string;
  nome: string;
  esito: EsitoAggiornamento;
  /** Il motivo per l'operatore; null se aggiornato. */
  messaggio: string | null;
}

// ─── Ritocchi ───────────────────────────────────────────────────────

export const TIPI_RITOCCO = ['evidenza', 'nascondi', 'nota'] as const;
export type TipoRitocco = (typeof TIPI_RITOCCO)[number];

/** Un ritocco vale per tutte le offerte del volantino con quella chiave; uno solo per chiave e tipo. */
export interface Ritocco {
  chiave: string;
  tipo: TipoRitocco;
  /** evidenza: la posizione da 1, scritta come testo; nota: il testo; nascondi: null. */
  valore: string | null;
}

export interface OffertaRitoccata extends OffertaPubblica {
  nota: string | null;
  /** Posizione fra le offerte in evidenza, da 1; null se non lo è. */
  evidenza: number | null;
}

/**
 * ritocchi.ts, `applicaRitocchi`: toglie le nascoste e aggiunge nota ed evidenza. Una chiave che non è più
 * la principale di nessuna offerta vale per l'unico box che contiene il prodotto, altrimenti è orfana.
 */
export type ApplicaRitocchi = (
  offerte: readonly OffertaPubblica[],
  chiavi: ChiaviOfferte,
  ritocchi: readonly Ritocco[]
) => { offerte: OffertaRitoccata[]; orfani: Ritocco[] };

/** Un prodotto del volantino nella gestione dei ritocchi. */
export interface ProdottoRitoccabile {
  chiave: string;
  /** Le offerte con quella chiave: il ritocco vale per tutte, e la pagina dice quante sono. */
  offerte: OffertaPubblica[];
  ritocchi: Ritocco[];
}

export interface RitocchiVolantino {
  /** Le immagini del volantino, per mostrare il box stampato accanto al prodotto. */
  baseImmagini: string;
  /** Solo i prodotti che accettano ritocchi, nell'ordine del volantino. */
  prodotti: ProdottoRitoccabile[];
  orfani: Ritocco[];
}

/** Le modifiche si salvano insieme: per scambiare due posizioni in evidenza basta `salva` con entrambe. */
export interface ModificaRitocchi {
  salva: Ritocco[];
  togli: Array<Pick<Ritocco, 'chiave' | 'tipo'>>;
}

// ─── Stile, dati legali, impostazioni ───────────────────────────────

/** I soli font del sito: quelli già ospitati in src/assets/fonts. Le cifre dei prezzi sono sempre in Barlow Condensed. */
export const FONT_SITO = ['Urbanist', 'Space Grotesk', 'Jost', 'Allura', 'Barlow Condensed'] as const;
export type FontSito = (typeof FONT_SITO)[number];

/** Come la testata si chiude sulla veste: arco, linea diritta o niente. */
export const FASCE_SITO = ['arco', 'diritta', 'nessuna'] as const;
export type FasciaSito = (typeof FASCE_SITO)[number];

export const FORME_SCHEDA = ['arrotondata', 'squadrata'] as const;
export type FormaScheda = (typeof FORME_SCHEDA)[number];

/**
 * L'insegna: ciò che resta uguale in ogni promozione, senza le immagini. Sono anche i valori di partenza
 * dichiarati dalla libreria agenzia. Colori #rrggbb. Il fondo della pagina lo dà la veste, non questi colori.
 */
export interface StileSito {
  /** Fondo di testata e pulsanti: mai colore di un testo, non se ne controlla il contrasto sul bianco. */
  marchio: string;
  testoMarchio: string;
  /** I prezzi, su fondo bianco e in caratteri grandi (almeno 24 px, o 19 px in grassetto). */
  prezzo: string;
  fontTitoli: FontSito;
  fontTesto: FontSito;
  scheda: FormaScheda;
  fascia: FasciaSito;
  /** La fascia e i dettagli dell'insegna: mai colore di un testo. */
  accento: string;
  /** La firma in fondo alla pagina quando non c'è un'immagine; vuoto: nessuna. */
  motto: string;
}

/** Per una GDO che non ha salvato uno stile e la cui libreria agenzia non ne dichiara uno. */
export const STILE_PREDEFINITO: StileSito = {
  marchio: '#1e293b',
  testoMarchio: '#ffffff',
  prezzo: '#b91c1c',
  fontTitoli: 'Space Grotesk',
  fontTesto: 'Urbanist',
  scheda: 'arrotondata',
  fascia: 'diritta',
  accento: '#1e293b',
  motto: '',
};

/** Un'immagine caricata dalla GDO: sul sito esce solo l'id, nelle pagine interne si mostra con percorsoFoto(guid). */
export interface ImmagineCaricata {
  /** Dato dal server al caricamento, ricavato dal guid senza poterci risalire. */
  id: string;
  /** Guid della foto in Olimpo. */
  guid: string;
}

/** sito_web_gdo.stile. Una riga salvata prima di fascia, accento, motto e firma si legge con `stileCompleto` (stile.ts). */
export interface StileConLogo extends StileSito {
  logo: ImmagineCaricata | null;
  /** La firma disegnata, in fondo alla pagina. */
  firma: ImmagineCaricata | null;
}

/** sito_web_gdo.legale: testi semplici, le righe a capo restano. Vuoti finché non si scrivono. */
export interface DatiLegali {
  /** Come va scritta a piè di pagina, con sede e partita IVA. */
  ragioneSociale: string;
  /** L'informativa mostrata in /offerte/privacy. */
  privacy: string;
  /** Note a piè di pagina: significato del barrato, scorte, carta, errori di stampa. */
  note: string;
}

/**
 * - spento: senza cliente o senza data, tutto è come prima del sito;
 * - programmato: configurato, le offerte arrivano dalla data di avvio;
 * - in-linea: il sito risponde e il vecchio editor è in sola lettura.
 */
export type FaseSito = 'spento' | 'programmato' | 'in-linea';

export interface ImpostazioniSito {
  /** Versione della riga, una sola per impostazioni, stile e pagina; 0 finché non si salva niente. */
  versione: number;
  fase: FaseSito;
  /** L'installazione ha un cliente: senza, la data di avvio non si può salvare e la pagina lo dice. */
  conCliente: boolean;
  nomeGdo: string;
  referente: string | null;
  dataAvvio: string | null;
  /** Origine https confermata, senza percorso. Senza, il QR non si scarica. */
  urlPubblico: string | null;
  /** L'indirizzo dell'installazione, da proporre quando urlPubblico manca; null se non va bene per il sito. */
  urlProposto: string | null;
  legale: DatiLegali;
  /** Senza uno stile salvato, quello di partenza. */
  stile: StileConLogo;
}

export type ImpostazioniDaSalvare = Pick<ImpostazioniSito, 'versione' | 'referente' | 'dataAvvio' | 'urlPubblico' | 'legale'>;

export interface StileDaSalvare {
  versione: number;
  stile: StileConLogo;
}

// ─── Indirizzi e volantini nelle pagine interne ─────────────────────

/** L'indirizzo principale di un'insegna e un'area. */
export interface IndirizzoWeb {
  id: string;
  insegna: { id: string; nome: string };
  area: { id: string; nome: string };
  /** Come sta in indirizzi_web ("superstore/lazio"): percorsoIndirizzo per il collegamento. */
  percorso: string;
  /** L'indirizzo completo, per il QR; null senza urlPubblico. */
  url: string | null;
  /** Il volantino che l'indirizzo mostra oggi; null se nessuno. */
  volantino: { idKit: string; nome: string; dal: string; al: string } | null;
}

export interface IndirizziSito {
  fase: FaseSito;
  indirizzi: IndirizzoWeb[];
}

/** Il vecchio percorso resta e rimanda al nuovo. */
export interface PercorsoDaSalvare {
  percorso: string;
}

/**
 * Un volantino nella pagina Sito web: i kit che possono andare sul sito, e quelli con un'edizione la cui
 * promozione non è finita. "Pubblicati, non ancora sul sito" sono quelli con stato non-sul-sito.
 */
export interface VolantinoInElenco {
  idKit: string;
  /** Nome leggibile del kit. */
  nome: string;
  promo: string;
  dal: string;
  al: string;
  stato: StatoSito;
  /** L'impronta dei dati di oggi, per aggiornare più kit insieme. */
  impronta: string;
  /** È il volantino che il suo indirizzo mostra oggi. */
  principale: boolean;
  /** L'indirizzo del volantino sul sito, senza origine; null se non è mai andato sul sito. */
  href: string | null;
  /** Perché il kit non può andare sul sito: con un'edizione, è tornato in revisione. Null se può. */
  nonAmmesso: string | null;
  nomeSito: string | null;
  inEvidenza: boolean;
  /** Solo con stato ritirato. */
  ritiro: { il: string; motivo: string | null } | null;
  ritocchiOrfani: number;
}

/** Solo i campi da cambiare; `motivo` solo con ritirato: true. */
export interface ModificaVolantino {
  ritirato?: boolean;
  motivo?: string | null;
  nomeSito?: string | null;
  inEvidenza?: boolean;
}

// ─── Riquadri ───────────────────────────────────────────────────────

/** riquadro.ts, `riquadroInPagina`: fra x e x - w_page vince la lettura con più superficie in pagina, tagliata al bordo. */
export type RiquadroInPagina = (misure: {
  x: number;
  y: number;
  w: number;
  h: number;
  larghezzaPagina: number;
  altezzaPagina: number;
}) => GeometriaPagina | null;

// ─── Pagine del sito ────────────────────────────────────────────────

/** Gli elementi dell'HTML che il server scrive e l'ingresso del sito cerca: senza, l'ingresso non fa niente. */
export const ID_RADICE_SITO = 'sito-offerte';
/** <script type="application/json"> con DatiPagina. */
export const ID_DATI_SITO = 'sito-offerte-dati';

/** Testata e piè di pagina, uguali in ogni pagina. */
export interface CorniceSito {
  nomeGdo: string;
  stile: StileSito;
  /** L'indirizzo dell'immagine del logo. */
  logo: string | null;
  /** L'indirizzo della firma disegnata; null: si scrive stile.motto. */
  firma: string | null;
  ragioneSociale: string;
  note: string;
}

/** Un'insegna e un'area sul sito. `href` è sempre un collegamento pronto, senza origine. */
export interface IndirizzoPubblico {
  insegna: string;
  area: string;
  href: string;
}

/** Un altro volantino dello stesso indirizzo. */
export interface SchedaVolantino {
  /** nomeDelVolantino in percorsi.ts. */
  nome: string;
  href: string;
  dal: string;
  al: string;
  offerte: number;
  /** L'indirizzo della miniatura della prima pagina. */
  copertina: string;
  /** Il titolo disegnato e il suo fondo, per la scheda e per "In arrivo"; null senza una lettura. */
  veste: Pick<VestePagina, 'titolo' | 'fondo'> | null;
}

/** Un'immagine con le sue misure: lo spazio si riserva prima che arrivi. */
export interface ImmaginePagina {
  src: string;
  larghezza: number;
  altezza: number;
}

/** Un fondo su cui il testo si legge: `testo` è bianco o quasi nero, già controllato (contrasto.ts). */
export interface FondoPagina {
  tinta: string;
  sfumatura: Sfumatura | null;
  scena: ImmaginePagina | null;
  testo: string;
}

/** Ciò che cambia a ogni volantino, già risolto: lettura, regia ed eccezione dell'area. */
export interface VestePagina {
  forma: FormaPagina;
  /** Il titolo disegnato; `testo` è l'alternativa per chi non lo vede, null: è decorativo, basta il titolo della pagina. */
  titolo: (ImmaginePagina & { testo: string | null }) | null;
  /** La copertina stampata al posto del titolo; null quando c'è il titolo o non c'è il PDF. */
  copertina: ImmaginePagina | null;
  fondo: FondoPagina;
  /** Un colore della veste che si legge sul bianco, per collegamenti e dettagli. */
  accento: string;
  /** Id delle offerte dell'apertura, da zero a quattro. */
  offerte: string[];
}

/** Una sezione già risolta per il browser: solo quelle da mostrare, mai vuote. Gli id delle offerte sono in ordine. */
export type SezionePagina = { id: string; titolo: string } & (
  | {
      tipo: 'capitolo';
      forma: FormaCapitolo;
      /**
       * La testata disegnata; null: si scrive il titolo. `suBianco`: sulla tinta del capitolo non si legge (scritte
       * arancioni su pagina arancione) e va in una fascia bianca, come nel volantino.
       */
      testata: (ImmaginePagina & { suBianco?: boolean }) | null;
      /** Null: il fondo della pagina. */
      fondo: Pick<FondoPagina, 'tinta' | 'testo'> | null;
      /** Per racconto e cedola. */
      testo: string | null;
      offerte: string[];
    }
  | { tipo: 'offerte'; offerte: string[] }
  | { tipo: 'testo'; testo: string }
  /** `proporzione`: larghezza divisa altezza; assente se non si sa. */
  | { tipo: 'immagine'; src: string; proporzione?: number; descrizione: string; collegamento: string | null }
  | { tipo: 'buono'; valore: string; testo: string; condizione: string }
  /** L'elenco sta in PaginaVolantino.negozi. */
  | { tipo: 'punti-vendita' }
  | { tipo: 'sfogliabile' }
);

/** Un punto vendita dell'insegna e dell'area. */
export interface NegozioPubblico {
  nome: string;
  indirizzo: string;
  href: string;
}

export interface OffertaInPagina extends OffertaRitoccata {
  /** Gli altri volantini validi oggi dello stesso indirizzo con lo stesso prodotto. */
  ancheIn: Array<{ nome: string; href: string }>;
  /** L'ultimo giorno in cui resta sul sito, se la regia la toglie prima della fine del volantino: per i motori di ricerca. */
  ultimoGiorno?: string;
}

export interface PaginaVolantino {
  tipo: 'volantino';
  /** Dell'insegna e dell'area, anche da un punto vendita: le sue offerte stanno in negozio.href. */
  indirizzo: IndirizzoPubblico;
  /** Il punto vendita da cui si è entrati: i volantini della pagina hanno il suo percorso; `nelVolantino` false: il volantino ha un elenco e lui non c'è. */
  negozio: (NegozioPubblico & { nelVolantino: boolean }) | null;
  /** Solo quando una sezione li mostra. */
  negozi: NegozioPubblico[];
  veste: VestePagina;
  volantino: Omit<SchedaVolantino, 'offerte' | 'copertina' | 'veste'> & {
    proporzioni: number[];
    /** Per percorsoImmaginePagina e percorsoRitaglio. */
    baseImmagini: string;
  };
  oggi: string;
  /** Il giorno per le date delle offerte (CalcolaValidita): oggi, riportato dentro il periodo del volantino. */
  giorno: string;
  /**
   * Quelle che il visitatore può vedere, anche fuori dalle loro date: dallo sfogliabile si aprono lo stesso. Senza
   * le nascoste e quelle dei capitoli nascosti o riservati ad altri.
   */
  offerte: OffertaInPagina[];
  sezioni: SezionePagina[];
  altri: SchedaVolantino[];
}

/** Quello che serve per disegnare una pagina: l'unica cosa che il server manda al sito. */
export type DatiPagina = {
  cornice: CorniceSito;
  /** Una pagina interna, non il sito: si scrive che è un'anteprima. */
  anteprima: boolean;
} & (
  | PaginaVolantino
  /** Solo gli indirizzi con un volantino visibile. */
  | { tipo: 'scelta'; indirizzi: IndirizzoPubblico[] }
  /** Sito programmato: vale per ogni indirizzo del sito. */
  | { tipo: 'in-arrivo'; dal: string }
  /** `indirizzo` null: nessun volantino in tutto il sito. `prossimoDal`: il prossimo volantino, se c'è. */
  | { tipo: 'nessuna-offerta'; indirizzo: IndirizzoPubblico | null; prossimoDal: string | null }
  | { tipo: 'privacy'; testo: string }
  | { tipo: 'non-trovata' }
);

/** `renderSito`, esportata da src/entry-server.tsx: l'HTML da mettere dentro l'elemento ID_RADICE_SITO. */
export type RenderSito = (dati: DatiPagina) => { html: string } | Promise<{ html: string }>;
