import type {
  ChiaviOfferte,
  ConfrontoKit,
  ContenutoEdizione,
  EsitoKit,
  KitDaAggiornare,
  OrigineEdizione,
  Semaforo,
  StatoSitoKit,
} from '../../../lib/sitoWeb/tipi';

/** La parte di un'edizione che resta sul server (edizioni_web.privato). */
export interface PrivatoEdizione {
  /** Il guid del PDF del volantino in Olimpo. */
  idPdf: string;
  chiavi: ChiaviOfferte;
  /** I controlli al momento della creazione. */
  semaforo: Semaforo;
}

/** Un volantino da mostrare, dalla sua edizione o, in anteprima, dai dati vivi. */
export interface VolantinoLetto {
  idKit: string;
  contenuto: ContenutoEdizione;
  privato: PrivatoEdizione;
}

/** Un kit letto adesso dai suoi dati vivi, anche se non è pubblicato. */
export interface KitLetto extends VolantinoLetto {
  idPromo: string;
  idCanale: string;
  idArea: string;
  idFormato: string;
  /** Le date vive della promozione, giorni di Roma. */
  dal: string;
  al: string;
}

export interface EdizioneLetta extends VolantinoLetto {
  versione: number;
}

export interface RichiestaEdizione {
  idKit: string;
  origine: OrigineEdizione;
  /** Chi pubblica o aggiorna. */
  idUtente: string;
  /** L'impronta dei dati mostrati nel confronto; assente alla pubblicazione, che non ha un confronto. */
  improntaVista?: string;
}

/** Quanto basta per dire lo stato di un kit senza leggerne le offerte. */
export interface EdizioneDelKit {
  idGdo: string;
  /** L'impronta dei dati di adesso. */
  impronta: string;
  /** Perché il kit non può andare sul sito; null se può. */
  nonAmmesso: string | null;
  /** L'ultima edizione, null se non c'è. "Dati nuovi" quando la sua impronta è diversa da quella di adesso. */
  edizione: { versione: number; impronta: string; creataIl: string } | null;
}

/**
 * Le edizioni web dei kit volantino: la copia che il sito legge, separata dai dati vivi. `idGdo` è la GDO
 * di gdoDelSito: un kit di un'altra GDO è un NotFoundError, come un kit che non esiste.
 */
export interface IEdizioneWebService {
  /**
   * Crea l'edizione in una transazione propria. Null, senza leggere né scrivere altro, se il sito non è
   * configurato per la GDO del kit. Gli esiti previsti (dati cambiati, semaforo rosso, kit non ammesso)
   * si restituiscono, non si lanciano: resta sul sito l'edizione di prima.
   */
  creaEdizione(richiesta: RichiestaEdizione): Promise<EsitoKit | null>;
  /**
   * L'edizione di un kit appena pubblicato, senza che chi pubblica l'aspetti: un kit alla volta, con altri
   * tentativi se qualcosa non riesce. Alla fine avvisa le pagine aperte; se non e' riuscita resta una
   * notifica e il volantino si mette online dalla pagina Sito web. Non lancia mai.
   */
  dopoPubblicazione(idKit: string, idUtente: string): Promise<void>;
  /**
   * Più kit insieme, uno alla volta: ognuno ha il suo esito e un errore non ferma gli altri. Salta anche
   * quelli con un "nascondi" rimasto senza prodotto, che vanno guardati da soli.
   */
  aggiornaKit(kit: readonly KitDaAggiornare[], idGdo: string, idUtente: string): Promise<EsitoKit[]>;
  stato(idKit: string, idGdo: string): Promise<StatoSitoKit>;
  confronto(idKit: string, idGdo: string): Promise<ConfrontoKit>;
  /** I dati vivi per l'anteprima e per il controllo delle sue immagini. BusinessError con il semaforo rosso. */
  leggiKit(idKit: string, idGdo: string): Promise<KitLetto>;
  /** L'ultima edizione, null se non c'è. */
  ultimaEdizione(idKit: string, idGdo: string): Promise<EdizioneLetta | null>;
  /**
   * Per l'elenco della pagina Sito web e per la notifica dopo una riesportazione. Chiave: l'id del kit in
   * minuscolo; un kit che non esiste o non ha una GDO certa non compare.
   */
  edizioniDeiKit(idKit: readonly string[]): Promise<Map<string, EdizioneDelKit>>;
}
