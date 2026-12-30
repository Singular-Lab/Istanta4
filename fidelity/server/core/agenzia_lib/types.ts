import type { TIPO_UTENTI } from "../../../lib/enums.js";
import type { AnalisiMomentoTracciato, CompiledField, DataFields, DimensioneVisibilitaPromo, GlobalUserFilter, IndesignPluginExport, MenaboCodiciDivisione, MenaboDivisioneParams, MenaboLayoutDivisioneSalvata, MenaboRisultato, OrigineStorico, RisultatoConfrontoMomento, TracciatoQueryRequest, TracciatoReport, TracciatoReportWidget, UtentiMeta } from "../../../lib/types.js";
import type { PromoContextValue, PuntoVenditaDaImportareDTO } from "../dto/index.js";
import type { OidcUserClaims } from "../interfaces/IOidcService.js";
import type { DatiReportVolantino, IntestazioneReport, PaletteReport, SezioneReport } from "../../../lib/insightVolantino/report.js";
import type { ParteDescrizione, TestiDescrizioneBox } from "../../../lib/insightVolantino/tipi.js";
import type { StileSito } from "../../../lib/sitoWeb/tipi.js";
import type { LetturaReferenzaAgenzia } from "./lettura-referenza.js";
import type { DatoApi } from "../utils/catalogoDatiApi.js";
import type { RigaReferenza } from "../utils/referenzaStampata.js";
import type { AmbitoGdo } from "../accessi/contestoAccesso.js";

// ── Tipi di base ──────────────────────────────────────────────────────────────

export type FieldChange = {
  campo: string;
  valoreA: unknown;
  valoreB: unknown;
};

// ── MatricePromo — struttura dati principale passata ad AgenziaLib ────────────

/**
 * Storia accumulata di un singolo campo attraverso i confronti.
 * Ogni variazione registra i valori prima/dopo per un confronto specifico.
 */
export type VariazioneCampo = {
  confrontoIndex: number;
  valoreA: unknown;
  valoreB: unknown;
};

export type StoriaDelCampo = {
  variazioni: VariazioneCampo[];
  valoreIniziale: unknown;  // valoreA del primo confronto in cui il campo è cambiato
  valoreFinale: unknown;    // valoreB dell'ultima variazione registrata
};

/**
 * Singola cella della matrice: stato di un outerKey in un confronto, per una combinazione canale/area.
 *
 * La matrice è RETTANGOLARE: ogni (outerKey, canaleArea) che appare in almeno un confronto
 * ha una cella in TUTTE le righe — anche dove non esiste (stato = 'non_esistente').
 */
export type CellaConfronto = {
  // ── Identificatori ──
  outerKey: string;    // codiceKey dal modello (chiave di raggruppamento scoreboard)
  canaleArea: string;  // "guidCanale::guidArea"
  repartoNome: string;

  // ── Labels del confronto ──
  confrontoIndex: number;
  labelPrimario: string;
  labelSecondario: string;

  // ── Stato del codice in questo confronto ──
  // 'non_esistente': il codice non era presente né in primario né in secondario
  stato: 'entrata' | 'uscita' | 'modifica' | 'inalterata' | 'non_esistente';

  /** Campi che hanno avuto almeno una variazione fino a e incluso questo confronto (cumulativo). Vuoto per non_esistente. */
  campiModificatiCumulativi: string[];

  /** Variazioni di campo specifiche di QUESTO confronto (valoreA → valoreB). Vuoto per non_esistente. */
  campiDettaglio: Record<string, { valoreA: unknown; valoreB: unknown }>;

  /** Storia accumulata per ogni campo fino a questo confronto. Consente ad AgenziaLib di rilevare "ritorni al valore", trend, ecc. */
  campiStoria: Record<string, StoriaDelCampo>;

  // ── PI pre-computato ──
  // Per 'non_esistente': contributo=0, piDopoEvento=piPrimaDellEvento (PI invariato)
  piPrimaDellEvento: number;
  contributo: number;    // percentuale PI sottratta per questo evento
  piDopoEvento: number;  // PI residuo dopo questo evento
  hasTerremoto: boolean; // true se il terremoto è attivo e continuerà nel confronto successivo

  // ── Contesto gruppo ──
  totaleReferenzeNelGruppo: number;
  scattoCodice: string;
  codiceReferenza: string;
};

/** Una riga della matrice: tutti i codici (uno per outerKey+canaleArea) in un confronto. */
export type RigaConfronto = {
  confrontoIndex: number;
  labelPrimario: string;
  labelSecondario: string;
  /** Esattamente allCodici.size celle — matrice rettangolare garantita. */
  celle: CellaConfronto[];
  /** Degrado massimo retroattivo (%) applicabile dai terremoti di questo confronto. Dal DB (tracciati_momento_confronti.terremoto_degrado_massimo). */
  terremotoDegradoMassimo?: number;
};

/** Matrice orientata per confronto (riga = confronto, colonna = codice). */
export type MatricePromo = RigaConfronto[];

// ── Input scoreboard ──────────────────────────────────────────────────────────

export type PromoScoreboardInput = Array<{
  primarioNome: string;
  secondarioNome: string;
  risultato: RisultatoConfrontoMomento;
  /** Degrado massimo retroattivo (%) per i terremoti di questo confronto. Popolato dal momento secondario nel DB. */
  terremotoDegradoMassimo?: number;
}>;

// ── Tipi di configurazione scoreboard (mantenuti per backward compat) ─────────

export interface CampiModificaRule {
  [fieldKey: string]: number;
}

export type CombinazionRule = {
  if: string[];
  operator: 'all' | 'any';
  valore: number;
  priority: number;
};

export interface ModificaRule {
  peso: number;
  campi: CampiModificaRule;
  combinazioni?: CombinazionRule[];
}

export type TerremotoRule = {
  uscita: number;
  entrata: number;
  modifica: number;
};

export interface AzioniRule {
  uscita?: number;
  entrata?: number;
  modifica?: Partial<ModificaRule>;
  terremoto?: TerremotoRule;
}

export interface AgenziaLibScoreRules {
  version: string;
  defaultRules: {
    uscita: number;
    entrata: number;
    modifica: Required<ModificaRule>;
  };
  groupRules: Record<string, AzioniRule>;
  terremoto?: TerremotoRule;
}

/** @deprecated Usare computeContributo/getChangedFields su IAgenziaLib */
export type ScoreboardConfig = {
  scoreRules: AgenziaLibScoreRules;
  getChangedFields: (a: DataFields, b: DataFields) => FieldChange[];
};

// ── Risultato parsing OIDC ────────────────────────────────────────────────────

export interface ParsedOIDCUtente {
  id: string;
  private_key?: string;
  id_gdo?: string;
  email: string;
  tipo_utente: TIPO_UTENTI;
  codice_posizione?: string;
}

export interface ExternalAuthContext {
  source: 'oidc' | 'saml' | 'service';
  allowedEmailDomains?: readonly string[] | null;
  allowedUserTypes?: readonly string[] | null;
}

/** I codici, tutti facoltativi, con cui il cliente indica i volantini da aprire. */
export interface CodiciCollegamentoVolantini {
  codicePromo?: string;
  codiceCanale?: string;
  codiceArea?: string;
}

// ── Opzioni report per cliente ────────────────────────────────────────────────

export interface ReportOptionPlugin {
  id: string;
  titolo: string;
  builder: (matrice: MatricePromo, confrontiData: PromoScoreboardInput) => Promise<TracciatoReportWidget>;
}

export interface ReportOption {
  id: string;
  titolo: string;
  descrizione: string;
  icona?: string;
  query: TracciatoQueryRequest;
  plugins: ReportOptionPlugin[];
}

// ── Import del volantino da storico ───────────────────────────────────────────

export interface PluginPhotoRef {
  nome: string;
  guidId?: string;
}

/** Un box del volantino come lo invia il plugin InDesign. */
export interface PluginPayloadRef {
  groupId?: number | string;
  dna?: string;
  compiledFields?: CompiledField[];
  dataFields?: DataFields;
  foto?: Array<PluginPhotoRef | string>;
  [key: string]: unknown;
}

/** Un box del volantino col dato che il sistema di storico della GDO gli ha associato. */
export interface SyncJsonPluginRef {
  groupId?: number | string;
  dna?: string;
  meccanica?: string;
  compiledFields?: CompiledField[];
  dataFields?: DataFields;
  /** Foto Olimpo: il nome identifica il link InDesign, guidId identifica l'asset remoto. */
  foto: PluginPhotoRef[];
  pag?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  wPage?: number;
  hPage?: number;
  percIngombro?: number;
  aspectRatio?: number;
  groupElements?: DataFields[];
  /**
   * Loghi (tipo 3) e bolli (tipo 2) trovati nel box: la sigla e' il nome del file senza estensione,
   * guid_id l'immagine caricata su Olimpo, vuoto se il caricamento non e' riuscito.
   */
  foto_extra?: PluginFotoExtra[];
}

/** Un logo o un bollo di un box come lo invia il plugin. */
export interface PluginFotoExtra {
  sigla: string;
  tipo: number;
  guid_id: string;
}

export interface SyncJsonPluginPayload {
  promo: string;
  promoId?: string;
  canale?: string;
  canaleId?: string;
  area?: string;
  areaId?: string;
  kitGuidId?: string;
  fileName: string;
  scannedAt: string; // ISO date string
  refs: unknown[];
  pv?: string;
  pvData?: {
    testo: string;
    paragrafi: Array<{ style: string; text: string }>;
    gruppi: Array<{
      intestazione: string;
      style: string;
      puntiVendita: Array<{
        testo: string;
        nome?: string;
        citta?: string;
        cap?: string;
        provincia?: string;
        regione?: string;
        indirizzo?: string;
        telefono?: string;
        lat?: number;
        lon?: number;
      }>;
    }>;
  };
  pageCount?: number;
  docName?: string;
  exportPath: string;
  // "nome_field": "ap_name",
  // "user_value": "LA SPEZIA"
  promoContext?: Array<{ nome_field: string, user_value: PromoContextValue }>
  versioneImport?: 1;
  reportStorico?: Omit<OrigineStorico, 'importatoIl' | 'nomeFile'>;
}

// ── Import dei punti vendita da Excel ─────────────────────────────────────────

/**
 * Come si legge il file punti vendita di una GDO. Validazione, anteprima e scritture
 * su Istanta e FP sono di FP e uguali per tutti; la lib dice solo come tradurre le
 * colonne e la terminologia del cliente.
 */
export interface ImportPuntiVenditaAgenzia {
  /**
   * Campo di meta che identifica il PV nel sistema della GDO: una riga con la stessa
   * chiave aggiorna il PV invece di crearne uno nuovo. Senza, i doppioni si scartano.
   */
  chiaveMeta?: string;
  /**
   * Campo di meta usato quando la riga non ha la chiave principale (per CONAD CNO il
   * codice Muro quando manca l'id ANACAN). Se dichiarato, la riga lo porta sempre nei meta.
   */
  chiaveMetaRiserva?: string;
  /**
   * Canale e area letti dal file si riconoscono solo dal codice, mai dal nome
   * (un nome uguale al codice di un'altra voce porterebbe alla voce sbagliata).
   */
  canaleEAreaPerCodice?: boolean;
  /**
   * Righe da importare a partire da tutti i fogli del file (nome del foglio → righe con
   * l'intestazione in riga 1). Senza, FP importa le righe del primo foglio.
   */
  leggiFile?(fogli: Record<string, Record<string, unknown>[]>): Record<string, unknown>[];
  /** Da riga del foglio (intestazione → valore) a PV; una stringa e l'errore della riga. */
  leggiRiga(riga: Record<string, unknown>): PuntoVenditaDaImportareDTO | string;
}

// ── Report del volantino (spec insight-volantino) ─────────────────────────────

/**
 * Regole del cliente per il report PDF del volantino. Tutto facoltativo: quello che manca prende i
 * valori standard (PALETTE_REPORT_STANDARD, intestazione col nome della GDO, sezioni standard).
 */
export interface InsightVolantinoAgenzia {
  palette?: Partial<PaletteReport>;
  /** cliente di default: il nome della GDO del volantino. */
  intestazione?: Partial<IntestazioneReport>;
  /**
   * Sezioni del report di questo cliente. Riceve i dati e le sezioni standard, gia' senza quelle
   * vuote: puo' riordinarle, toglierle, cambiarne i testi o aggiungerne di proprie.
   */
  sezioniReport?(dati: DatiReportVolantino, standard: SezioneReport[]): SezioneReport[];
  /**
   * Linee di marca del distributore e bolli da mostrare negli insight (spec insight-volantino, "Linee
   * del distributore con loghi e bolli"). Senza, la sezione non compare.
   */
  lineeDistributore?: LineeDistributoreAgenzia;
  /**
   * La descrizione completa del box nella scheda del volantino, accanto al prezzo (spec
   * insight-volantino, "Scheda del volantino adattata al cliente e alla GDO"): quali testi stampati,
   * in che ordine, quale in evidenza. Senza, quella standard (lib/insightVolantino/descrizione.ts:
   * nome, marca in evidenza, formato, varianti).
   */
  descrizioneBox?(testi: TestiDescrizioneBox): ParteDescrizione[];
  /**
   * Le etichette dei ruoli delle referenze (campo ruolo dei dati), per chiave: il valore in minuscolo
   * con gli spazi singoli (lib/insightVolantino/ruolo.ts, chiaveRuolo). Un ruolo che manca qui, o un
   * cliente senza, si scrive con l'iniziale maiuscola e il resto minuscolo (spec insight-volantino,
   * "Ruolo della referenza leggibile").
   */
  ruoli?: Readonly<Record<string, string>>;
  /**
   * Le etichette dei temi delle referenze (campo tema dei dati, "tantealtreoff"), per chiave come i
   * ruoli. Un tema che manca qui si scrive con l'iniziale maiuscola e il resto minuscolo (spec
   * insight-volantino, "Tema della referenza leggibile").
   */
  temi?: Readonly<Record<string, string>>;
  /** Da dove viene la sezione di ogni pagina del menabò del volantino. Senza, il menabò non compare. */
  menabo?: MenaboAgenzia;
}

/** La sezione delle pagine del menabò del volantino (spec insight-volantino, "Menabò del volantino"). */
export interface MenaboAgenzia {
  /** Il dato delle referenze (data_fields) che dice la sezione della pagina: per Conad CNO "mastro". */
  campo: string;
  /**
   * Il nome leggibile di una sezione; senza, il valore com'e'. Null per un valore che non e' una
   * sezione (per Conad CNO la mastro della pagina bianca): quei box non decidono la sezione della pagina.
   */
  nome?(valore: string): string | null;
}

/** I20-1256: il numero di pagine del menabò della promo scritto a mano. */
export interface MenaboPagineAMano {
  confermaDaPagineTolte: number;
}

/** Testi stampati da cui ricavare la linea quando Istanta non l'ha assegnata (volantini dello storico). */
export interface TestiPerLinea {
  /** Marca (es. "Conad Sapori & Dintorni"), la Descrizione2 di Istanta. */
  marca: string | null;
  /** Nome del prodotto, la Descrizione1. */
  descrizione: string | null;
  /** Gusto o variante, la Descrizione3. */
  gusto: string | null;
}

export interface LineeDistributoreAgenzia {
  /** Nell'ordine in cui mostrarle. La sigla e' quella del catalogo loghi e bolli di Istanta. */
  linee: Array<{ sigla: string; nome: string; colore?: string }>;
  /** Bolli da contare, con il loro nome; gli altri si ignorano. */
  bolli?: Array<{ sigla: string; nome: string }>;
  /**
   * Sigla della linea ricavata dai testi stampati, con le stesse regole della libreria agenzia di
   * Istanta; null se il prodotto non e' del distributore.
   */
  lineaDaTesti?(testi: TestiPerLinea): string | null;
}

// ── Sito web delle offerte ────────────────────────────────────────────────────

/** Quello che il sito delle offerte (lib/sitoWeb/tipi.ts) deve sapere del cliente. Tutto facoltativo. */
export interface SitoWebAgenzia {
  /** Lo stile finche' la GDO non ne salva uno. Senza, STILE_PREDEFINITO. */
  stile?: StileSito;
  /**
   * La meccanica di un box il cui prezzo, scritto da solo, ingannerebbe (N x M, secondo pezzo, 1+1, sola
   * percentuale): il sito non scrive il prezzo, mostra il box stampato e l'etichetta ("2x1"), se c'e'.
   * Null: il prezzo si puo' scrivere. Senza la funzione decide solo la lettura comune della referenza.
   */
  meccanicaIncerta?(riga: RigaReferenza): { etichetta: string | null } | null;
  /**
   * Gli stili della descrizione stampata che contengono una condizione dell'offerta (per Coop i MAX_PEZZI):
   * il loro testo esce fra le condizioni e mai nel nome o nel formato. Valgono anche quando gli altri stili
   * della descrizione non sono riconosciuti.
   */
  stiliCondizioni?: RegExp;
}

// ── Interfaccia AgenziaLib ────────────────────────────────────────────────────

export interface IAgenziaLib {
  parseUtenteOIDC(
    email: string,
    claims: OidcUserClaims,
    context?: ExternalAuthContext
  ): Promise<ParsedOIDCUtente>;

  CHIAVE_CAMPO_MENABO: string;
  CHIAVE_DEDUP_MENABO: string;
  /**
   * Campi che identificano una referenza del menabò, in ordine di priorità: vale il primo non
   * vuoto. Con essi un menabò salvato si ricollega alle referenze attuali anche se l'ordine o i
   * gruppi sono cambiati (spec menabo-promo). Vuoto = si confronta la referenza intera.
   */
  CAMPI_IDENTITA_MENABO: readonly string[];
  /**
   * I20-1256: il numero di pagine del menabò si scrive a mano (spec menabo-promo, "Numero di pagine
   * scritto a mano"). Assente = solo le frecce, come per tutti i clienti che non lo dichiarano.
   * confermaDaPagineTolte: da quante pagine tolte in una volta si chiede conferma anche se sono vuote.
   */
  MENABO_PAGINE_A_MANO?: MenaboPagineAMano;
  /**
   * I20-1258: la colonna dei contenuti a sinistra del menabò si allarga e si stringe trascinandone il
   * bordo (spec menabo-promo, "Colonna dei gruppi ridimensionabile"). Assente = larghezza fissa.
   */
  MENABO_COLONNA_GRUPPI_RIDIMENSIONABILE?: boolean;
  /**
   * I20-1259: le etichette del menabò da scegliere in una tendina, nell'ordine in cui mostrarle; in
   * fondo alla tendina resta la voce per scriverne una libera (spec menabo-promo, "Etichette del
   * menabò da un elenco del cliente"). Assente = solo testo libero, come oggi.
   */
  MENABO_ETICHETTE?: readonly string[];
  /**
   * I20-1255: nel menabò si possono unire due o più gruppi, anche su pagine diverse, in un solo ordine
   * merceologico (spec menabo-promo, "Unione di gruppi in un solo ordine merceologico"). Assente = niente unione.
   */
  MENABO_UNIONE_GRUPPI?: boolean;
  /**
   * Un gruppo del menabò spostato su una pagina senza posto ci resta anche oltre il massimo, con un avviso
   * (spec menabo-promo, "Gruppo spostato su una pagina senza spazio sufficiente"). Assente = le referenze
   * che non ci stanno proseguono sulle pagine successive.
   */
  MENABO_SPOSTAMENTO_OLTRE_MASSIMO?: boolean;
  /**
   * Il report del confronto fra due momenti. `codiciAree` dà il codice di ogni area (per esempio "B1") dal suo
   * guid, per le regole che dipendono dall'area: i guid cambiano da un'installazione all'altra.
   */
  elaboraDatoPerAgenzia(data: RisultatoConfrontoMomento, codiciAree?: ReadonlyMap<string, string>): Promise<TracciatoReport>;

  normalizzaDatoConfrontoPerScore(confrontiData: PromoScoreboardInput): Promise<PromoScoreboardInput>;

  /**
   * Regole di scoring in codice (no JSON).
   * Restituisce il contributo grezzo [0-100] per l'evento.
   *
   * Meccanismo terremoto (cascata):
   * - Se hasTerremoto=true, il matrix builder memorizza l'evento corrente come `prevEvent`
   *   per il confronto successivo di questo innerCode.
   * - Nei confronti successivi, computeContributo riceve `prevEvent` e può applicare
   *   degradazione aggiuntiva, restituendo hasTerremoto=true per prolungare la cascata.
   * - La cascata termina quando computeContributo restituisce hasTerremoto=false.
   */
  computeContributo(
    tipo: 'uscita' | 'entrata' | 'modifica',
    repartoNome: string,
    campiModificatiCumulativi: string[],
    opts?: {
      /** Evento del confronto precedente — fornito solo se hasTerremoto era true nell'iterazione precedente. */
      prevEvent?: 'uscita' | 'entrata' | 'modifica';
      /** Storia accumulata dei campi fino al confronto corrente — per rilevare pattern complessi. */
      campiStoria?: Record<string, StoriaDelCampo>;
    }
  ): { contributoRaw: number; hasTerremoto: boolean };

  /**
   * Determina quali campi sono cambiati tra due record.
   * Sostituisce la funzione getChangedFields che era in ScoreboardConfig.
   */
  getChangedFields(a: DataFields, b: DataFields): FieldChange[];

  /**
   * Costruisce il report scoreboard a partire dalla MatricePromo pre-computata.
   * La matrice contiene già tutti i dati PI (piPrimaDellEvento, contributo, piDopoEvento)
   * e la storia accumulata dei campi — AgenziaLib si occupa solo di aggregare e costruire i widget.
   */
  buildScoreboardReport(
    matrice: MatricePromo,
    confrontiData: PromoScoreboardInput
  ): Promise<TracciatoReport>;

  /**
   * Calcola l'intensità del terremoto per una cella [0-100].
   * Riceve la cella completa (stato, campiStoria, campiDettaglio) e l'intera storia
   * ordinata della referenza (tutte le celle di quella referenza, ordinate per confrontoIndex)
   * per permettere pattern-matching sulla sequenza di stati.
   */
  calcolaIntensitaTerremoto(cella: CellaConfronto, storia: CellaConfronto[]): number;

  calcolaTerremotoPerMatriceDiValori(
    matrice: MatricePromo,
  ): Promise<MatricePromo>;



  getDatoPerMenabo(risultati: AnalisiMomentoTracciato[], params: MenaboDivisioneParams): Promise<MenaboRisultato>;
  exportMenaboExcel(layout: MenaboLayoutDivisioneSalvata): Promise<Buffer>;
  /**
   * I filtri di pagina per il Plugin InDesign. `codici` sono il canale e l'area della divisione esportata,
   * quando la divisione li ha.
   */
  buildIndesignPluginJson(layout: MenaboLayoutDivisioneSalvata, codici?: MenaboCodiciDivisione): IndesignPluginExport;

  getReportOptions(): ReportOption[];

  getGlobalFiltersForUser(utente: { tipo: TIPO_UTENTI; meta?: UtentiMeta }): GlobalUserFilter;

  /**
   * Dimensioni (canale e/o area) che l'operatore sceglie come visibili nella promo,
   * alla creazione e in modifica. Opzionale: senza, la promo vede tutti i canali e le aree.
   */
  visibilitaPromo?: DimensioneVisibilitaPromo[];

  /**
   * Import del volantino da storico. Opzionale: c'e solo se la GDO ha un sistema
   * di storico da cui recuperarlo; senza, il plugin riceve un errore esplicito.
   */
  supportaImportStorico?: boolean;

  /**
   * Tracciato del file punti vendita della GDO. Opzionale: senza, FP legge il
   * tracciato generico (colonne nome, indirizzo, citta, cap, canaleArea).
   */
  importPuntiVendita?: ImportPuntiVenditaAgenzia;

  /** Regole del cliente per il report PDF del volantino (palette, intestazione, sezioni). Opzionale. */
  insightVolantino?: InsightVolantinoAgenzia;

  /**
   * Codice dell'iniziativa a cui corrisponde una promo, ricavato dal suo nome: le pagine di visualizzazione
   * delle promozioni lo mostrano in un badge accanto al nome. Opzionale: senza, nessun badge. Restituisce
   * null quando il nome non ha un codice.
   */
  codiceIniziativaPromo?: (nomePromo: string) => string | null;

  /**
   * Pagina interna dei volantini a cui porta il collegamento esterno del cliente, dai suoi codici (spec
   * gestione-metodi-accesso, "Collegamento esterno CONAD CNO verso i volantini"). Opzionale: senza, il
   * collegamento risponde 404.
   */
  paginaCollegamentoVolantini?: (codici: CodiciCollegamentoVolantini, ambito: AmbitoGdo) => Promise<string>;

  /**
   * I nomi con cui l'agenzia scrive prezzo, barrato e sconto nei box stampati (spec insight-volantino,
   * "Lettura delle referenze stampate dichiarata dalla libreria agenzia"). Opzionale: un campo che
   * manca vale l'elenco standard (lettura-referenza.ts), che comprende i nomi di tutte le agenzie.
   */
  letturaReferenza?: LetturaReferenzaAgenzia;

  /**
   * Le insegne che si trovano nella lista dei punti vendita stampata nel volantino storico (spec
   * import-storico-volantino, "Insegne nella lista dei punti vendita dichiarate dalla libreria
   * agenzia"): un testo che le contiene e' un'insegna, non una localita'. Opzionale: senza, solo le
   * parole generiche (supermercato, ipermercato, market, discount).
   */
  insegneListaPuntiVendita?: RegExp;

  /**
   * I dati che le GDO dell'installazione possono chiamare dalle API (spec api-per-gdo, "Chiave e query per
   * GDO"): /api/v1/q/<codice>. Opzionale: senza, il catalogo delle API e' vuoto.
   */
  datiApi?: readonly DatoApi[];

  /** Il sito web delle offerte: stile di partenza, meccaniche incerte e condizioni stampate. Opzionale. */
  sitoWeb?: SitoWebAgenzia;
}
