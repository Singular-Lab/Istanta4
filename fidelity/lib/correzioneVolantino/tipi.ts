/**
 * Contratto della correzione del volantino (spec correzione-volantino), condiviso fra server e client.
 * Tutte le route chiedono il permesso di sistema "sistema.correggi_volantini" (solo il Superadmin).
 *
 * - GET    /api/correzione-volantini/:idKit                                   -> VolantinoDaCorreggere
 * - POST   /api/correzione-volantini/:idKit/referenze/:idRiga/anteprima-lettura  { modifiche }       -> LetturaBox (con le fonti)
 * - PATCH  /api/correzione-volantini/:idKit/referenze/:idRiga/campi          { versione, modifiche } -> ReferenzaDaCorreggere
 * - PUT    /api/correzione-volantini/:idKit/box/:idRiga/geometria            { versione, riquadro, pagina? } -> ReferenzaDaCorreggere[]
 * - DELETE /api/correzione-volantini/:idKit/box/:idRiga?versione=[&soloRiga=1] -> EsitoEliminazione (il box intero, o la sola referenza)
 * - POST   /api/correzione-volantini/:idKit/box                              NuovoBox               -> ReferenzaDaCorreggere
 * - PATCH  /api/correzione-volantini/:idKit/righe-pv/:idRiga                 { prima, dopo }        -> RigaPuntoVenditaDaCorreggere
 * - DELETE /api/correzione-volantini/:idKit/righe-pv/:idRiga                 -> EsitoEliminazione
 * - POST   /api/correzione-volantini/:idKit/righe-pv                         NuovaRigaPuntoVendita  -> RigaPuntoVenditaDaCorreggere
 * - POST   /api/correzione-volantini/:idKit/pdf/sostituisci                  { idCaricamento }      -> PdfDaCorreggere
 * - POST   /api/correzione-volantini/:idKit/pdf/ripristina                   -> PdfDaCorreggere (torna il PDF di prima)
 *
 * Il caricamento del PDF a parti (stesso permesso; i POST restano fuori dagli avvisi in tempo reale,
 * perché nessun dato cambia finché la sostituzione non è confermata, l'annullamento avvisa):
 * - GET    /api/correzione-volantini/caricamenti?idKit=      -> StatoCaricamentoPdf | null (l'ultimo dell'utente per il kit)
 * - POST   /api/correzione-volantini/caricamenti             NuovoCaricamentoPdf -> StatoCaricamentoPdf (nuovo, o quello da riprendere)
 * - GET    /api/correzione-volantini/caricamenti/:id         -> StatoCaricamentoPdf
 * - POST   /api/correzione-volantini/caricamenti/:id/parti/:n  corpo application/octet-stream -> StatoCaricamentoPdf
 * - POST   /api/correzione-volantini/caricamenti/:id/completa  -> 202 StatoCaricamentoPdf; avanzamento via socket
 * - DELETE /api/correzione-volantini/caricamenti/:id         -> StatoCaricamentoPdf (annullato)
 *
 * Si correggono solo i volantini pubblicati: per gli altri la lettura dice pubblicato=false e ogni
 * scrittura risponde 409.
 *
 * Regole (la parola d'ordine dell'utente: "non cancellare tutto"):
 * - un salvataggio scrive direttamente sul dato (referenze, punti_vendita_volantino, files_runtime)
 *   solo le righe e i campi toccati, mai il kit intero; i campi che la pagina non conosce restano
 *   come sono; nessuna tabella in più;
 * - ogni correzione resta nell'audit log (chi, quando, oggetto, prima, dopo; le righe eliminate
 *   intere); il PDF di prima resta nel log del file del kit (files_runtime_log), per ripristinarlo;
 * - una nuova sincronizzazione del Plugin o di Istanta riscrive il kit e prevale: le correzioni non
 *   si riapplicano;
 * - versione (l'ultima modifica della riga) protegge da un salvataggio su dati cambiati nel frattempo:
 *   409 e si ricarica.
 */

// ─── Percorsi (senza /api: lo aggiunge ServerCall) ──────────────────

export const PERCORSO_CORREZIONE_VOLANTINI = '/correzione-volantini';

const kit = (idKit: string): string => `${PERCORSO_CORREZIONE_VOLANTINI}/${encodeURIComponent(idKit)}`;

export const percorsoVolantinoDaCorreggere = (idKit: string): string => kit(idKit);
export const percorsoAnteprimaLettura = (idKit: string, idRiga: string): string =>
  `${kit(idKit)}/referenze/${encodeURIComponent(idRiga)}/anteprima-lettura`;
export const percorsoCampiReferenza = (idKit: string, idRiga: string): string =>
  `${kit(idKit)}/referenze/${encodeURIComponent(idRiga)}/campi`;
export const percorsoGeometriaBox = (idKit: string, idRiga: string): string =>
  `${kit(idKit)}/box/${encodeURIComponent(idRiga)}/geometria`;
export const percorsoBox = (idKit: string, idRiga?: string): string =>
  idRiga ? `${kit(idKit)}/box/${encodeURIComponent(idRiga)}` : `${kit(idKit)}/box`;
/** L'eliminazione del box intero, o della sola referenza `idRiga` con soloRiga. */
export const percorsoEliminazioneBox = (idKit: string, idRiga: string, versione: string, soloRiga = false): string =>
  `${percorsoBox(idKit, idRiga)}?versione=${encodeURIComponent(versione)}${soloRiga ? '&soloRiga=1' : ''}`;
export const percorsoRigaPuntoVendita = (idKit: string, idRiga?: string): string =>
  idRiga ? `${kit(idKit)}/righe-pv/${encodeURIComponent(idRiga)}` : `${kit(idKit)}/righe-pv`;
export const percorsoSostituzionePdf = (idKit: string): string => `${kit(idKit)}/pdf/sostituisci`;
export const percorsoRipristinoPdf = (idKit: string): string => `${kit(idKit)}/pdf/ripristina`;

export const PERCORSO_CARICAMENTI_PDF = `${PERCORSO_CORREZIONE_VOLANTINI}/caricamenti`;
export const percorsoCaricamento = (id: string): string => `${PERCORSO_CARICAMENTI_PDF}/${encodeURIComponent(id)}`;
export const percorsoParteCaricamento = (id: string, parte: number): string => `${percorsoCaricamento(id)}/parti/${parte}`;
export const percorsoCompletaCaricamento = (id: string): string => `${percorsoCaricamento(id)}/completa`;

/** La pagina della correzione nel router del client. */
export const PAGINA_CORREZIONE_VOLANTINO = '/sistema/correzione-volantini';
export const paginaCorrezioneVolantino = (idKit: string): string => `${PAGINA_CORREZIONE_VOLANTINO}/${encodeURIComponent(idKit)}`;

/** Il codice del 409 per un volantino non pubblicato: si correggono solo i pubblicati. */
export const CODICE_KIT_NON_PUBBLICATO = 'CORREZIONE_KIT_NON_PUBBLICATO';

/** Eventi socket del caricamento, all'utente che l'ha avviato: correzionePdf_<id>_progress e correzionePdf_<id>_complete. */
export const eventoCaricamentoPdf = (id: string, tipo: 'progress' | 'complete'): string => `correzionePdf_${id}_${tipo}`;

// ─── Volantino da correggere ────────────────────────────────────────

/** Riquadro del box nella sua pagina, da 0 a 1 con origine in alto a sinistra; non tagliato ai bordi. */
export interface RiquadroPagina {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** I campi grezzi della riga, come stanno nella tabella referenze. */
export interface CampiReferenza {
  data_fields: Record<string, unknown>;
  compiled_fields: Array<Record<string, unknown>>;
  meccanica: string;
  foto: string[];
  foto_extra: unknown[];
  group_elements: unknown[];
}

/** Un valore come lo legge Fidelity, con i campi grezzi da cui viene (vuoto se non viene da nessuno). */
export interface ValoreLetto {
  valore: string | number | boolean | null;
  fonti: string[];
}

/** Come Fidelity legge il box: gli stessi valori degli insight e della consultazione. */
export interface LetturaBox {
  nome: ValoreLetto;
  marca: ValoreLetto;
  formato: ValoreLetto;
  codice: ValoreLetto;
  ean: ValoreLetto;
  prezzo: ValoreLetto;
  barrato: ValoreLetto;
  sconto: ValoreLetto;
  prezzoCalcolato: ValoreLetto;
  meccanica: ValoreLetto;
  sottocosto: ValoreLetto;
  /** Prodotti del box, compresa la pilota. */
  prodotti: number;
}

export const CAMPI_LETTURA = ['nome', 'marca', 'formato', 'codice', 'ean', 'prezzo', 'barrato', 'sconto', 'prezzoCalcolato', 'meccanica', 'sottocosto'] as const;
export type CampoLettura = typeof CAMPI_LETTURA[number];

export interface ReferenzaDaCorreggere {
  id: string;
  /** Ultima modifica della riga (ISO): va rimandata con ogni correzione. */
  versione: string;
  codiceBox: string;
  pagina: number | null;
  riquadro: RiquadroPagina | null;
  /** Larghezza/altezza della pagina secondo la riga; null senza misure della pagina. */
  proporzionePagina: number | null;
  campi: CampiReferenza;
  /** Senza fonti: le fonti le dà l'anteprima della lettura della riga scelta. */
  lettura: LetturaBox;
}

export interface RigaPuntoVenditaDaCorreggere {
  id: string;
  posizione: number;
  /** Il testo com'era stampato: non si corregge. */
  riga: string;
  regione: string | null;
  provincia: string | null;
  gruppo: string | null;
  localita: string | null;
  indirizzo: string | null;
  telefono: string | null;
  idPuntoVendita: string | null;
  nomePuntoVendita: string | null;
  abbinamento: string | null;
}

export const CAMPI_RIGA_PUNTO_VENDITA = ['localita', 'indirizzo', 'telefono', 'provincia', 'regione', 'gruppo'] as const;
export type CampoRigaPuntoVendita = typeof CAMPI_RIGA_PUNTO_VENDITA[number];
export type ValoriRigaPuntoVendita = Partial<Record<CampoRigaPuntoVendita, string | null>>;

export interface PdfDaCorreggere {
  /** La riga di files_runtime del PDF del volantino. */
  idFile: string;
  nome: string | null;
  idOlimpo: string;
  /** 0 quando il file non lo dice. */
  pagine: number;
}

/** Il PDF che c'era prima dell'ultima sostituzione fatta da questa pagina, se si può ancora rimettere. */
export interface PdfPrecedente {
  idOlimpo: string;
  pagine: number;
  /** Quando è stato sostituito (ISO). */
  sostituitoIl: string;
}

export interface VolantinoDaCorreggere {
  kit: {
    id: string;
    titolo: string;
    nomePromo: string | null;
    area: string;
    canale: string;
    /** YYYY-MM-DD */
    data: string;
    storico: boolean;
    idGdo: string | null;
    /** Kit PUBBLICATO: solo questi si correggono. */
    pubblicato: boolean;
  };
  pdf: PdfDaCorreggere | null;
  /**
   * Il PDF di prima dell'ultima sostituzione fatta da questa pagina: c'è finché il volantino ha
   * ancora il PDF messo da quella sostituzione (non dopo un ripristino o una nuova sincronizzazione).
   */
  pdfPrecedente: PdfPrecedente | null;
  /** Pagine del volantino: quelle del PDF, o la pagina più alta dei box. */
  pagine: number;
  referenze: ReferenzaDaCorreggere[];
  righePuntiVendita: RigaPuntoVenditaDaCorreggere[];
}

// ─── Richieste ──────────────────────────────────────────────────────

/** Le modifiche ai campi grezzi: solo le chiavi toccate; il resto della riga resta com'è. */
export interface ModificaCampi {
  data_fields?: {
    /** Chiavi da impostare (aggiunte o cambiate). */
    imposta?: Record<string, unknown>;
    /** Chiavi da togliere. */
    togli?: string[];
  };
  /** Testo nuovo di voci esistenti (per indice) e voci nuove in fondo. */
  compiled_fields?: {
    modifica?: Array<{ indice: number; content: string }>;
    aggiungi?: Array<{ label_name?: string; paragraph_name?: string; content: string }>;
  };
  meccanica?: string;
  foto?: string[];
}

export interface RichiestaAnteprimaLettura {
  modifiche: ModificaCampi;
}

export interface RichiestaCampi {
  versione: string;
  modifiche: ModificaCampi;
}

export interface RichiestaGeometria {
  versione: string;
  riquadro: RiquadroPagina;
  /** Solo per un box che non ha la pagina: dove metterlo. */
  pagina?: number;
}

export interface NuovoBox {
  pagina: number;
  riquadro: RiquadroPagina;
  codiceBox?: string;
  modifiche?: ModificaCampi;
  /** Larghezza/altezza della pagina del PDF: serve solo in un kit senza misure delle pagine. */
  proporzionePagina?: number;
}

export interface RichiestaRigaPuntoVendita {
  /** I valori che la pagina mostrava: se nel frattempo sono cambiati, 409. */
  prima: ValoriRigaPuntoVendita;
  dopo: ValoriRigaPuntoVendita;
}

export interface NuovaRigaPuntoVendita extends ValoriRigaPuntoVendita {
  /** Il testo com'è stampato nel volantino. */
  riga: string;
}

export interface EsitoEliminazione {
  /** Righe tolte dalla tabella (un box può averne più d'una). */
  eliminate: number;
}

export interface RichiestaSostituzionePdf {
  idCaricamento: string;
}

// ─── Caricamento del PDF a parti ────────────────────────────────────

export const FASI_CARICAMENTO_PDF = ['caricamento', 'invio', 'pronto', 'confermato', 'annullato', 'errore'] as const;
export type FaseCaricamentoPdf = typeof FASI_CARICAMENTO_PDF[number];

export interface NuovoCaricamentoPdf {
  idKit: string;
  nomeFile: string;
  dimensione: number;
  /** lastModified del file nel browser: con nome e dimensione riconosce lo stesso file per riprendere. */
  ultimaModifica: number;
}

export interface StatoCaricamentoPdf {
  id: string;
  idKit: string;
  nomeFile: string;
  dimensione: number;
  ultimaModifica: number;
  dimensioneParte: number;
  parti: number;
  /** Indici (da 0) delle parti arrivate sane al server. */
  ricevute: number[];
  fase: FaseCaricamentoPdf;
  /** Byte già inviati a Olimpo (fase "invio"). */
  inviati: number;
  avviatoIl: string;
  aggiornatoIl: string;
  /** Il PDF nuovo su Olimpo, pronto da confermare. */
  nuovoPdf: { idOlimpo: string; pagine: number; stessoDelVolantino: boolean } | null;
  errore: string | null;
}
