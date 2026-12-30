import type { DatiPagina, ImmagineCaricata, ImmaginePagina, OffertaRitoccata, SezionePagina, StatoSito, StileSito, VestePagina } from '../tipi';
import type { ColoreTestata, ElementiPagina, FormaPagina, GraficaConosciuta, ImmagineVeste, LetturaVeste, StatoVeste, TitoloLetto } from '../veste/tipi';

/**
 * La regia: ciò che la GDO decide sopra la veste letta dal volantino. Una regia vale per tutte le aree di
 * una promozione, un'insegna e un formato, con le eccezioni per singola area. Colori, caratteri e forma dei
 * blocchi non si scelgono: li dà la veste.
 */

// ─── Regola delle offerte ───────────────────────────────────────────

export const MECCANICHE_REGOLA = ['carta', 'sottocosto', 'punti', 'multipla'] as const;
/** conCarta, sottocosto, punti non null, etichettaMeccanica non null. */
export type MeccanicaRegola = (typeof MECCANICHE_REGOLA)[number];

/** volantino: pagina e posizione; sconto: dal più alto; prezzo: dal più basso. Chi non ha il valore va in fondo. */
export const ORDINI_OFFERTE = ['volantino', 'sconto', 'prezzo'] as const;
export type OrdineOfferte = (typeof ORDINI_OFFERTE)[number];

/** Le condizioni valgono insieme; null: non si guarda. */
export interface RegolaOfferte {
  /** Il nome del reparto, come in OffertaPubblica. */
  reparto: string | null;
  meccanica: MeccanicaRegola | null;
  scontoMinimo: number | null;
  prezzoMassimo: number | null;
}

// ─── Chi lo vede ────────────────────────────────────────────────────

/**
 * - settimana: giorni da 1 (lunedì) a 7 (domenica);
 * - mese: giorni da 1 a 31; il 31 in un mese di 30 giorni non c'è;
 * - anno: dal/al come MM-GG, estremi compresi, anche a cavallo del 31 dicembre.
 */
export type Ricorrenza =
  | { tipo: 'settimana'; giorni: number[] }
  | { tipo: 'mese'; giorni: number[] }
  | { tipo: 'anno'; dal: string; al: string };

/** Le condizioni valgono insieme; elenchi vuoti e null: nessun limite. */
export interface Visibilita {
  dal: string | null;
  al: string | null;
  ricorrenza: Ricorrenza | null;
  /** Id dei canali. */
  insegne: string[];
  /** Id delle aree. */
  aree: string[];
  /** Id dei punti vendita: chi non ne ha scelto uno non vede il contenuto. */
  puntiVendita: string[];
  /** Solo se nel volantino, quel giorno, c'è almeno un'offerta così. */
  seOfferte: RegolaOfferte | null;
}

export const VISIBILE_A_TUTTI: Visibilita = {
  dal: null, al: null, ricorrenza: null, insegne: [], aree: [], puntiVendita: [], seOfferte: null,
};

/** Chi guarda, quando e da dove. */
export interface ContestoVisita {
  /** Il giorno di Roma. */
  oggi: string;
  /** Il giorno per le date delle offerte: oggi, riportato dentro il periodo del volantino. */
  giorno: string;
  idCanale: string;
  idArea: string;
  /** Null se il visitatore non ha scelto un punto vendita. */
  idPuntoVendita: string | null;
}

/** visibilita.ts, `isVisibile`. */
export type IsVisibile = (visibilita: Visibilita, contesto: ContestoVisita, offerte: readonly OffertaRitoccata[]) => boolean;

/** visibilita.ts, `isRiservato`: dipende dal punto vendita, quindi la pagina del negozio non è quella dell'area. */
export type IsRiservato = (visibilita: Visibilita) => boolean;

// ─── Capitoli ───────────────────────────────────────────────────────

/**
 * - protagonista: le offerte della promozione, con la scheda della forma della pagina;
 * - reparto: tre offerte alte e le altre in griglia;
 * - tavola: griglia con alcune schede larghe;
 * - vetrina: poche offerte grandi;
 * - scena: le offerte senza riquadro sulla tinta del capitolo;
 * - racconto: un testo della GDO accanto alle offerte;
 * - cedola: un testo della GDO in evidenza sopra le offerte.
 */
export const FORME_CAPITOLO = ['protagonista', 'reparto', 'tavola', 'vetrina', 'scena', 'racconto', 'cedola'] as const;
export type FormaCapitolo = (typeof FORME_CAPITOLO)[number];

export const ETICHETTA_FORMA_CAPITOLO: Readonly<Record<FormaCapitolo, string>> = {
  protagonista: 'Protagonista',
  reparto: 'Reparto',
  tavola: 'Tavola',
  vetrina: 'Vetrina',
  scena: 'Scena',
  racconto: 'Racconto',
  cedola: 'Cedola',
};

/** Le forme che mostrano il testo scritto dalla GDO: senza testo, il capitolo prende la forma di partenza. */
export const FORME_CON_TESTO: readonly FormaCapitolo[] = ['racconto', 'cedola'];

/** Un capitolo del volantino, con le sue offerte, prima delle scelte della GDO. */
export interface CapitoloDelVolantino {
  /**
   * "g-<id della grafica>" con una testata; "r-<reparto>-<numero d'ordine>" per le offerte di un reparto;
   * "r-<reparto prevalente>-<numero>-pagine" per le pagine senza testata di un volantino che ne ha.
   */
  id: string;
  /** Il testo della testata, altrimenti il reparto prevalente; "In primo piano" per il primo di un volantino con testate. */
  nome: string;
  /** Il nome non viene dal volantino: la testata, se c'è, non ha ancora un testo confermato e sul sito non si disegna. */
  nomeDaConfermare: boolean;
  pagine: number[];
  /** Quella letta, anche da confermare: la regia la mostra perché qualcuno ne scriva il testo. */
  testata: (ImmagineVeste & ColoreTestata) | null;
  /** #rrggbb; null: quella della pagina. */
  tinta: string | null;
  /** Id delle offerte, nell'ordine del volantino. Ogni offerta sta in un solo capitolo. */
  offerte: string[];
  /** La forma se la GDO non ne sceglie una. */
  forma: FormaCapitolo;
}

/**
 * capitoli.ts, `capitoliDelVolantino`: tutte le offerte, ognuna una volta sola. Senza lettura (o senza
 * testate) un capitolo per reparto. Le offerte che stanno solo in copertina vanno nel primo capitolo.
 */
export type CapitoliDelVolantino = (volantino: {
  offerte: readonly OffertaRitoccata[];
  lettura: LetturaVeste | null;
  grafiche: readonly GraficaConosciuta[];
  forma: FormaPagina;
}) => CapitoloDelVolantino[];

/**
 * capitoli.ts, `formaDellaPagina`: dalle meccaniche delle prime pagine, poi dal periodo; nel dubbio 'grande'.
 * `offerte`: quelle valide nel giorno, così finito il sottocosto la pagina cambia forma.
 */
export type FormaDellaPagina = (offerte: readonly OffertaRitoccata[], periodo: { dal: string; al: string }) => FormaPagina;

// ─── Blocchi della GDO ──────────────────────────────────────────────

interface BloccoBase {
  /** Unico fra i blocchi della regia e quelli di tutte le promozioni; comincia con "b-". */
  id: string;
  titolo: string;
  visibilita: Visibilita;
}

export interface BloccoOfferte extends BloccoBase {
  tipo: 'offerte';
  regola: RegolaOfferte;
  ordine: OrdineOfferte;
  quantita: number;
}
export interface BloccoTesto extends BloccoBase {
  tipo: 'testo';
  /** Testo semplice, le righe a capo restano. */
  testo: string;
}
export interface BloccoImmagine extends BloccoBase {
  tipo: 'immagine';
  immagine: ImmagineCaricata;
  /** Larghezza divisa altezza, misurata al caricamento; assente se non si sa. Serve solo a tenerle il posto. */
  proporzione?: number;
  /** Il testo alternativo. */
  descrizione: string;
  /** Un indirizzo https da aprire; null se l'immagine non porta da nessuna parte. */
  collegamento: string | null;
}
/** Un buono o un'iniziativa della GDO, mai il prezzo di un prodotto. */
export interface BloccoBuono extends BloccoBase {
  tipo: 'buono';
  /** "10 €", "20%". */
  valore: string;
  testo: string;
  /** "Con una spesa di almeno 60 €". */
  condizione: string;
}
/** punti-vendita: quelli dell'insegna e dell'area, con la scelta del proprio. */
export interface BloccoSemplice extends BloccoBase {
  tipo: 'punti-vendita' | 'sfogliabile';
}

export type Blocco = BloccoOfferte | BloccoTesto | BloccoImmagine | BloccoBuono | BloccoSemplice;
export type TipoBlocco = Blocco['tipo'];

export const ETICHETTA_BLOCCO: Readonly<Record<TipoBlocco, string>> = {
  offerte: 'Offerte scelte da una regola',
  testo: 'Testo',
  immagine: 'Immagine',
  buono: 'Buono',
  'punti-vendita': 'Punti vendita',
  sfogliabile: 'Volantino da sfogliare',
};

/** Dove sta un blocco di tutte le promozioni quando la regia non lo sposta. */
export const POSIZIONI_BLOCCO = ['inizio', 'meta', 'fine'] as const;
export type PosizioneBlocco = (typeof POSIZIONI_BLOCCO)[number];

export interface BloccoFisso {
  blocco: Blocco;
  posizione: PosizioneBlocco;
}

/** sito_web_gdo.composizione e composizione_bozza: i blocchi che restano in ogni promozione. */
export interface BlocchiFissi {
  formato: 2;
  blocchi: BloccoFisso[];
}

/** Una GDO che non ha ancora salvato niente. */
export const BLOCCHI_PREDEFINITI: BlocchiFissi = {
  formato: 2,
  blocchi: [
    { posizione: 'fine', blocco: { id: 'b-sfogliabile', tipo: 'sfogliabile', titolo: 'Sfoglia il volantino', visibilita: VISIBILE_A_TUTTI } },
  ],
};

/** blocchi.ts, `leggiBlocchiFissi`: di una composizione del formato vecchio tiene testi e immagini; null: i predefiniti. */
export type LeggiBlocchiFissi = (salvata: unknown) => BlocchiFissi;

// ─── La regia ───────────────────────────────────────────────────────

/** null in Regia.titolo: quello letto, o la copertina finché la lettura non è certa. */
export type TitoloScelto = { tipo: 'grafica'; grafica: string } | { tipo: 'copertina' };

/** Quello che si può scegliere anche per una sola area. */
export interface VesteScelta {
  titolo: TitoloScelto | null;
  /** #rrggbb al posto della tinta letta; toglie sfumatura e scena. */
  fondo: string | null;
  forma: FormaPagina | null;
}

export interface SceltaCapitolo {
  /** Null: quello di partenza. */
  nome: string | null;
  forma: FormaCapitolo | null;
  nascosto: boolean;
  /** Il nome scritto al posto della testata disegnata. */
  senzaTestata: boolean;
  /** Per le forme con testo (FORME_CON_TESTO). */
  testo: string | null;
  visibilita: Visibilita;
  /**
   * Id delle offerte che il capitolo aveva quando è stato nascosto o limitato, in tutte le aree da cui si è
   * salvato: chi non può vedere il capitolo non le vede da nessuna parte, nemmeno se passano a un altro. Le
   * scrive `ricordaOfferte`, vuoto se non limita.
   */
  offerte: string[];
  /**
   * Id delle offerte che un'altra scelta teneva fuori (VoceRegia.trattenute) e che qualcuno ha rimesso in questo
   * capitolo; se manca, nessuna. Le aggiunge solo `mostraOfferte`; `ricordaOfferte` le toglie quando dopo un'altra
   * scelta torna a limitarle.
   */
  mostrate?: string[];
}

/** Salvata su un capitolo dice che non è quello di una scelta orfana; non rimette le offerte trattenute. */
export const CAPITOLO_SENZA_SCELTE: SceltaCapitolo = {
  nome: null, forma: null, nascosto: false, senzaTestata: false, testo: null, visibilita: VISIBILE_A_TUTTI, offerte: [], mostrate: [],
};

/** regie_web.bozza e regie_web.pubblicata. */
export interface Regia extends VesteScelta {
  formato: 1;
  /** Per id del capitolo; chi manca resta com'è. */
  capitoli: Record<string, SceltaCapitolo>;
  /** I blocchi di questa promozione. */
  blocchi: Blocco[];
  /** Id di capitoli e blocchi, fissi compresi, dall'alto in basso; chi manca va dove starebbe da solo. */
  ordine: string[];
  /** Per id dell'area: null dentro una voce vuol dire "come le altre aree". */
  aree: Record<string, VesteScelta>;
}

export const REGIA_VUOTA: Regia = {
  formato: 1, titolo: null, fondo: null, forma: null, capitoli: {}, blocchi: [], ordine: [], aree: {},
};

/** La regia in uso per un'area: `aree` già applicate. regia.ts, `regiaDellArea`. */
export type RegiaDellArea = (regia: Regia, idArea: string) => VesteScelta;

/**
 * veste.ts, `componiVeste`: lettura, scelte e insegna in una veste pronta, sempre leggibile. Il titolo è la
 * grafica scelta; altrimenti quello letto, se è certo; altrimenti la copertina stampata. Senza lettura il
 * fondo è il colore dell'insegna.
 */
export type ComponiVeste = (ingresso: {
  /** regiaDellArea. */
  scelta: VesteScelta;
  letta: { certa: boolean; lettura: LetturaVeste } | null;
  grafiche: readonly GraficaConosciuta[];
  /** La forma scelta, altrimenti quella delle offerte (formaDellaPagina). */
  forma: FormaPagina;
  stile: Pick<StileSito, 'marchio' | 'accento'>;
  /** La prima pagina del volantino; null senza le sue misure. */
  copertina: ImmaginePagina | null;
  /** offerteInApertura. */
  offerte: string[];
  srcVeste: (immagine: ImmagineVeste) => string;
}) => VestePagina;

/**
 * regia.ts, `ricordaOfferte`: la regia da salvare, con le offerte dei capitoli nascosti o limitati aggiunte a
 * quelle già ricordate. Vale l'ultima decisione: un'offerta ricordata adesso per la prima volta esce da `mostrate`
 * degli altri capitoli. `capitoli` è capitoliDelVolantino dell'area da cui si salva; di un capitolo che lì non c'è
 * non si aggiunge niente.
 */
export type RicordaOfferte = (regia: Regia, capitoli: readonly CapitoloDelVolantino[]) => Regia;

/**
 * regia.ts, `mostraOfferte`: rimette in un capitolo le offerte che la scelta su un altro tiene fuori, di solito
 * tutte le sue VoceRegia.trattenute. È l'unico modo di farlo. Il capitolo, se è nascosto o limitato, resta così.
 */
export type MostraOfferte = (regia: Regia, idCapitolo: string, offerte: readonly string[]) => Regia;

/** Una scelta su un capitolo che nel volantino non c'è: ha cambiato id, o l'area non lo ha. */
export interface OrfanoRegia {
  idCapitolo: string;
  scelta: SceltaCapitolo;
  /**
   * In questo volantino tiene fuori almeno un'offerta: una di quelle che il capitolo aveva quando è stato
   * nascosto o limitato. Il capitolo che ne raccoglie la maggior parte, se non ha una scelta sua, resta fuori
   * intero, da decidere. False se le offerte non ci sono, se sono state rimesse o se questo visitatore può vederle.
   */
  blocca: boolean;
}

/** Una voce della pagina nella regia, nell'ordine del sito, anche se oggi non si vede. */
export interface VoceRegia {
  id: string;
  tipo: 'capitolo' | 'blocco' | 'blocco-fisso';
  /**
   * Perché oggi non si vede in questa area; null se si vede. `da-decidere`: sembra il capitolo di una scelta
   * orfana (OrfanoRegia.blocca); con una scelta sua, anche vuota, torna sul sito senza le offerte trattenute.
   */
  nonSiVede: 'nascosto' | 'visibilita' | 'vuoto' | 'da-decidere' | null;
  /**
   * Le offerte di questo capitolo che oggi tiene fuori la scelta su un altro, dove stavano quando è stato nascosto
   * o limitato; manca se non ce ne sono. Si rimettono con `mostraOfferte`.
   */
  trattenute?: string[];
}

/**
 * regia.ts, `componiPagina`: dalle scelte alle sezioni da mandare al browser, mai vuote. Finché le testate non sono
 * confermate, i capitoli con lo stesso nome di reparto e senza nome, forma o testo scelti escono in una sezione sola,
 * con l'id del primo. `voci` li elenca sempre tutti, separati.
 */
export type ComponiPagina = (ingresso: {
  capitoli: readonly CapitoloDelVolantino[];
  regia: Regia;
  fissi: BlocchiFissi;
  /** Senza le nascoste; quelle fuori dalle loro date non entrano nelle sezioni. */
  offerte: readonly OffertaRitoccata[];
  contesto: ContestoVisita;
  /** percorsoImmagineCaricata sul sito, percorsoFoto nelle anteprime. */
  srcImmagine: (immagine: ImmagineCaricata) => string;
  srcVeste: (immagine: ImmagineVeste) => string;
}) => {
  sezioni: SezionePagina[];
  voci: VoceRegia[];
  orfani: OrfanoRegia[];
  /**
   * Id delle offerte che questo visitatore non può vedere: quelle dei capitoli esclusi (nascosto, visibilita,
   * da-decidere) e quelle trattenute negli altri (VoceRegia.trattenute). Non devono arrivare al browser da nessuna parte;
   * sono le stesse che `offerteDellaPagina` toglie.
   */
  riservate: string[];
};

/**
 * regia.ts, `offerteDellaPagina`: le offerte senza quelle che questo visitatore non può vedere (`riservate`).
 * Solo queste vanno in PaginaVolantino.offerte, nei conteggi, in offerteInApertura e in messaggiPronti.
 */
export type OfferteDellaPagina = (
  ingresso: Pick<Parameters<ComponiPagina>[0], 'capitoli' | 'regia' | 'offerte' | 'contesto'>
) => OffertaRitoccata[];

/**
 * regia.ts, `blocchiSpostati`: i blocchi passati da questa promozione a tutte, o al contrario, com'erano in bozza.
 * Regia e blocchi di tutte le promozioni allora si pubblicano o si scartano insieme: sul sito uno solo dei due
 * farebbe sparire il blocco o lo metterebbe due volte.
 */
export type BlocchiSpostati = (pubblicata: ContenutoRegia, bozza: ContenutoRegia) => Blocco[];

/** regia.ts, `offerteInApertura`: prima quelle in evidenza, poi quelle della copertina; al massimo quattro, valide nel giorno. */
export type OfferteInApertura = (offerte: readonly OffertaRitoccata[], giorno: string) => string[];

/** regia.ts, `immaginiVisibili`: le immagini caricate che questo visitatore può vedere, per rispondere alle loro richieste. */
export type ImmaginiVisibili = (ingresso: Omit<Parameters<ComponiPagina>[0], 'srcImmagine' | 'srcVeste'>) => ImmagineCaricata[];

// ─── Messaggi pronti ────────────────────────────────────────────────

export const ETICHETTA_MESSAGGIO = {
  anticipazione: 'Anticipazione',
  partenza: 'Partenza',
  'ultimi-giorni': 'Ultimi giorni',
} as const;
export type TipoMessaggio = keyof typeof ETICHETTA_MESSAGGIO;

/** Da copiare: il sistema non invia niente. */
export interface MessaggioPronto {
  tipo: TipoMessaggio;
  /** Il giorno in cui ha senso mandarlo. */
  giorno: string;
  testo: string;
}

/** messaggi.ts, `messaggiPronti`: solo prezzi stampati e certi; `url` null finché il sito non ha un indirizzo pubblico. */
export type MessaggiPronti = (volantino: {
  insegna: string;
  titolo: string | null;
  dal: string;
  al: string;
  offerte: readonly OffertaRitoccata[];
  url: string | null;
}) => MessaggioPronto[];

// ─── API ────────────────────────────────────────────────────────────

/** Un'area della stessa promozione, insegna e formato. */
export interface AreaDellaRegia {
  idKit: string;
  area: { id: string; nome: string };
  veste: StatoVeste;
  sito: StatoSito;
}

/** Un volantino nella linea del tempo: una regia, con le sue aree. */
export interface PromoInRegia {
  /** Il kit con cui si apre la regia: la prima area con il PDF, senza il quale non si apre; se nessuna lo ha, la prima. */
  idKit: string;
  promo: string;
  insegna: { id: string; nome: string };
  /** Il formato, solo se la promozione ne ha più d'uno per l'insegna. */
  formato: string | null;
  dal: string;
  al: string;
  /** La miniatura della prima pagina; null senza PDF. */
  copertina: string | null;
  /** L'indirizzo dell'immagine del titolo; null se non c'è. */
  titolo: string | null;
  /** Il fondo per la linea del tempo. */
  tinta: string | null;
  modificata: boolean;
  aree: AreaDellaRegia[];
}

/** Le versioni lette: chi salva con una versione superata riceve un 409. */
export interface VersioniRegia {
  regia: number;
  /** Quella di sito_web_gdo, per i blocchi di tutte le promozioni. */
  sito: number;
}

export interface ContenutoRegia {
  regia: Regia;
  fissi: BlocchiFissi;
}

/**
 * Una scelta su un capitolo che nel volantino di quest'area non c'è, e le altre aree della regia, per id: toglierla
 * cambia la pagina anche lì. Un'area che non sta in nessuno dei due elenchi di sicuro non ha il capitolo.
 */
export interface CapitoloAltrove {
  idCapitolo: string;
  /** Il capitolo c'è. */
  presente: string[];
  /** Non si può sapere: il volantino manca, non è ancora letto o non si legge. */
  incerto: string[];
}

/** Tutto ciò che serve alla pagina Regia per un volantino e un'area. */
export interface RegiaAperta {
  idKit: string;
  versioni: VersioniRegia;
  pubblicata: ContenutoRegia;
  /** Null: nessuna modifica rispetto alla pubblicata. */
  bozza: ContenutoRegia | null;
  veste: {
    stato: StatoVeste;
    /** Perché il PDF non si legge o, da leggere, perché aspetta; altrimenti null. */
    motivo: string | null;
    /** I dubbi e il riquadro del titolo letto; null se non ce n'è uno. */
    titolo: Pick<TitoloLetto, 'riquadro' | 'dubbi'> | null;
    /** Il titolo confermato riconosciuto in copertina; null se è nuovo. */
    grafica: GraficaConosciuta | null;
    tinta: string | null;
    /** La forma dalle offerte, prima della scelta. */
    forma: FormaPagina;
    /** L'indirizzo della prima pagina, per disegnarci il riquadro; null senza PDF. */
    copertina: string | null;
    proporzione: number;
  };
  capitoli: CapitoloDelVolantino[];
  /** Solo per le scelte salvate (bozza o, senza, pubblicata): una non ancora salvata non ha una voce. */
  altrove: CapitoloAltrove[];
  /** Le grafiche del ruolo titolo della GDO usate dalla bozza o dalla pubblicata. */
  grafiche: GraficaConosciuta[];
  /** Per la regola dei blocchi. */
  reparti: string[];
  messaggi: MessaggioPronto[];
}

/** Corpo di apiRegia.bozza. */
export interface RegiaDaSalvare extends ContenutoRegia {
  versioni: VersioniRegia;
}

/** Corpo di apiRegia.pubblica e di apiRegia.ripristina. */
export interface VersioniDaPubblicare {
  versioni: VersioniRegia;
  /**
   * Vero se la decisione vale anche per la bozza dei blocchi di tutte le promozioni; con falso resta com'è, e si
   * rifiuta se c'è un blocco spostato (`blocchiSpostati`).
   */
  fissi: boolean;
}

/** Corpo di apiRegia.prova: niente si salva. */
export interface RichiestaAnteprimaRegia extends ContenutoRegia {
  /** Un giorno qualsiasi, per vedere com'era o come sarà. */
  giorno: string;
  idPuntoVendita: string | null;
}

/** Risposta di apiRegia.prova. */
export interface AnteprimaRegia {
  pagina: DatiPagina;
  voci: VoceRegia[];
  orfani: OrfanoRegia[];
}

/**
 * Corpo di apiRegia.grafica: un riquadro disegnato o gli elementi toccati sulla copertina. Con ruolo
 * titolo nasce una grafica non confermata, che si usa scegliendola nella regia e si conferma pubblicando;
 * con ruolo servizio la grafica è subito confermata e il volantino si rilegge.
 */
export interface GraficaDaCreare {
  ruolo: 'titolo' | 'servizio';
  scelta: { tipo: 'riquadro'; riquadro: { x: number; y: number; w: number; h: number } } | { tipo: 'elementi'; elementi: number[] };
  /** Obbligatorio per un titolo: chi non vede l'immagine sente questo. */
  testo: string;
}

/** Risposta di apiRegia.elementi: la copertina da toccare. */
export type ElementiCopertina = Pick<ElementiPagina, 'proporzione'> & {
  elementi: Array<Pick<ElementiPagina['elementi'][number], 'n' | 'tipo' | 'riquadro'>>;
};

/** Un punto vendita con insegna e area, per "Chi lo vede" e per i QR. */
export interface NegozioWeb {
  id: string;
  nome: string;
  indirizzo: string;
  insegna: { id: string; nome: string };
  area: { id: string; nome: string };
  /** Senza origine. */
  href: string;
  /** L'indirizzo completo, per il QR; null senza urlPubblico. */
  url: string | null;
}
