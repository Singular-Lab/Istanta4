
import { CATEGORIA_ATTIVITA, EVENTI_WEBHOOK, FieldType, InteractionType, MODALITA_TIPO_EXPORT, PRIORITA_ATTIVITA, STATO_CANALI_INTERAZIONE, STATO_COMBINAZIONI, STATO_LAVORAZIONE_KIT_RUNTIME, STATO_LOG_FILE, STATO_ORDINI_STAMPA, STATO_PROMO, STATO_UTENTI, STATO_WEBHOOK, TIPI_CANALI_INTERAZIONE, TIPO_ATTIVITA, TIPO_COMANDO_CONTRATTO_TIPOGRAFIA, TIPO_KIT_DESIGN, TIPO_PAGINA, TIPO_UTENTI, UTENTE_GENERE, type CATEGORIA_TEMPLATE_WHATSAPP, type GDOWhatsappQueueJobStatus, type PROVIDER_WHATSAPP, type STATO_GDO_WHATSAPP_NUMBER, type STATO_GDO_WHATSAPP_TEMPLATE } from "../lib/enums";
import type { OrdinamentoMerceologico } from "./ordinamentoMerceologico";
import type { SezionePagina } from "./accessi/sezioni";

// ===========================
// SISTEMA NOTIFICHE
// ===========================

/**
 * Tipologia delle notifiche Socket.IO
 */
export type NotificationType = 'info' | 'success' | 'error' | 'warning';

/**
 * Interfaccia standard per le notifiche del sistema
 */
/**
 * Il kit di una notifica, con i nomi letti dagli id salvati nell'attivita' (spec interfaccia-operatore,
 * "Nome leggibile del kit di lavorazione"): nome con formato, insegna e area; promozione col suo nome.
 */
export interface KitLeggibileAttivita {
  nome: string | null;
  promo: string | null;
}

export interface SystemNotification {
  titolo: string;
  messaggio: string;
  tipo: NotificationType;
}

export interface KeyframeModificationBase {
  id: string;
  elementId: string;
  elementType: string;
  modificationType: 'content' | 'position';
  timestamp: string;
  content?: unknown;
}
export interface KeyFramePositionModification extends KeyframeModificationBase {
  modificationType: "position";
  oldIndex: number;
  newIndex: number;
}
export interface KeyFrameContentModification extends KeyframeModificationBase {
  modificationType: "content";
  content: unknown; // Solo il contenuto specifico del componente, non tutto l'oggetto PageLayoutItem
}

export type KeyframeModification = KeyFramePositionModification | KeyFrameContentModification;


export interface Keyframe {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  color: string;
  isActive: boolean;
  promoId?: string;
  targetComponentId?: string;
  newComponent?: PageLayoutItem;
  modification: KeyframeModification;
}

// ===========================
// HUB - AUTH PROVIDERS & SERVICES
// ===========================

export interface AuthProviderDTO {
  id: string;
  codice: string;
  nome: string;
  descrizione?: string;
  icona: string;
  tipo: 'internal' | 'oidc' | 'saml' | 'custom';
  ordine: number;
  attivo: boolean;
  config_client?: {
    authorize_url?: string;
    client_id?: string;
    scope?: string;
    redirect_uri?: string;
    password_reset_url?: string;
  };
}

/** Stato di un segreto di un metodo di accesso: il valore non lascia mai il server. */
export type StatoSegretoProvider = 'cifrato' | 'in_chiaro' | 'assente';

/**
 * Metodo di accesso come lo vede la gestione del Superadmin: config_server senza
 * i segreti, al loro posto lo stato in `segreti`.
 */
export interface AuthProviderAdminDTO {
  id: string;
  codice: string;
  nome: string;
  descrizione: string | null;
  icona: string;
  tipo: AuthProviderDTO['tipo'];
  ordine: number;
  attivo: boolean;
  config_client: Record<string, unknown>;
  config_server: Record<string, unknown>;
  ruoli_ammessi: string[] | null;
  segreti: Record<string, StatoSegretoProvider>;
  updatedAt?: string;
}

/** Dati inviati dalla gestione per creare o modificare un metodo di accesso. */
export interface AuthProviderInput {
  codice?: string;
  nome?: string;
  descrizione?: string | null;
  icona?: string;
  tipo?: AuthProviderDTO['tipo'];
  ordine?: number;
  attivo?: boolean;
  config_client?: Record<string, unknown> | null;
  /** Un segreto vuoto o assente lascia quello salvato. */
  config_server?: Record<string, unknown> | null;
  ruoli_ammessi?: string[] | null;
  /** Segreti da cancellare esplicitamente (es. ['sp_private_key']). */
  segreti_da_rimuovere?: string[];
}

export interface EsitoVerificaProvider {
  controllo: string;
  esito: 'ok' | 'errore' | 'avviso';
  dettaglio: string;
}

export interface EsitoMigrazioneSegreti {
  modalita: 'cifra' | 'decifra';
  simulazione: boolean;
  provider: Array<{ codice: string; campi: string[] }>;
  totaleCampi: number;
}

export interface HubServiceDocumentAsset {
  id: string;
  title: string;
  original_name: string;
  mime_type: string;
  size: number;
  extension?: string;
  id_olimpo_cloud: string;
  download_url: string;
  preview_url?: string;
  pages?: number;
}

export type HubServiceVideoKind = "trailer" | "guide";

export interface HubServiceVideoAsset {
  id: string;
  title: string;
  kind: HubServiceVideoKind;
  original_name: string;
  mime_type: string;
  size: number;
  guid_id: string;
  url: string;
}

export interface HubServiceDTO {
  id: string;
  codice: string;
  nome: string;
  descrizione: string;
  icona: string;
  colore: string;
  url: string;
  tipo_url: 'internal' | 'external' | "external_fico";
  attivo: boolean;
  in_manutenzione: boolean;
  in_evidenza: boolean;
  ordine: number;
  tipo_utente: string;
  ruolo_gdo?: string | null;
  /** Servizio che Fidelity gestisce da se' (Istanta, Correggo): indirizzo calcolato, non eliminabile. */
  gestito?: 'istanta' | 'correggo';
  /** Servizio gestito senza indirizzo pubblico configurato: non compare agli utenti. */
  url_non_configurato?: boolean;
  /** Servizio gestito con l'indirizzo scelto dal Superadmin al posto di quello calcolato. */
  indirizzo_manuale?: boolean;
  /** Servizio gestito: l'indirizzo che Fidelity ricava dalla configurazione, null se non configurato. */
  url_calcolato?: string | null;
  redirect_page?: string;
  documents: HubServiceDocumentAsset[];
  videos: HubServiceVideoAsset[];
  meta?: Record<string, unknown>;
}

export type HubNewsType = 'info' | 'warning' | 'success' | 'update';

export interface HubNewsDTO {
  id: string;
  titolo: string;
  contenuto: string;
  tipo: HubNewsType;
  icona?: string;
  url?: string;
  in_evidenza: boolean;
  data_pubblicazione: string;
  data_scadenza?: string;
  autore_nome?: string;
  meta?: Record<string, unknown>;
}

export interface HubNewsAdminDTO extends HubNewsDTO {
  attivo: boolean;
  ruoli_destinatari: string[];
}

export interface BulkUpdateHubServicePatch {
  nome?: string;
  descrizione?: string;
  icona?: string;
  colore?: string;
  url?: string;
  redirect_page?: string;
  documents?: HubServiceDocumentAsset[];
  videos?: HubServiceVideoAsset[];
  tipo_url?: 'internal' | 'external' | 'external_fico';
  ordine?: number;
  attivo?: boolean;
  in_manutenzione?: boolean;
  in_evidenza?: boolean;
  /** Solo per i servizi gestiti: true per l'indirizzo scelto dal Superadmin, false per quello calcolato. */
  indirizzo_manuale?: boolean;
}

// ===========================
// CONFIGURAZIONI SISTEMA
// ===========================

export interface AvvisoManutenzione {
  attivo: boolean;
  giorno: string;           // YYYY-MM-DD
  oraInizio: string;        // HH:mm
  oraFine: string;          // HH:mm
  minutiRimanenti?: number; // se impostato, countdown dal momento della creazione
  creatoIl: string;         // ISO timestamp della creazione (per calcolare il countdown)
  messaggioExtra?: string;  // testo libero opzionale
}

export interface RegolaMenaboPagina {
  etichetta?: string;
  referenzePerPagina: number;
}

export interface RegolaMenaboDivisione {
  id: string;   // guidCanale, guidArea o id combinazione
  pagine: RegolaMenaboPagina[];
}

export interface RegoleMenabo {
  tipoDivisione: 'canale' | 'area' | 'area_e_canale';
  divisioni: RegolaMenaboDivisione[];
}

export interface Config {
  webpliant: ConfigWebpliant;
  color: string;
  dashboard: Dashboard;
  // Nuova struttura: dashboard separate per ogni ruolo
  dashboardsByRole?: DashboardsByRole;
  maintenanceAlert?: AvvisoManutenzione;
  regoleMenabo?: RegoleMenabo;
  // GDO a cui appartiene la configurazione (colonna id_gdo_config)
  idGdo?: string | null;
  funzionalita?: Funzionalita | null;
}

// Funzioni opzionali che ogni GDO attiva dalle Impostazioni di produzione
export interface Funzionalita {
  momenti: boolean;
  menabo: boolean;
}

// Dashboard per singolo ruolo
export interface Dashboard {
  version: number;
  lastUpdated: Date;
  plugins: DashboardPlugin[];
}

// Mappa delle dashboard per ruolo (chiave = valore di TIPO_UTENTI)
export type DashboardsByRole = Partial<Record<TIPO_UTENTI, Dashboard>>;

export interface GridPosition {
  colStart: number; // x
  rowStart: number; // y
  colSpan: number;  // w
  rowSpan: number;  // h
}

export interface WidgetRoleConfig {
  tipo: TIPO_UTENTI;
  options: {
    positions: {
      default: GridPosition;
      custom?: {
        [key: string]: GridPosition;
      };
    };
  };
}

export interface DashboardPluginBase {
  id: string;
  name: string;
  component: React.ComponentType<any>;
  props?: Record<string, any>;
  isDraggable?: boolean;
  isResizable?: boolean;
  minColSpan?: number;
  minRowSpan?: number;
  isDeletable?: boolean;
  showPagination?: boolean;
  showFilter?: boolean;
  baseFilter?: any[][];
  position?: 'grid';
  order?: number;
  gridColSpan?: number;
  gridRowSpan?: number;
  gridPosition?: GridPosition;
}

export interface DashboardPlugin extends DashboardPluginBase {
  allowedRoles: WidgetRoleConfig[];
}

export interface GridWidget extends DashboardPluginBase {
  Component: React.ComponentType<any>;
  data: any;
  allowedRoles: WidgetRoleConfig[];
  isBlue: boolean;
  title: string;
  gridPosition?: GridPosition; // <-- aggiungi questa proprietà per react-grid-layout
}

// Definizione di PromoDB
export interface PromoDB {
  _id?: string;
  GDO: string;
  nomePromo: string;
  dataRegistrazione: string;
  validitaDal: Date;
  validitaAl: Date;
  dataScadenza: Date;
  stato: number;
  promoTracciatis: ITracciato[]; // Utilizza l'interfaccia ITracciato per coerenza
}




export interface CanaliInterazioneAttributes {
  id_canaliinterazione?: string;
  tipo_canaliinterazione: TIPI_CANALI_INTERAZIONE;
  idutente_canaliinterazione: string;
  stato_canaliinterazione: STATO_CANALI_INTERAZIONE;

}

export interface UtentiCanaliInterazioneAttributes {
  id_UtentiCanaliInterazione: string;
  idUtente_UtentiCanaliInterazione: string;
  idCanaleInterazione_UtentiCanaliInterazione: string;
  createdat?: Date;
  updatedat?: Date;
}

// Definizione di ITracciato per gestire i dettagli del tracciato
export interface ITracciato {
  area: string;
  canale: string;
  meta?: any;
  id?: string;
  idPromo?: string;
  promoTracciatiRecords: any[]; // Consentito qualsiasi tipo di dati nei records
}

// Interfaccia per la gestione del contratto (ContrattoInterpreter)


export interface IChangeValue {
  valoreDaRicercare: string;
  nuovoValore: string;
}

// Interfaccia per la gestione delle credenziali di login dell'utente
export interface IUtenteValueLogin {
  email?: string;
  username?: string;
  password?: string;
}

export type UtentiMeta = {
  photo?: string;
  photoPrivacy?: string;
  citta?: string;
  cap?: string;
  provincia?: string;
  residenza2?: string;
  need_ad?: boolean;
  gruppi_ad?: string[],
  filtri_utente?: Array<FilterCondition[]>;
  codice_posizione?: string;
};

export type GlobalUserFilter = {
  isRestricted: boolean;
  settoriFinali: string[];
  settori: string[];
  /** Nomi canonici COOPFI_REPARTO_MAP corrispondenti a settoriFinali, usati per filtrare row.reparto negli scoreboard */
  settoriNomi: string[];
  aree: string[];
  ruolo: string | null;
};

// Definizione degli attributi utente (UtenteAttributes)
export type UtenteAttributes = {
  id_utenti: string;
  outsider_utenti: boolean
  nome_utenti?: string;
  cognome_utenti?: string;
  email_utenti?: string;
  password_utenti?: string;
  datadinascita_utenti?: Date;
  residenza_utenti?: string;
  tipo_utenti: TIPO_UTENTI;
  stato_utenti?: STATO_UTENTI;
  sesso_utenti?: UTENTE_GENERE;
  privatekey_utenti?: string;
  telefono_utenti?: string;
  lat_utenti?: number;
  lon_utenti?: number;
  geom_utenti?: any;
  createdat?: Date;
  updatedat?: Date;
  meta_utenti?: UtentiMeta | null;
};


//tipo_utenti

// Definizione degli attributi delle foto di riferimento
export type FotoReferenzeAttributes = {
  id_FotoReferenze?: string;
  hash_FotoReferenze: string;
  pathFoto_FotoReferenze: string | null;
  nomeFile_FotoReferenze: string | null;
  createdat?: Date;
  updatedat?: Date;
};
export type UtentiGDOAttributes = {
  id_utentegdo?: string;
  id_utente_utentegdo: string;
  id_gdo_utentegdo: string;
  id_ruolo_utente_gdo?: string;
  createdat?: Date;
  updatedat?: Date;
};
export type TracciatiAttributes = {
  id_tracciati?: string;
  id_promo_tracciati: string;
  context_tracciati: any;
  stato_tracciati?: string;
  filename_tracciati: string;
  nome_tracciati?: string | null;
  blobfile_tracciati: Uint8Array;
  /** Id dell'utente FP che ha caricato il tracciato; null per i tracciati caricati prima che si registrasse. */
  caricato_da?: string | null;
  createdat?: Date;
  updatedat?: Date;
};

// ─── Schema Momenti ──────────────────────────────────────────────────────────

export type TipoSchema = 'BUSINESS' | 'AGENZIA';

export type TracciatiSchemaItem = {
  nome: string;
  snapshot: boolean;
  ordine: number;
};

export type TracciatiSchemaConfronto = {
  a: number;  // ordine item A
  b: number;  // ordine item B
  terremotoDegradoMassimo?: number | null;
};

export interface TracciatiSchemaResponseDTO {
  id: string;
  nome: string;
  tipo: TipoSchema[];
  items: TracciatiSchemaItem[];
  confronti: TracciatiSchemaConfronto[];
  createdat?: string;
  updatedat?: string;
}


export type AnalisiMomentoTracciato = {
  guidCanale: string;
  guidArea: string;
  context: string;
  records: DataFields[];
};

/** Dimensioni della visibilita che un cliente puo scegliere sulla promo. */
export type DimensioneVisibilitaPromo = 'canale' | 'area';

/**
 * Canali e aree visibili nella promo. Il risultato dei momenti tiene solo questi;
 * una lista vuota non filtra quella dimensione.
 */
export type VisibilitaPromo = {
  canali: string[];
  aree: string[];
};

/** Dati della promo che restano in FP (non vanno a Istanta). Si estende per chiave. */
export type PromoMeta = {
  visibilita?: VisibilitaPromo;
};

/** Disallineamento fra il risultato di un momento e la visibilita della promo (GUID). */
export type AvvisoVisibilitaMomento = {
  /** Presenti nel risultato ma non visibili nella promo: il momento va ricalcolato. */
  canaliFuori: string[];
  areeFuori: string[];
  /** Scelti come visibili ma assenti dal risultato. */
  canaliMancanti: string[];
  areeMancanti: string[];
};

/** Tracciato arricchito con i delta restituiti da Istanta `/FicoProcess/analisiConfronto` */
export type ConfrontoTracciato = AnalisiMomentoTracciato & {
  uscenti?: number;
  entranti?: number;
  inalterati?: number;
  alterati?: number;
};

/** Struttura completa del risultato di un confronto tra due momenti */
export interface RisultatoConfrontoMomento {
  primario: {
    guidId: string;
    nomeMomento: string;
    tracciati: ConfrontoTracciato[];
  };
  secondario: {
    guidId: string;
    nomeMomento: string;
    tracciati: ConfrontoTracciato[];
  };
  /** Ordinamento merceologico del cliente da Istanta; assente o vuoto: referenze nell'ordine ricevuto. */
  ordinamentoMerceologico?: OrdinamentoMerceologico;
}

export type AnalisiMomentoResponse = {
  tracciati: AnalisiMomentoTracciato[];
  esito: boolean;
  errors: string;
  warnings: string;
};

export type TracciatiMomentoAttributes = {
  id?: string;
  id_promo: string;
  nome: string;
  tracciati_ids: string[];
  confronti_ids: string[];
  ordine: number;
  snapshot: boolean;
  risultato?: AnalisiMomentoTracciato[] | null;
  createdat?: Date;
  updatedat?: Date;
};

export interface TracciatiMomentoResponseDTO {
  id: string;
  id_promo: string;
  nome: string;
  tracciati_ids: string[];
  confronti_ids: string[];
  /** ID dei momenti con cui questo momento ha un confronto con risultato già calcolato */
  confronti_con_risultato: string[];
  /** Mappa confronto: per ogni altro momento, l'id del record confronto e il suo degrado terremoto (solo per confronti lineari) */
  confronti_con_id: Array<{ momentoId: string; confrontoId: string; terremotoDegradoMassimo?: number | null }>;
  ordine: number;
  snapshot: boolean;
  risultato?: AnalisiMomentoTracciato[] | null;
  hasRisultato: boolean;
  /** Presente solo se la promo ha canali/aree visibili scelti e il risultato non vi corrisponde. */
  avvisoVisibilita?: AvvisoVisibilitaMomento | null;
  createdat?: string;
  updatedat?: string;
};

export type TracciatiMomentoConfrontoAttributes = {
  id?: string;
  primario: string;
  secondario: string;
  tipo: 'lineare' | 'non_lineare';
  risultato?: unknown | null;
  report?: unknown | null;
  terremoto_degrado_massimo?: number | null;
  createdat?: Date;
  updatedat?: Date;
};

export interface TracciatiMomentoConfrontoResponseDTO {
  id: string;
  primario: string;
  secondario: string;
  tipo: 'lineare' | 'non_lineare';
  risultato?: unknown | null;
  report?: TracciatoReport | null;
  hasRisultato: boolean;
  terremoto_degrado_massimo?: number | null;
  createdat?: string;
  updatedat?: string;
};

// Definizione degli attributi per il tipo di utente del punto vendita
export type RuoloPuntoVenditaAttributes = {
  id_ruolo_punto_vendita?: string;
  ruolo_ruolo_punto_vendita: string;
  createdat?: Date;
  updatedat?: Date;
};

export type RuoloUtenteGDOAttributes = {
  id_ruolo_utente_gdo?: string;
  ruolo_ruolo_utente_gdo: string;
  api_key_ruolo_utente_gdo?: string;
  createdat?: Date;
  updatedat?: Date;
}

// Attributi per il sistema permessi
export type PermessoAttributes = {
  id_permesso?: string;
  codice: string;
  nome: string;
  descrizione?: string;
  categoria: string;
  risorsa: string;
  createdat?: Date;
  updatedat?: Date;
};

export type PermessoRuoloAttributes = {
  id_permesso_ruolo?: string;
  tipo_utente: string;
  id_permesso: string;
  id_ruolo_utente_gdo?: string;
  abilitato: boolean;
  createdat?: Date;
  updatedat?: Date;
};

export type PermessoRuoloGdoAttributes = {
  id_permesso_ruolo_gdo?: string;
  id_gdo: string;
  tipo_utente: string;
  id_permesso: string;
  id_ruolo_utente_gdo?: string;
  abilitato: boolean;
  createdat?: Date;
  updatedat?: Date;
};

export type MenuItemAttributes = {
  id_menu_item?: string;
  tipo_utente: TIPO_UTENTI;
  /** @deprecated chiave testuale "GDO_<NOME>": si usa id_ruolo_utente_gdo. */
  ruolo_gdo?: string | null;
  /** Sotto-ruolo GDO del menu (null = menu base del tipo). */
  id_ruolo_utente_gdo?: string | null;
  titolo: string;
  tipo: string;
  icona?: string | null;
  pathname?: string | null;
  codice_permesso?: string | null;
  /** Area del menu scelta dall'amministratore; null = area della pagina nel catalogo. */
  sezione?: string | null;
  disabilitato?: boolean;
  start_page?: boolean;
  ordinamento: number;
  id_parent?: string | null;
  createdat?: Date;
  updatedat?: Date;
};

// Definizione degli attributi dei punti vendita (PuntiVenditaAttributes)
export type PuntiVenditaAttributes = {
  id_puntivendita?: string;
  nome_puntivendita: string;
  citta_puntivendita: string;
  cap_puntivendita: string;
  indirizzo_puntivendita: string;
  lat_puntivendita: number;
  lon_puntivendita: number;
  id_combinazione_canale_area_puntivendita: string;
  id_gdo_puntivendita: string;
  siglaCombinazione?: string; // Campo opzionale per la gestione dell'interfaccia
  ragionesociale_puntivendita?: string; // Nuovo campo opzionale
  provincia_puntivendita?: string; // Nuovo campo opzionale
  regione_puntivendita?: string; // Nuovo campo opzionale
  telefono_puntivendita?: string; // Nuovo campo opzionale aggiunto
  meta_puntivendita?: Record<string, unknown> | null; // Dati del sistema della GDO, es. la chiave dell'import
  createdat?: Date;
  updatedat?: Date;
  idCanale_puntiVendita?: string; // Nuovo campo opzionale
  idArea_PuntiVendita?: string; // Nuovo campo opzionale
  idWorkspace_PuntiVendita?: string; // Nuovo campo opzionale
};

// Definizione degli attributi per l'associazione utenti-punti vendita
export type PuntiVenditaUtentiAttributes = {
  id_puntivenditautenti?: string;
  idutenti_puntivenditautenti: string;
  idpuntivendita_puntivenditautenti: string;
  // tipoUtentiPuntoVendita_PuntiVenditaUtenti: string;
  createdat?: Date;
  updatedat?: Date;
};

// Definizione degli attributi GDO (GDOAttributes)
export type GDOAttributes = {
  id_gdo?: string;
  nome_gdo: string;
  /** Per la GDO del cliente e' CLIENT_ID: la riconosce, mentre il nome si puo' cambiare. */
  codice_gdo?: string | null;
  ragione_sociale_gdo?: string;
  idparent_gdo: string;
  createdat?: Date;
  updatedat?: Date;
  icona_gdo?: Buffer; // <-- CORRETTO
};


export type GDOWhatsappAttributes = {
  id_gdowhatsapp?: string;
  id_gdo_gdowhatsapp: string;
  numero_whatsapp_gdowhatsapp: string;
  email_whatsapp_gdowhatsapp?: string;
  createdat?: Date;
  updatedat?: Date;
}

// 🔥 Attributi della tabella campagne WhatsApp
export interface GDOWhatsappCampagneAttributes {
  id_whatsapp_campagna: string;
  titolo_whatsapp_campagna: string;
  template_id_whatsapp_campagna: string;

  createdat?: Date;
  updatedat?: Date;
}

// 🔥 Attributi del record
export interface GDOWhatsappQueueJobAttributes {
  id_whatsapp_queue_job: string;
  bulk_id_whatsapp_queue_job: string;
  campagna_id_whatsapp_queue_job: string;
  index_whatsapp_queue_job: number;
  total_whatsapp_queue_job: number;

  to_whatsapp_queue_job: string;
  body_whatsapp_queue_job: string;

  attempts_whatsapp_queue_job: number;
  max_attempts_whatsapp_queue_job: number;

  status_whatsapp_queue_job: GDOWhatsappQueueJobStatus;

  run_at_whatsapp_queue_job: Date;
  last_error_whatsapp_queue_job?: string | null;
  // Id del messaggio restituito da Meta: prova che l'invio e' avvenuto
  wamid_whatsapp_queue_job?: string | null;

  createdat?: Date;
  updatedat?: Date;
}





// Definizione degli attributi dei canali (CanaliAttributes)
export type CanaliAttributes = {
  id_canali?: string;
  codice_canali: string;
  nome_canali: string;
  id_gdo_canali: string;
  /** Canali membri se e' un proxy (vedi lib/areeCanali/proxy.ts), vuoto altrimenti; il primo e' quello delle liste. */
  membri_canali?: string[];
  createdat?: Date;
  updatedat?: Date;
};

// Definizione degli attributi delle aree (AreeAttributes)
export type AreeAttributes = {
  id_aree?: string;
  codice_aree: string;
  nome_aree: string;
  id_gdo_aree: string;
  /** Aree membri se e' un proxy (vedi lib/areeCanali/proxy.ts), vuoto altrimenti; la prima e' quella delle liste. */
  membri_aree?: string[];
  createdat?: Date;
  updatedat?: Date;
};

// Definizione degli attributi per la combinazione canale-area
export type CombinazioneCanaleAreaAttributes = {
  id_combinazione_canale_area?: string;
  id_gdo_combinazione_canale_area: string;
  id_canale_combinazione_canale_area: string;
  id_area_combinazione_canale_area: string;
  stato_combinazione_canale_area: string;
  createdat?: Date;
  updatedat?: Date;
};

export type FormatiAttributes = {
  id_formati?: string;
  nome_formati: string;
  codice_formati: string;
  descrizione_formati: string;
  tipo_lavorazione_formati: number;
  createdat?: Date;
  updatedat?: Date;
};


export type NamingConventionAttributes = {
  id_naming_convention?: string;
  nome_naming_convention: string;
  descrizione_naming_convention: string;
  fields_naming_convention: string[];
  createdat?: Date;
  updatedat?: Date;
}

export type TipiDiExportAttributes = {
  id_tipiexport?: string;
  nome_tipiexport: string;
  codice_tipiexport: string;
  modalita_tipiexport?: MODALITA_TIPO_EXPORT;
  guid_namingconvention_tipiexport?: string;
  filtri_tipiexport?: Filtro[];
  createdat?: Date;
  updatedat?: Date;
};


export type ContrattoTipografiaAttributes = {
  id_contrattotipografia?: string;
  nome_contrattotipografia: string;
  tipiexport_contrattotipografia: string[];
  id_gdo_contrattotipografia: string;
  json_contrattotipografia?: any;
  user_ftp_contrattotipografia?: string;
  host_ftp_contrattotipografia?: string;
  pwd_ftp_contrattotipografia?: string;
  port_ftp_contrattotipografia?: number;
  createdat?: Date;
  updatedat?: Date;
};


export type OrdiniDiStampaAttributes = {
  id_ordinistampa?: string;
  idutente_ordinistampa: string;
  id_promo_ordinistampa: string;
  stato_ordinistampa: STATO_ORDINI_STAMPA;
  data_di_conferma_ordinistampa?: string;
  /** Colonna storica, non usata dal codice (vedi models/ordini_di_stampa.ts). */
  datadiconferma_ordinistampa?: Date | null;
  createdat?: Date;
  updatedat?: Date;
};

export type OrdiniDiStampaInviiAttributes = {
  id_ordinistampainvii: string;
  idutente_ordinistampainvii: string;
  idordinestampa_ordinistampainvii: string;
  excel_ordinistampainvii: Uint8Array;
  report_ordinistampainvii: any;
  segnalazione_ordinistampainvii: string;
  createdat?: Date;
  updatedat?: Date;
}

export type AttivitaAttributes = {
  id_attivita?: string;
  idutente_attivita: string | null;
  tipo_attivita: TIPO_ATTIVITA;
  meta_attivita: any;
  categoria_attivita?: CATEGORIA_ATTIVITA;
  priorita_attivita?: PRIORITA_ATTIVITA;
  expires_at?: Date;
  createdat?: Date;
  updatedat?: Date;
};


export type UtentiAnonimiAttributes = {
  id_utenti_anonimi?: string;
  meta_utenti_anonimi: object;
  createdat?: Date;
  updatedat?: Date;
}

export type FileTreeCondition = {
  field: string;
  operator: string;
  value: string;
};

export type FilterConstruzioneCarosello = {
  field: string;
  operator: OperatorOption["value"];
  value: string;
};

export interface IPromo {
  guid_id: string;
  nomePromo: string;
  dataRegistrazione: Date | string;
  validitaDal: Date | string;
  validitaAl: Date | string;
  dataScadenza: Date | string;
  offsetVisibilita: number;
  stato: STATO_PROMO;
  context: ContextLavorazione & { user_value: any };
  GDO: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface PromoPerDashboard extends IPromo {
  numero_kit_completati: number;
  numero_kit_totali: number;
  stato_singole_lavorazioni: {
    nome: string;
    files_totali: number;
    files_completati: number;
    files_in_lavorazione: number;
    tipo: TIPO_KIT_DESIGN;
    hasRefs: boolean;
  }[];
}

export interface WebhookAttributes {
  id_webhook: string;
  nome_webhook: string;
  descrizione_webhook?: string;
  url_webhook: string;
  eventi_webhook: EVENTI_WEBHOOK[];
  stato_webhook: STATO_WEBHOOK;
  secret_webhook?: string;

  // Configurazioni
  timeout_webhook: number;
  retry_count_webhook: number;
  retry_delay_webhook: number;
  headers_personalizzati_webhook?: Record<string, string>;

  // Metadata
  createdat_webhook: Date;
  updatedat_webhook: Date;
  createdby_webhook: string;
}

// Interfaccia per le statistiche calcolate dinamicamente
export interface WebhookStatistiche {
  chiamate_totali: number;
  chiamate_successo: number;
  chiamate_fallite: number;
  ultima_chiamata?: Date;
  ultimo_successo?: Date;
  ultimo_errore?: Date;
  ultimo_messaggio_errore?: string;
}

export interface PaylodKitPubblicato {
  area: {
    nome: string;
    codice: string;
  };
  canale: {
    nome: string;
    codice: string;
  };
  gdo: string;
  tipo: TIPO_KIT_DESIGN;
  titolo: string;
  quantita: number;
  files?: {
    id: string;
    nome: string;
    url: string;
    tipo_export: string;
  }[];
  filtri?: Filtro[];
  filtriContesto?: any[];
  promo: {
    nome: string;
    id: string;
  },

}


// Definizione per ComboBox
export type ComboBox = {
  tipo_field: "cmb";
  valore: Array<{ titolo: string; valore: string }>;
};

// Definizione per RadioButton
export type RadioButton = {
  tipo_field: "radio";
  valore: Array<{ titolo: string; valore: string }>;
};

// Definizione per TextField
export type TextField = {
  tipo_field: "text";
  valore: string;
};

// Definizione per il contesto di lavorazione
export type ContextLavorazione = {
  nome_field: string;
  titolo_field: string;
  dipendenze: { nome_field: string, valore: string }[];
  nullable: boolean;
} & (ComboBox | RadioButton | TextField);
//NOTE è uguale al context in lavorazione ma lo seperiamo per CAPIBILITA
export type ContextConfronto = {
  nome_field: string;
  titolo_field: string;
  dipendenze: { nome_field: string, valore: string }[];
  nullable: boolean;
} & (ComboBox | RadioButton | TextField);

export type ContextDinamico = {
  chiamata_runtime?: { metodo: string, url: string, body?: any } | false;
} & ContextLavorazione

export type RaccoglitoreKit = {
  guidId: string;
  guidAree: string[];
  guidCanali: string[];
  guidFormato: string;
  guidIdPv: (string | undefined)[];
  titolo: string;
  filtro: Filtro[];
  declinazioni: Declinazione[];
  tipiDiExportInKit: OggettoTipiDiExport[];
  quantita: number;
  tipo: TIPO_KIT_DESIGN;
  filtroContesto: {
    titoloFiltro: string;
    condizioni: { valore: string, schemaScelto: string }[];
  }[];
  tags?: string[];
  // agggiungi files solo se tipo = MANUALE
  files?: FileItemKit[];
}


export type RUNTIME_KIT = {
  _id?: string;
  guidId: string;
  guidArea: string;
  filtro?: Filtro[];
  filtroContesto: any[]
  guidIdDesign: string;
  guidCanale: string;
  guidFormato: string;
  tipiDiExportInKit: OggettoTipiDiExport[];
  quantitaCopie: number;
  titolo: string;
  guidIdRaccoglitore: string;
  stato: STATO_COMBINAZIONI;
  idPromo: string;
  tipo: TIPO_KIT_DESIGN;
  /** Nome leggibile del kit (lib/produzione/nomeKit.ts): formato, insegna e area. Null senza nessuno dei tre. */
  nome?: string | null;
  nomeArea?: string;
  nomeCanale?: string;
  codiceArea?: string;
  codiceCanale?: string;
  promo?: any;
  webpliant?: ReferenzeIstanta[];
  declinazioni?: Declinazione[];
  inizioLavorazione?: Date,
  fineLavorazione?: Date,
  stato_lavorazione: STATO_LAVORAZIONE_KIT_RUNTIME;
  files?: FileItemKit[];
  /** Report operativo dell'import da storico, già adattato al tracciato del cliente. */
  origineStorico?: OrigineStorico;
  updatedAt?: Date;
  createdAt?: Date;
}
export type DESIGN_KIT = {
  _id?: string;
  guidId: string;
  guidArea: string;
  guidCanale: string;
  guidPv?: string;
  guidFormato: string;
  tipiDiExportInKit: OggettoTipiDiExport[];
  quantitaCopie: number;
  titolo: string;
  guidIdRaccoglitore: string;
  stato: STATO_COMBINAZIONI;
  nomeCanale?: string;
  nomeArea?: string;
  declinazioni?: Declinazione[];
  filtro?: Filtro[];
  filtroContesto: any[]
  tags?: string[];
  files?: FileItemKit[];
  tipo: TIPO_KIT_DESIGN;
};

export enum STATO_RICETTA {
  REVISIONARE = 'DA_REVISIONARE',
  PUBBLICARE = 'PUBBLICATA'
}

export enum TIPO_RICETTA {
  CORTA = 'CORTA',
  LUNGA = 'LUNGA'
}
export interface IngredienteRicettaCorta {
  nome_prodotto: string;
  ean: string;
  peso: number;
  unita_misura_peso: string;
  costo_per_unita_misura: number;
}
export interface IngredienteRicettaLunga {
  nome_prodotto: string;
  ean: string;
  quantita_necessaria: number;
  unita_misura_peso: string;
  costo_ingrediente_euro: number;
}
export interface Ricette {
  _id?: string;
  guid_id: string;
  titolo?: string;
  ingredienti?: Array<IngredienteRicettaCorta | IngredienteRicettaLunga>;
  procedimento?: string;
  tempo_in_secondi?: string;
  costo_in_euro?: string;
  stato?: STATO_RICETTA;
  tipo: TIPO_RICETTA;
  createdAt?: Date;
  updatedAt?: Date;
  abbinamento_vino?: {
    vini_abbinati: (ReferenzeIstanta & { approfondimento: ApprofondimentoVino })[] | string[];
    motivazione: string;
  };
  foto_ricetta: FotoRicetta[];
}

export interface ApprofondimentoVino {
  id?: string;
  cantina: string;
  nome: string;
  codice: string;
  anno?: number;
  vino?: string;
  dataCreazione?: string;
  dataPubblicazione?: string;
  provenienza?: string;
  colore?: string;
  profumo?: string;
  gusto?: string;
  tasso_alcolico?: string;
  temperatura_di_servizio?: string;
  abbinamenti?: string;
  dettagli_cantina?: string;
}
export interface FotoRicetta {
  id: string,
  main: boolean,
  id_olimpo_cloud: string,
  url: string,
  meta: any,
  prompt: string,
}

export type FileItemKit = {
  url?: string;
  url_download?: string;
  id: string;
  id_runtime: string;
  direttive: string;
  nome: string;
  nome_originale: string;
  isOptional: boolean;
  id_olimpo_cloud?: string;
  meta_olimpo_cloud: any;
  tipo_export: string;
  tipo_export_codice: string;
  blob?: string;
  mime?: string;
  error?: string;
  size?: number;
  pages?: number;
  log?: FileItemKitLog;
  nome_kit?: string;
  id_promo?: string;
  is_merged_group?: boolean;
  merged_group_id?: string;
  merged_file_ids?: string[];
  virtual_dir?: any;
  id_ordine_stampa?: string;
}

export type VirtualDirectory = {
  path: string;
  name: string;
  children?: VirtualDirectory[];
};

export type MergedGroupFile = FileItemKit & {
  is_merged_group: true;
  merged_group_id: string;
  merged_file_ids: string[];
  virtual_dir: string;
  id_ordine_stampa: string;
};

export type FileItemKitLog = {
  id: string;
  guid_kit_runtime: string;
  nome_file: string;
  data_registrazione: Date;
  versione: number;
  stato: STATO_LOG_FILE;
  logs?: Array<{
    messaggio: string;
    data_notifica: Date;
    azione: 'Upload' | 'Download' | 'Rifiutato' | 'Accettato';
    utente_notifica?: string;
    dettagli_aggiuntivi?: Record<string, any>;
  }>;
}




export interface Filtro {
  titoloFiltro: string;
  condizioni: Condizione[];
}
export interface Condizione {
  nome_field: string;
  operatore: string;
  valore: string;
  idAddestramento: string;
}

export interface Proprieta {
  idChiave: number;
  valore: string;
}

export type Declinazione = {
  titolo: string;
  proprieta: Proprieta[];
  filtri: Filtro[];
}


export type OggettoTipiDiExport = {
  tipoDiExportGuidID: string;
  filtro?: Filtro[] | null;
  codice?: string;
  /** Nome del tipo di export: dice se e' quello di Correggo (eExportCorreggo). */
  nome?: string;
  useWebhook?: boolean;
  webhookEvents?: string;
};



export type FileTreeMeta = {
  description: string;
  timestamp: string;
  version: string;
};

export type FileTreeAction = {
  commands: TIPO_COMANDO_CONTRATTO_TIPOGRAFIA[];
  dirname?: string[];
  permissions?: string;
  meta?: FileTreeMeta;
  log?: string;
};

export type FileTreeNode = {

  priority: number;
  conditions: FileTreeCondition[];
  on_respect_condition: FileTreeAction;
  on_error: FileTreeAction;
  fallback: {
    action: string;
    dirname?: string;
  };
  filetree?: FileTreeNode[];
};

export type RootFileTree = {
  dictionary?: {
    [key: string]: string;
  }
  root: string;
  root_file_tree: FileTreeNode[];
};

export type CompiledField = {
  // PostgreSQL / DB format (snake_case)
  paragraph_name?: string;
  label_name?: string;
  // ISTANTA format (camelCase) — used in the material arrival flow
  paragraphName?: string;
  labelName?: string;
  content?: any;
}



export type LoghiReferenza = {
  guidId: string;
  sigla: string;
  tipo: number;
}
export interface ReferenzeIstanta {
  _id: string;
  contextTracciato: any;
  contextPromo: any;
  visibile?: boolean;
  id: string;
  guidIdKitRuntime: string;
  compiledFields: CompiledField[];
  deletedFields: string[];
  /** Nome del link InDesign e guidId dell'asset Olimpo per ogni foto (guidId assente finché l'upload non è confermato). */
  foto: Array<{ nome: string; guidId?: string }>;
  fotoGruppo?: string;
  meccanica: string;
  codiceBox: string;
  fotoExtra: LoghiReferenza[];
  groupElements: Array<DataFields>;
  dataFields: DataFields;
  contenutiAggiuntivi?: ContenutoAggiuntivoReferenza[];
  validoDal?: string;
  validoAl?: string;
  idPromo?: string;
  fotoSingolaForzata?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
  // Campi posizione InDesign (nella root)
  pag?: number;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  wPage?: number;
  hPage?: number;
  percIngombro?: number;
  aspectRatio?: number;
}


/**
 * Un record del listino della GDO, come lo restituisce il suo sistema di storico.
 * I campi dipendono dal cliente: li interpreta solo la sua agenzia lib.
 */
export type RecordListino = Record<string, unknown>;

/**
 * Cosa ha deciso l'operatore su un box fantasma: o lo ha compilato a mano, una
 * referenza per codice del DNA, oppure lo ha ignorato di proposito e il box resta
 * nel volantino senza dato a sistema. Delle due, FP deve sapere quale.
 */
export interface FantasmaDeciso {
  groupId?: number;
  pag?: number;
  dna?: string;
  ignorato: boolean;
  referenze: RecordListino[];
}

/**
 * L'esito dell'importazione da storico su una lavorazione. La sua presenza dice
 * che il kit e stato recuperato dallo storico: sono le referenze a ereditarlo dal
 * kit, non il contrario, quindi non c'e niente da marcare riga per riga.
 */
export interface ImportStorico {
  report?: OrigineStorico;
  /** Quando e arrivato l'ultimo invio del plugin. */
  importatoIl: string;
  nomeFile?: string;
  /** A listino ma senza un box nel volantino: non hanno una referenza a sistema. */
  nonImpaginate: RecordListino[];
  /** L'operatore ha proseguito lasciando le non impaginate da sistemare. */
  lasciapassareNonImpaginate: boolean;
  /**
   * Nel volantino ma non a listino, compilate a mano dall'operatore. Si tiene il
   * codice box perche e con quello che si ritrovano tra le referenze del kit.
   */
  fuoriListino: Array<{ codiceBox: string; pag?: number; codice?: string; descrizione?: string }>;
  /** Box fuori listino che l'operatore ha deciso di ignorare: nessuna referenza creata. */
  fuoriListinoIgnorati: number;
  /** Quanti box ha letto il plugin nel volantino. Assente sugli import precedenti. */
  boxNelVolantino?: number;
  /** Quante referenze sono arrivate dal listino. Assente sugli import precedenti. */
  referenzeDaListino?: number;
  /** Ogni box fuori listino, compilato o ignorato, con cosa c'era scritto. Assente sugli import precedenti. */
  boxFuoriListino?: BoxFuoriListino[];
}

/** Un record di listino pronto per essere mostrato nel report dell'import da storico. */
export interface ReferenzaReportStorico {
  codice: string;
  descrizione: string;
  campi: Array<{ label: string; valore: string }>;
}

/** Un box del volantino che non aveva riscontro nel listino. */
export interface BoxReportStorico {
  codiceBox: string;
  pag?: number;
  ignorato: boolean;
  testoBox: string[];
  referenze: ReferenzaReportStorico[];
}

/** Dati operativi dell'import da storico, condivisi fra server e dettaglio produttivo. */
export interface OrigineStorico {
  importatoIl: string;
  nomeFile?: string;
  boxNelVolantino?: number;
  referenzeDaListino?: number;
  nonImpaginate: ReferenzaReportStorico[];
  lasciapassareNonImpaginate: boolean;
  totaleFuoriListino: number;
  fuoriListinoIgnorati: number;
  boxFuoriListino: BoxReportStorico[];
}

/** Un box fuori listino come resta nel report: cosa c'era nel volantino e cosa si e deciso. */
export interface BoxFuoriListino {
  groupId?: number | string;
  dna?: string;
  pag?: number;
  /** Ignorato di proposito: resta nel volantino senza referenza a sistema. */
  ignorato: boolean;
  /** Il testo letto nel box: e l'unico modo per capire di che prodotto si parlava. */
  testoBox: string[];
  /** Le referenze compilate a mano dall'operatore, vuote se il box e stato ignorato. */
  referenze: RecordListino[];
}

/** Cosa manca per poter accettare un fantasma: una riga per campo mancante. */
export interface FantasmaIncompleto {
  groupId?: number;
  pag?: number;
  /** Indice della referenza dentro il box, 1-based: e come la vede l'operatore. */
  referenza?: number;
  campi: string[];
  motivo: string;
}

export type FotoGruppoReferenze = {
  id: string;
  guidIdOlympo: string;
  codiceReferenza: string;
  idArea?: string;
  idCanale?: string;
};

export type DataFields = {
  descrizione_uno?: string;
  descrizione_due?: string;
  descrizione_tre?: string;
  context_promo?: string[];
  context_tracciato?: string[];
  codice_referenza?: string;
  ean_referenza?: string;
  descrizione_peso?: number;
  scatto_codice?: string
  descrizione_unita_misura?: string;
  [key: string]:
  | string
  | number
  | boolean
  | string[]
  | { codice: string; descrizione: string }[]
  | undefined;
};

export interface ContenutoAggiuntivoReferenza {
  titolo?: string;
  guidId: string;
  contenuto: {
    descrizione: string;
    logo?: string;
    logoUrl?: string;
    sfondoLogo?: string;
  };
  regole: {
    value: string;
    field: string;
    operator: "equal" | "not-equal" | "greater-than" | "less-than" | "contains" | "startsWith" | "endsWith";
  }[];
}



/**
 * Mappa che, in base al tipo di interazione, determina
 * quali campi siano effettivamente disponibili.
 */
type FieldsByInteractionType = {
  [key in InteractionType]: FieldType[];
};

export const fieldsByInteractionType: FieldsByInteractionType = {
  [InteractionType.WORKSPACE]: [
    FieldType.CANALE,
    FieldType.PUNTO_VENDITA,
    FieldType.AREA,
  ],
  [InteractionType.PAGES]: [
    FieldType.CANALE,
    FieldType.PUNTO_VENDITA,
    FieldType.RICORRENZA,
    FieldType.DATA_SCADENZA,
    FieldType.AREA,
  ],
  [InteractionType.SECTION]: [
    FieldType.CANALE,
    FieldType.PUNTO_VENDITA,
    FieldType.RICORRENZA,
    FieldType.AREA,
    FieldType.DATA_SCADENZA,
    FieldType.REFERENZE,
  ],
  [InteractionType.SINGLE_SERVICE]: [
    FieldType.CANALE,
    FieldType.PUNTO_VENDITA,
    FieldType.RICORRENZA,
    FieldType.AREA,
    FieldType.DATA_SCADENZA,
  ],
};
interface GroupByOption {
  [key: string]: string;
}




export interface ConfigurazioneCampoPersonalizzato {
  azione: "sostituisci" | "aggiungi" | "rimuovi";
  campoDestinazione?: string;
  posizione?: string;
  solo_valore?: boolean;
  html_puro?: boolean;
}

export interface Azione {
  nome: string;
  campi: { [campo: string]: ConfigurazioneCampoPersonalizzato };
}

export type CondizioniRefStruttura = {
  nome_campo: string;
  operatore: "equal" | "not-equal" | "greater-than" | "less-than" | "contains" | "not-contains" | "startsWith" | "endsWith";
  valore: string
}
export interface Struttura {
  id?: number;
  tag: string;
  classi_css?: (string | ClassiCssCondizionali)[];
  figli?: (Struttura | string)[];
  root?: boolean;
  attributi?: { [key: string]: string | undefined | {} };
  contenuto?: string;
  condizioni?: CondizioniRefStruttura[];
  filtri_html?: string[];
  html_puro?: boolean;
  inietta_classi_css?: Array<{
    tag: string;
    classi_css: string[];
  }>;
  divisione_contenuto?: {
    actions: Array<{
      comportamento: string;
      charachter?: string;
      tag: string;
    }>;
  };
  inietta_tag?: Array<{
    tag_to_find: string;
    tag_to_insert: string;
  }>;
  deleted_field?: string[];
}

export type ClassiCssCondizionali = {
  nome_campo: string;
  operatore: "equal" | "not-equal" | "greater-than" | "less-than" | "contains" | "startsWith" | "endsWith";
  valore: string;
  classi_css: string[];
}

export interface StileBoxReferenza {
  id?: number;
  nome_stile: string;
  condizioni: { nome_campo: string; valori: string[] }[] | string;
  struttura: Struttura;
  azioni?: Azione[];
}

export type ConfigWebpliant = {
  css_text: string;
  color_gdo: string;
  guidId: string;
  icona_pagina: string;
  logo_header: Array<LoghiInsegne>;
  stili: StileBoxReferenza[];
  stili_minimal?: StileBoxReferenza[];
  data_fields_refs: {
    expected_input: string;
    expected_output: string;
    core?: boolean;
  }[];
  data_fields_files?: string[];
  meta_volantino: {
    title: string;
    description: string;
  };
};

export type DataWebPliant = {
  webpliant: Array<PaginaWebPliant>;
  sitemap: SitemapType[];
  idWorkspace: string;
  idArea: string;
  idCanale: string;
  idGDO: string;
  idPV: string;
  nomeWorkspace?: string;
}

export type PaginaWebPliant = {
  id: string;
  nome: string;
  tipo: TIPO_PAGINA;
  struttura: PageLayoutItem[];
  settings?: {
    mostra_menu_laterale?: boolean;
    policy?: PolicyDiVisualizzazioneType;
  };
}
export interface SitemapType {
  id: string;
  titolo: string;
  pagine_collegate: Array<{
    id: string;
    titolo: string;

  }>;
  link_esterno?: string;
  impostazioni_avanzate: {
    show?: boolean;
    mostra_menu_laterale?: boolean
  };
}

export type LoghiInsegne = {
  url: string;
  base64: string;
  idCanale: string;
  idArea: string;
  idPv: string;
}
/**
 * Enumeratore con i possibili tipi di interazione
 * che determinano quali campi di Policy sono disponibili.
 */


interface DateFilterValue {
  operator: "equals" | "not_equals" | "greater_than" | "less_than" | "contains" | "not_contains";
  date: string;
}
/**
 * Singolo "campo regola": inclusione o esclusione di un certo tipo con un certo valore
 */
interface PolicyItem {
  tipo: FieldType;
  /**
   * Per campi semplici (es: AREA) sarà una stringa (id area).
   * Per RICORRENZA, gestiremo un oggetto serializzato in JSON.
   */
  valore: string | DateFilterValue;
  operatore?: OperatorOption["value"];
}

/**
 * Singola regola (può contenere array di inclusione ed esclusione)
 */
interface PolicyRegola {
  inclusione: PolicyItem[];
  esclusione: PolicyItem[];
}

/**
 * Struttura complessiva della policy di visualizzazione
 */
export interface PolicyDiVisualizzazioneType {
  locked: boolean;
  visualizzazione: PolicyRegola[];
  filtri_contenuto: PolicyRegola[];
}


export type OperatorOption = {
  value: "equals" | "not_equals" | "greater_than" | "less_than" | "contains" | "not_contains";
  label: string;
};

export const operatorOptions: OperatorOption[] = [
  { value: "equals", label: "Uguale a" },
  { value: "not_equals", label: "Diverso da" },
  { value: "greater_than", label: "Maggiore di" },
  { value: "less_than", label: "Minore di" },
  { value: "contains", label: "Contiene" },
  { value: "not_contains", label: "Non contiene" },
];
export interface FilterCondition {
  field: string;
  operator: string;
  value: string;
  priority?: number;
}


export interface FilterConditionContesto {
  nome_field: string;
  operator: string;
  user_value: string;
}

export interface ForcedStyles {
  campi: string[];
  backgroundColor: string;
  margin: string;
  padding: string;
  border: string;
  borderRadius: string;
  width: string;
  height: string;
  textAlign: string;
  color: string;
}

export type Logo = {
  srcLogoCarosello: string;
  width: string;
  height: string;
  posizione: "top" | "bottom" | "left" | "right";
}

export type AttributiCaroselloWebpliant = {
  id?: string;
  title?: string;
  subtitle?: string;
  backgroundColor?: string;
  backgroundImage?: string;
  pulsante_mostra_tutto?: {
    active: boolean;
    label: string;
    idPaginaCollegata: string;
  };
  inVisibilita?: boolean;
  filters?: FilterCondition[];
  filtersNew?: Array<FilterCondition[]>;
  filtriContesto?: FilterConditionContesto[];
  options?: {
    carouselType?: "normal" | "groupedby";
    carouselTypeField?: string;
    validita?: {
      auto?: boolean;
      validitaDal?: boolean;
      validitaAl?: boolean;
      color?: string;
    };
    forcedStyles?: ForcedStyles[];
    forzaturaBox?: string;
  };
  logo?: Logo;
  filtroContesto?: any;
  images?: {
    src: string;
    alt: string;
  }[];
};

export type AttributiBannerWebpliant = {
  banner: string | ArrayBuffer | null | undefined;
  bannerTitle: string;
  bannerText: string;
}

// Tipo base per tutti gli elementi del layout
export type BasePageLayoutItem = {
  id: string;
  parentId: string;
  user_locked: {
    locked: boolean;
    user_id: string;
  };
  duration?: {
    id_promo?: string;
    start_date?: Date;
    end_date?: Date;
  }
  children?: PageLayoutItem[];
  policy: PolicyDiVisualizzazioneType;
  is_hybrid?: boolean;
  alias?: string;
  keyframes?: Keyframe[];
};

// Tipi specifici per ogni elemento
export type CarouselLayoutItem = BasePageLayoutItem & {
  type: "carousel";
  content: AttributiCaroselloWebpliant;
};

export type VideoLayoutItem = BasePageLayoutItem & {
  type: "video";
  content: any;
};

export type TextLayoutItem = BasePageLayoutItem & {
  type: "text";
  content: any;
};

export type RowLayoutItem = BasePageLayoutItem & {
  type: "row";
  content: any;
};

export type ImageLayoutItem = BasePageLayoutItem & {
  type: "image";
  content: any;
};

export type ColumnLayoutItem = BasePageLayoutItem & {
  type: "col";
  content: any;
};

export type RicettaAILayoutItem = BasePageLayoutItem & {
  type: "ricetta_ai";
  content: any;
};

export type SpaceLayoutItem = BasePageLayoutItem & {
  type: "space";
  content: any;
};

export type GrigliaReferenzeLayoutItem = BasePageLayoutItem & {
  type: "griglia_referenze";
  content: any;
};

export type RuotaDellaFortunaLayoutItem = BasePageLayoutItem & {
  type: "ruota_della_fortuna";
  content: any;
};

export type HTMLLayoutItem = BasePageLayoutItem & {
  type: "html";
  content: any;
};

export type BannerLayoutItem = BasePageLayoutItem & {
  type: "banner";
  content: AttributiBannerWebpliant;
};

export type PDFVolantinoLayoutItem = BasePageLayoutItem & {
  type: "pdf_volantino";
  content: any;
};

// Unione di tutti i tipi di layout
export type PageLayoutItem =
  | CarouselLayoutItem
  | VideoLayoutItem
  | TextLayoutItem
  | RowLayoutItem
  | ImageLayoutItem
  | ColumnLayoutItem
  | RicettaAILayoutItem
  | SpaceLayoutItem
  | GrigliaReferenzeLayoutItem
  | RuotaDellaFortunaLayoutItem
  | HTMLLayoutItem
  | BannerLayoutItem
  | PDFVolantinoLayoutItem;


export type TimelinePromoItem = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  color?: string;
  disabled?: boolean;
  idPromo: string;
  combinazioni?: number
}

export type TraduzioniAttributes = {
  id_Traduzioni?: string;
  testoOriginale_Traduzioni: string;
  testoTraduzione_Traduzioni: string;
  lingua_Traduzioni: string;
  tipo_Traduzioni: string;
  stato_Traduzioni: string;
  createdat?: Date;
  updatedat?: Date;
};

export interface WishlistWebpliantAttributes {
  id_whishlistwepliant: string;
  idcanale_whishlistwepliant: string;
  idarea_whishlistwepliant: string;
  idpv_whishlistwepliant: string;
  meta_whishlistwepliant: any;
  idpagina_whishlistwepliant: string;
  idworkspace_whishlistwepliant: string;
}
// lib/types.ts

// Tipo per un singolo elemento del menu
export interface MenuItem {
  icon?: string;
  pathname?: string;
  title: string;
  subMenu?: MenuItem[];
  disabled?: boolean;
  start_page?: boolean;
  /**
   * Area del menu scelta dall'amministratore, se diversa da quella della pagina nel catalogo.
   * Non si chiama `sezione`: quella chiave distingue le intestazioni d'area (eSezioneMenu).
   */
  area?: SezionePagina;
}

// Tipo per un separatore (stringa)
export type MenuSeparator = string;

/** Intestazione di una sezione di primo livello del menu (Produzione, Visualizzazione...). */
export interface MenuSezione {
  sezione: SezionePagina;
  title: string;
}

// Tipo per un elemento del menu: una voce, l'intestazione di un gruppo (stringa) o di una sezione
export type MenuElement = MenuItem | MenuSeparator | MenuSezione;

// Tipo per i ruoli GDO specifici
export type GdoRole =
  | "GDO_DEVELOPER"
  | "GDO_ADMIN"
  | "GDO_RESPONSABILE_VENDITE"
  | "GDO_MANAGER"
  | "GDO_OPERATORE"
  | "GDO_VIEWER"
  | "GDO_AI_SPECIALIST";

// Tipo per i tipi di utenti tradizionali
export type TraditionalUserType =
  | "SUPERADMIN"
  | "AGENZIA"
  | "ADMIN"
  | "PUNTOVENDITA";

// Tipo per tutti i tipi di utenti
export type UserType = TraditionalUserType | "GDO";

// Tipo per la struttura del menu GDO (oggetto con ruoli)
export type GdoMenuStructure = {
  [key: string]: MenuElement[]
};

// Tipo per la struttura del menu tradizionale (array)
export type TraditionalMenuStructure = MenuElement[];

// Tipo per la struttura completa del menu
export interface MenuStructure {
  TIPO_UTENTI: {
    [K in TraditionalUserType]: TraditionalMenuStructure;
  } & {
    GDO: GdoMenuStructure;
  };
}

export interface GDOWhatsappPresetAttributes {
  id_gdowhatsappreset?: string;
  id_template_gdowhatsappreset: string;
  nome_preset_gdowhatsappreset: string;
  is_default_gdowhatsappreset: boolean;
  hash_gdowhatsappreset: string;
  json_meta_gdowhatsappreset: any;
  createdat?: Date;
  updatedat?: Date;

}

export interface GDOWhatsappNumbersAttributes {
  id_gdowhatsappnumbers?: string;
  id_gdo_gdowhatsappnumbers: string;
  id_numero_whatsapp_gdowhatsappnumbers: string;
  display_name_gdowhatsappnumbers: string;
  stato_gdowhatsappnumbers: STATO_GDO_WHATSAPP_NUMBER;
  whatsapp_business_account_id_gdowhatsappnumbers: string | undefined;
  provider_gdowhatsappnumbers: PROVIDER_WHATSAPP;
  access_token_gdowhatsappnumbers: string | undefined;
  verify_token_gdowhatsappnumbers: string | undefined;
  createdat?: Date;
  updatedat?: Date;
}

export interface GDOWhatsappMessageAttributes {
  id_gdowhatsappmessage?: string;

  // Conversation context
  id_conversation_gdowhatsappmessage: string;

  // Message routing
  direction_gdowhatsappmessage: "in" | "out"; // inbound webhook vs outbound API
  status_gdowhatsappmessage: "sent" | "delivered" | "read" | "failed";

  // WhatsApp message metadata
  provider_msg_id_gdowhatsappmessage?: string; // WhatsApp message ID
  from_gdowhatsappmessage?: string; // number that sends (only inbound)
  to_gdowhatsappmessage?: string;   // destination (only outbound)

  // Message type
  type_gdowhatsappmessage: "text" | "template" | "image" | "doc";

  // Template info (OUTBOUND only)
  template_name_gdowhatsappmessage?: string;
  template_preset_name_gdowhatsappmessage?: string;
  msg_lang_gdowhatsappmessage?: string;   // es: "it", "en", "en_US"

  // Content (varia in base al tipo)
  msg_text_gdowhatsappmessage?: string; // text.body
  media_url_gdowhatsappmessage?: string; // image.url | document.url
  media_mimetype_gdowhatsappmessage?: string;
  media_sha256_gdowhatsappmessage?: string;
  media_filename_gdowhatsappmessage?: string; // only for documents

  // JSON payload (raw WhatsApp full body)
  payload_json_gdowhatsappmessage: string; // sempre raw JSON per debug

  // Token usage (per AI / NLP)
  tokens_gdowhatsappmessage?: number;

  // Errori WhatsApp
  error_code_gdowhatsappmessage?: string;
  error_msg_gdowhatsappmessage?: string;

  createdat?: Date;
  updatedat?: Date;
}
// id bigint NOT NULL DEFAULT nextval('wa_conversations_id_seq':: regclass),
// id_cliente integer NOT NULL,
//   id_utente bigint NOT NULL,
//     window_open_at timestamp without time zone NOT NULL,
//       window_expires_at timestamp without time zone NOT NULL,
//         last_dir wa_direction NOT NULL,
//           is_open smallint NOT NULL DEFAULT 1,
//             open_flag smallint GENERATED ALWAYS AS(
export interface GDOWhatsappConversationAttributes {
  id_gdowhatsappconversation?: string;
  id_gdo_gdowhatsappconversation: string;
  id_utente_gdowhatsappconversation: string;
  finestra_aperta_gdowhatsappconversation: Date;
  finestra_scadenza_gdowhatsappconversation: Date;
  last_direction_gdowhatsappconversation: "in" | "out";
  is_open_gdowhatsappconversation: boolean;
  createdat?: Date;
  updatedat?: Date;
}


export type HeaderFormat = "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";
export type ButtonKind = "NONE" | "QUICK_REPLY" | "CTA";
export type CtaType = "URL" | "PHONE_NUMBER";


export type QuickReply = { type: "QUICK_REPLY"; text: string };
export type Cta =
  | { type: "URL"; text: string; url?: string; phone_number?: never }
  | { type: "PHONE_NUMBER"; text: string; phone_number?: string; url?: never };


export type WhatsAppTemplateComponent =
  | {
    type: "HEADER";
    format?: "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";
    text?: string;
    example?: { header_text?: string[]; header_handle?: string[] };
  }
  | {
    type: "BODY";
    text: string;
    example?: { body_text: string[][] };
  }
  | {
    type: "FOOTER";
    text: string;
  }
  | {
    type: "BUTTONS";
    buttons: (
      | { type: "QUICK_REPLY"; text: string }
      | { type: "URL"; text: string; url: string }
      | { type: "PHONE_NUMBER"; text: string; phone_number: string }
      | { type: "COPY_CODE"; text: string; code: string }
    )[];
  };


export interface WhatsAppTemplateLanguage {
  code: string; // es. 'it', 'en_US'
  policy?: "deterministic" | "fallback";
}


export interface WhatsAppTemplate {
  name: string;
  language: WhatsAppTemplateLanguage;
  status?: STATO_GDO_WHATSAPP_TEMPLATE;
  category?: CATEGORIA_TEMPLATE_WHATSAPP;
  components: WhatsAppTemplateComponent[];
  namespace?: string;
  id?: string;
  created_at?: string | Date;
  updated_at?: string | Date;
  preview_url?: string;
  variables?: Record<string, any>;
  parameter_format: string;
}
export interface GDOWhatsappTemplateAttributes {
  id_gdowhatsapptemplate?: string;
  id_gdo_gdowhatsapptemplate: string;
  nome_template_gdowhatsapptemplate: string;
  lingua_template_gdowhatsapptemplate: string;
  json_meta_gdowhatsapptemplate: WhatsAppTemplate;
  categoria_template_gdowhatsapptemplate: CATEGORIA_TEMPLATE_WHATSAPP;
  stato_meta_gdowhatsapptemplate: STATO_GDO_WHATSAPP_TEMPLATE;
  createdat?: Date;
  updatedat?: Date;
}


// ===========================
// DEVICE WEBSOCKET TYPES
// ===========================

/**
 * Payload inviato dal dispositivo per heartbeat
 */
export interface DeviceHeartbeatPayload {
  timestamp: number;
}

/**
 * Payload inviato dal dispositivo quando cambia slide
 */
export interface DeviceSlideChangePayload {
  slideIndex: number;
  totalSlides: number;
  slideName?: string;
  slideUrl?: string;
}

/**
 * Payload di risposta per autenticazione riuscita
 */
export interface DeviceAuthSuccessPayload {
  deviceId: string;
  deviceName: string;
  serverTime: number;
}

/**
 * Payload di risposta per errore autenticazione
 */
export interface DeviceAuthErrorPayload {
  message: string;
}

/**
 * Payload di acknowledge heartbeat
 */
export interface DeviceHeartbeatAckPayload {
  timestamp: number;
  serverTimestamp: number;
  latencyMs: number;
}

/**
 * Payload per stato dispositivo inviato alla UI di gestione
 */
export interface PVDeviceStatusPayload {
  deviceId: string;
  deviceName: string;
  isConnected: boolean;
  latencyMs?: number;
  currentSlideIndex?: number;
  totalSlides?: number;
  slideName?: string;
  slideUrl?: string;
  lastUpdate: number;
}

/**
 * Payload per sottoscrizione/disiscrizione a punto vendita
 */
export interface PVSubscribePayload {
  pvId: string;
}

// ===========================
// OLYMPUS POLICY TYPES
// ===========================

/**
 * Nodo dell'albero dei ruoli nella policy utente di Olympus.
 *
 * La struttura è ricorsiva e scalabile per qualsiasi gerarchia organizzativa:
 * - nodeType   : tipo del nodo (es. "Settore", "Reparto", "Area" per Coopfi)
 * - nodeValue  : valore del nodo (es. "RAA", "OF", "SMK")
 * - children   : sotto-nodi figli (stessa struttura, ricorsivo)
 * - codificaFICO : codifica ufficiale FICO del nodo (presa dall'organigramma)
 */
export interface OlympusUserPolicyRuolo {
  nodeType: string;
  nodeValue: string;
  codificaFICO: string;
  children: OlympusUserPolicyRuolo[];
}


export interface TracciatoConfronto {
  guidIdTracciato: string,
  guidIdArea: string,
  guidIdCanale: string,
  records: Array<Record<string, string>>
}

export interface ResultConfrontoItem {
  primario: TracciatoConfronto,
  secondario?: TracciatoConfronto,
  uscenti: number,
  entranti: number,
  inalterati: number,
  alterati: number
}

// ─── Dynamic Report System ────────────────────────────────────────────────────

export interface KpiCardItem {
  label: string;
  value: number;
  color?: 'green' | 'red' | 'blue' | 'amber' | 'slate';
  unit?: string;
  icon?: string;
}

interface _TracciatoWidgetBase {
  id: string;
  title: string;
  description?: string;
  badge?: string;
  gridSpan?: 1 | 2 | 3 | 4;
}

export interface TracciatoWidgetKpiGrid extends _TracciatoWidgetBase {
  type: 'kpi_grid';
  items: KpiCardItem[];
}

export interface TracciatoWidgetChart extends _TracciatoWidgetBase {
  type: 'bar_chart' | 'pie_chart';
  labels: string[];
  datasets: Array<{
    label: string;
    data: number[];
    backgroundColor?: string | string[];
  }>;
}

export interface TracciatoWidgetLineChart extends _TracciatoWidgetBase {
  type: 'line_chart';
  labels: string[];
  datasets: Array<{
    label: string;
    data: number[];
    borderColor?: string;
    backgroundColor?: string;
  }>;
}

export interface TracciatoWidgetTable extends _TracciatoWidgetBase {
  type: 'table';
  columns: Array<{ key: string; label: string }>;
  rows: Record<string, string | number>[];
}

export interface TracciatoWidgetGroupedTableRow {
  codice: string;
  descrizione: string;
  tipo: 'singolo' | 'gruppo';
  tipo_evento: string;
  prestazione: string;
  prezzo_continuo: string;
  prezzo: string;
  tema: string;
  txt_sconto: string;
  /** Il format della referenza, quando la tabella ha la sua colonna (`labelFormat`). */
  format?: string;
  subCodici?: {
    codice: string,
    descrizione: string
  }[];
}

export interface TracciatoWidgetGroupedTableGroup {
  reparto: string;
  rows: TracciatoWidgetGroupedTableRow[];
}

export interface TracciatoWidgetGroupedTable extends _TracciatoWidgetBase {
  type: 'grouped_table';
  /** Intestazione della colonna del format, per esempio "Format 1"; assente = tabella senza la colonna. */
  labelFormat?: string;
  groups: TracciatoWidgetGroupedTableGroup[];
  totalCount: number;
}

export interface TracciatoWidgetCallout extends _TracciatoWidgetBase {
  type: 'callout';
  message: string;
  severity?: 'info' | 'warning' | 'success' | 'error';
  icon?: string;
}

export interface TracciatoWidgetReferenzeSplitTable extends _TracciatoWidgetBase {
  type: 'referenze_split_table';
  columns: Array<{ key: string; label: string }>;
  singoli: Record<string, string | number>[];
  gruppi: Record<string, string | number>[];
}

export interface TracciatoWidgetDualPieChart extends _TracciatoWidgetBase {
  type: 'dual_pie_chart';
  /** Etichetta per il grafico "prima" (momento primario) */
  labelA: string;
  /** Etichetta per il grafico "dopo" (momento secondario) */
  labelB: string;
  labels: string[];
  colors: string[];
  dataA: number[];
  dataB: number[];
}

export interface TracciatoFieldChange {
  /** Chiave del campo nel record (es. 'prezzo_promo', 'tipo_evento') */
  campo: string;
  /** Etichetta human-friendly del campo */
  label: string;
  /** Valore nel momento primario */
  valoreA: string;
  /** Valore nel momento secondario */
  valoreB: string;
  /** True se il campo è numerico (prezzi, punti, pezzi) */
  isNumeric: boolean;
  /** Delta numerico (B − A), null se non parsabile */
  delta: number | null;
  /** Es. "+12%" o "−5%", null se non calcolabile */
  deltaPercent: string | null;
}

export type TracciatoWidgetPriceDiffCellValue = string | number | boolean | null | undefined;

export type TracciatoWidgetPriceDiffExtraFields = Record<string, TracciatoWidgetPriceDiffCellValue>;

export interface TracciatoWidgetPriceDiffExtraColumn<TExtraFields extends TracciatoWidgetPriceDiffExtraFields = TracciatoWidgetPriceDiffExtraFields> {
  key: Extract<keyof TExtraFields, string>;
  label: string;
}

export interface TracciatoWidgetPriceDiffRow<TExtraFields extends TracciatoWidgetPriceDiffExtraFields = TracciatoWidgetPriceDiffExtraFields> {
  descrizione?: string;
  codice: string;
  reparto: string;
  tipo: 'singolo' | 'gruppo';
  /** Campi aggiuntivi specifici dell'agenzia lib, renderizzati tramite extraColumns */
  extraFields?: TExtraFields;
  /** Elenco dei campi che risultano modificati tra primario e secondario */
  changes: TracciatoFieldChange[];
}

export interface TracciatoWidgetPriceDiff<TExtraFields extends TracciatoWidgetPriceDiffExtraFields = TracciatoWidgetPriceDiffExtraFields> extends _TracciatoWidgetBase {
  type: 'price_diff';
  labelA: string;
  labelB: string;
  /** Colonne aggiuntive da mostrare per i campi presenti in row.extraFields */
  extraColumns?: TracciatoWidgetPriceDiffExtraColumn<TExtraFields>[];
  rows: TracciatoWidgetPriceDiffRow<TExtraFields>[];
}

export interface TracciatoWidgetScoreboardCodiceRow {
  codice: string;
  percentualeIntegra: number;
  score: number;
  inalterati: number;
  uscenti: number;
  entranti: number;
  modificati: number;
  totale: number;
  audit?: TracciatoWidgetScoreAudit[];
}

export interface TracciatoWidgetScoreAudit {
  type: 'info' | 'warn' | 'danger' | 'critical';
  message: string;
  params?: Record<string, unknown> | null;
}

export interface TracciatoWidgetScoreboardRow {
  reparto: string;
  percentualeIntegra: number;
  score: number;
  inalterati: number;
  uscenti: number;
  entranti: number;
  modificati: number;
  totale: number;
  codici?: TracciatoWidgetScoreboardCodiceRow[];
  hasTerremoto?: boolean;
  audit?: TracciatoWidgetScoreAudit[];
}

export interface TracciatoWidgetScoreboard extends _TracciatoWidgetBase {
  type: 'scoreboard';
  rows: TracciatoWidgetScoreboardRow[];
  totalScore: number;
}

export type TracciatoReportWidget =
  | TracciatoWidgetKpiGrid
  | TracciatoWidgetChart
  | TracciatoWidgetLineChart
  | TracciatoWidgetTable
  | TracciatoWidgetCallout
  | TracciatoWidgetReferenzeSplitTable
  | TracciatoWidgetDualPieChart
  | TracciatoWidgetPriceDiff
  | TracciatoWidgetScoreboard
  | TracciatoWidgetGroupedTable;

export interface TracciatoReportCanaleAreaView {
  guidCanale: string;
  guidArea: string;
  nomeCanale: string;
  nomeArea: string;
  label: string;
  widgets: TracciatoReportWidget[];
  /**
   * Variante dei widget da usare SOLO per l'esportazione PDF, calcolata dall'agenzia lib
   * (regole specifiche del cliente, es. Coopfi esclude alcuni temi dalle liste).
   * Presente solo se differisce da `widgets`; la vista a schermo usa sempre `widgets`.
   */
  widgetsPdf?: TracciatoReportWidget[];
}

export interface TracciatoReport {
  title: string;
  subtitle?: string;
  generatedAt: string;
  widgets: TracciatoReportWidget[];
  /** Variante di `widgets` per il solo PDF (vedi TracciatoReportCanaleAreaView.widgetsPdf). */
  widgetsPdf?: TracciatoReportWidget[];
  viewsPerCanaleArea?: TracciatoReportCanaleAreaView[];
}

export interface SavedPromoScoreboard {
  id: string;
  idPromo: string;
  promoNome: string;
  computedAt: string;
  report: TracciatoReport;
}

export interface CategoryScoreboardTimeline {
  promos: Array<{
    id: string;
    nome: string;
    computedAt: string;
    validaDal?: string;
    validaAl?: string;
  }>;
  series: Array<{
    reparto: string;
    data: (number | null)[];
    average: number;
  }>;
  canaleAreaSeries: Array<{
    key: string;
    guidCanale: string;
    guidArea: string;
    label: string;
    average: number;
    series: Array<{
      reparto: string;
      data: (number | null)[];
      average: number;
    }>;
  }>;
  settoriNomi: string[];
}

export interface SavedReportConfrontoSummary {
  id: string;
  idPromo: string;
  reportTitle: string;
  reportSubtitle?: string;
  createdAt: string;
}

export interface SavedReportConfronto extends SavedReportConfrontoSummary {
  tracciatiIds: string[];
  context: ContextConfronto[];
  istantaResult: ResultConfrontoItem[];
  report: TracciatoReport;
}

// ── Query Engine ──────────────────────────────────────────────────────────────

export type PromoFilterQuery =
  | { type: "all" }
  | { type: "by_ids"; ids: string[] }
  | { type: "date_range"; from: string; to: string }
  | { type: "name_pattern"; pattern: string };

export type MomentoSelectorQuery =
  | { type: "all_confronti" }
  | { type: "first_per_promo" }
  | { type: "last_per_promo" }
  | { type: "index_per_promo"; n: number };

export type AggregazioneQuery = "merged" | "per_promo" | "trend";

export interface TracciatoQueryRequest {
  promoFilter: PromoFilterQuery;
  momentoSelector: MomentoSelectorQuery;
  repartoFilter?: string[];
  canaleFilter?: string[];
  areaFilter?: string[];
  aggregazione: AggregazioneQuery;
  label?: string;
}

export interface TracciatoQueryPromoResult {
  promoId: string;
  promoNome: string;
  date: string;
  report: TracciatoReport;
}

export interface TracciatoQueryResult {
  query: TracciatoQueryRequest;
  promoCount: number;
  computedAt: string;
  aggregazione: AggregazioneQuery;
  report?: TracciatoReport;
  reports?: TracciatoQueryPromoResult[];
}

export interface ReportOptionDTO {
  id: string;
  titolo: string;
  descrizione: string;
  icona?: string;
  plugins: Array<{ id: string; titolo: string }>;
}

export interface MenaboCampoFiltro {
  nome_campo: string;
}

/**
 * Campo della referenza da mostrare nell'anteprima del menabò.
 * Lo decide l'agenzia lib: il nome della chiave dipende dal tracciato e dalla
 * mappatura `data_fields_refs` della GDO, quindi non è noto al client.
 */
export interface MenaboCampoAnteprima {
  nome_campo: string;
  label: string;
}

export interface MenaboSottogruppoChiave {
  nome_campo: string;
  label: string;
}

export interface MenaboRaggruppamento {
  nome_campo: string;
  valore_campo: string;
  conteggio: number;
  records: Array<Record<string, string>>;
  chiavi_sottogruppi?: MenaboSottogruppoChiave[];
}

/** I codici leggibili del canale e dell'area di una divisione del menabò (per Coop: «UFI», «A»). */
export interface MenaboCodiciDivisione {
  canale?: string;
  area?: string;
}

export interface MenaboDivisioneParams {
  tipoDivisione: 'canale' | 'area' | 'area_e_canale';
  dataDivisione: any[];
  /**
   * I codici leggibili di canali e aree, per GUID in minuscolo: servono alle librerie agenzia che trattano
   * una divisione in modo diverso dalle altre (Coop: CAMPIONI DEL RISPARMIO per sconto solo in UFI / A).
   */
  codici?: { canali: Record<string, string>; aree: Record<string, string> };
}

export interface MenaboRisultatoCanale {
  id: string;    // sectionKey usato da CoopFi (guidCanale | guidArea | guidCanale:guidArea, lowercase)
  label: string; // testo display (per ora = guid, in futuro nome canale/area)
  campi_filtro: MenaboCampoFiltro[];
  /** Campi referenza mostrati nell'anteprima, nell'ordine deciso dall'agenzia lib */
  campi_anteprima: MenaboCampoAnteprima[];
  raggruppamento: MenaboRaggruppamento[];
}

export interface MenaboRisultato {
  tipoDivisione: 'canale' | 'area' | 'area_e_canale';
  risultati: MenaboRisultatoCanale[];
  nomePromo?: string;
  /**
   * Campi che identificano una referenza del menabò, in ordine di priorità, dichiarati dalla
   * libreria agenzia (CAMPI_IDENTITA_MENABO). Servono a ricollegare un menabò salvato alle
   * referenze attuali; vuoto = si confronta la referenza intera.
   */
  campi_identita?: string[];
  /**
   * I20-1256: presente quando la libreria agenzia (MENABO_PAGINE_A_MANO) fa scrivere a mano il
   * numero di pagine; da conferma_da_pagine_tolte pagine tolte si chiede conferma anche se vuote.
   */
  pagine_a_mano?: { conferma_da_pagine_tolte: number };
  /** I20-1258: true quando la libreria agenzia fa ridimensionare la colonna dei gruppi del menabò. */
  colonna_gruppi_ridimensionabile?: boolean;
  /** I20-1259: le etichette del menabò da scegliere in una tendina (più quella libera), dalla libreria agenzia. */
  etichette_menabo?: string[];
  /** I20-1255: true quando la libreria agenzia permette di unire gruppi del menabò in un solo ordine merceologico. */
  unione_gruppi?: boolean;
  /** true quando la libreria agenzia tiene un gruppo spostato sulla pagina scelta anche oltre il suo massimo. */
  spostamento_oltre_massimo?: boolean;
}

export interface MenaboLayoutLabelSalvata {
  text: string;
  colorIdx: number;
  source: 'regole' | 'manuale' | 'salvato';
}

export interface MenaboLayoutGruppoSalvato {
  id: string;
  groupId: string;
  sourceKey: string;
  label: string;
  colorIdx: number;
  recordKeys: string[];
  records: Array<Record<string, string>>;
  recordCount: number;
  /** I20-1255: i gruppi con lo stesso `unioneId` formano un'unione e seguono un solo ordine merceologico. */
  unioneId?: string;
  /** Gruppo spostato su una pagina senza posto: resta su quella pagina anche oltre il suo massimo di referenze. */
  oltreMassimo?: boolean;
}

export interface MenaboPageNote {
  id: string;
  text: string;
}

export interface MenaboLayoutPaginaSalvata {
  pageIndex: number;
  pageNumber: number;
  referenzePerPagina?: number;
  regoleLabelHidden?: boolean;
  label?: MenaboLayoutLabelSalvata;
  /** @deprecated singola nota legacy: ora si usa `notes[]`. Letta solo in migrazione. */
  note?: string;
  /** Note promemoria a livello di pagina: non sono contenuto stampabile, non vengono esportate. */
  notes?: MenaboPageNote[];
  groups: MenaboLayoutGruppoSalvato[];
}

export interface MenaboLayoutDivisioneSalvata {
  divisionId: string;
  divisionLabel: string;
  pageCount: number;
  pages: MenaboLayoutPaginaSalvata[];
  updatedAt: string;
}

export interface MenaboLayoutSalvato {
  schemaVersion: 1;
  idPromo: string;
  tipoDivisione: 'canale' | 'area' | 'area_e_canale';
  divisioni: Record<string, MenaboLayoutDivisioneSalvata>;
  updatedAt: string;
}

export interface SaveMenaboLayoutRequest {
  tipoDivisione: MenaboLayoutSalvato['tipoDivisione'];
  divisione: MenaboLayoutDivisioneSalvata;
}

export interface IndesignPluginFiltro {
  limite: number;
  ordine: number;
  criteri: {
    chiave: string;
    operatore: '=' | '!=' | 'IN' | '!IN';
    valore: string;
  }[];
}

export interface IndesignPluginSourcePage {
  pagina: string;
  filtri: IndesignPluginFiltro[];
  active: boolean;
  blocco: boolean;
  limite: string | number;
}

export interface IndesignPluginExport {
  source: IndesignPluginSourcePage[];
}
