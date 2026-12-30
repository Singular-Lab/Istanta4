import type { Transaction } from 'sequelize';
import type { GraficaDaCreare } from '../../../lib/sitoWeb/regia/tipi';
import type { ElementiPagina, GraficaConosciuta, LetturaVeste, StatoVeste } from '../../../lib/sitoWeb/veste/tipi';

/**
 * La veste letta dai PDF dei volantini. Nessun flusso dei kit la chiama: è un lavoro periodico del worker 1
 * che va a cercare i volantini da leggere. Con il sito non configurato legge solo quelli aperti nella regia
 * (chiediLettura), e senza un cliente non cerca niente.
 */
export interface IVesteService {
  /**
   * Un passo del lavoro: prende un volantino con PDF, di una promozione non finita, senza una lettura di
   * questa versione, e lo legge. False se non c'era niente da leggere. Le chiamate a Olimpo stanno fuori
   * dalle transazioni; un errore si scrive nel log e si riprova più tardi, al terzo lo stato è non-letta.
   * Con Olimpo occupato, spento o da aggiornare, e con `ferma` (il processo si chiude), il volantino torna
   * da leggere senza contare un tentativo.
   */
  leggiProssimo(ferma?: AbortSignal): Promise<boolean>;
  /** Toglie le letture di promozioni finite da tempo, le grafiche mai confermate e le immagini che nessuno usa più. */
  pulisci(): Promise<void>;
  /** La regia ha aperto questo volantino: con il sito non configurato entra fra quelli da leggere, altrimenti ci arriva da solo. */
  chiediLettura(idGdo: string, volantino: VolantinoConPdf): Promise<void>;
  /** Il volantino torna da leggere. */
  rileggi(idGdo: string, idKit: string, improntaPdf: string): Promise<void>;
  /**
   * Una grafica scelta a mano sulla copertina già letta: estratto da Olimpo, immagine salvata, riga in
   * grafiche_web. Quella con ruolo servizio è subito confermata e rimette da leggere i volantini da
   * confermare. Il corpo è già controllato. BadRequestError se la scelta non contiene niente.
   */
  creaGrafica(idGdo: string, volantino: VolantinoConPdf, corpo: GraficaDaCreare, idUtente: string): Promise<GraficaConosciuta>;
  /** Dentro la transazione di Pubblica. `testo` null: resta quello che c'è. Un id di un'altra GDO si ignora. */
  confermaGrafiche(idGdo: string, grafiche: ReadonlyArray<{ id: string; testo: string | null }>, idUtente: string, transaction: Transaction): Promise<void>;
  /**
   * Dopo una conferma, fuori dalla transazione: i volantini da confermare che hanno in copertina un titolo
   * confermato diventano certi, senza richiedere niente a Olimpo.
   */
  rivaluta(idGdo: string): Promise<void>;
}

export interface VolantinoConPdf {
  idKit: string;
  improntaPdf: string;
}

/** La veste di un volantino, per il sito e per la regia. */
export interface VesteDelKit {
  /** Lo stato della lettura del PDF chiesto. */
  stato: StatoVeste;
  /** Perché non si è letto o, da leggere, perché aspetta. */
  motivo: string | null;
  /**
   * La lettura da usare: quella del PDF chiesto o, finché non c'è, quella dell'ultimo altro PDF dello stesso
   * kit andato sul sito (con un'edizione); mai quella di un PDF non pubblicato. `certa` è di questa lettura,
   * non dello stato qui sopra.
   */
  letta: { certa: boolean; lettura: LetturaVeste; copertina: ElementiPagina | null; improntaPdf: string } | null;
}

/*
 * Le letture usate anche da sito e regia, in repositories/VesteWebRepository.ts: qui la firma.
 */

/**
 * `vestiDeiKit`: per id del kit in minuscolo; un kit senza righe non compare. `copertina` pesa e serve solo
 * per scegliere a mano il titolo: senza `conCopertina` non si legge e resta null.
 */
export type VestiDeiKit = (
  volantini: readonly VolantinoConPdf[],
  opzioni?: { conCopertina?: boolean }
) => Promise<Map<string, VesteDelKit>>;

/** `graficheDellaGdo`: tutte, o solo gli id chiesti (nessuno con un elenco vuoto). */
export type GraficheDellaGdo = (idGdo: string, id?: readonly string[]) => Promise<GraficaConosciuta[]>;

/** `contenutoImmagineVeste`: WebP; null se la GDO non ha un'immagine con quell'impronta. */
export type ContenutoImmagineVeste = (idGdo: string, impronta: string) => Promise<Buffer | null>;
