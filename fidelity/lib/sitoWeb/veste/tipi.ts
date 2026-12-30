import type { GeometriaPagina } from '../../insightVolantino/tipi';

/**
 * La veste del sito: ciò che cambia a ogni volantino (titolo, fondo, capitoli, forma della pagina), letto
 * dal PDF. Dal PDF si prende solo la grafica: prezzi, nomi, foto e date vengono sempre dalle offerte.
 *
 * Le misure sono frazioni della pagina rifilata, come i riquadri dei box: origine in alto a sinistra.
 */

/** Si alza quando il lettore cambia: le letture di una versione vecchia si rifanno. */
export const VERSIONE_LETTORE = 2;

// ─── Olimpo: gli elementi di una pagina ─────────────────────────────

/** Sotto questi tratti (linee e curve) un disegno non ha un segno. */
export const TRATTI_DI_UNA_SAGOMA = 7;

/** Una sfumatura lineare; `angolo` in gradi come in CSS (180: dall'alto in basso), `a` da 0 a 1. */
export interface Sfumatura {
  angolo: number;
  fermate: Array<{ a: number; colore: string }>;
}

/** Un oggetto disegnato nella pagina, nell'ordine di disegno: chi viene dopo sta sopra. */
export interface ElementoPagina {
  /** Il numero da chiedere a estrattoPagina: vale solo per lo stesso PDF e la stessa pagina. Cresce, ma con dei salti. */
  n: number;
  tipo: 'forma' | 'testo' | 'foto';
  /** La parte che si vede, tagliata dalle maschere e dal bordo. */
  riquadro: GeometriaPagina;
  /**
   * #rrggbb; null per una forma con la sola sfumatura o il solo contorno. Una foto ce l'ha solo se copre
   * almeno metà della pagina, dove fa da fondo: è il suo colore medio. Le ombre dei prodotti non ce l'hanno.
   */
  colore: string | null;
  sfumatura: Sfumatura | null;
  /** Da 0 a 1. */
  opacita: number;
  /**
   * La sagoma, uguale per lo stesso disegno in un altro punto o a un'altra grandezza: "<tratti>.<12 cifre
   * esadecimali>". Null se ha meno di TRATTI_DI_UNA_SAGOMA tratti (un rettangolo, un filetto): non dice
   * niente. Con una maschera è la sagoma della maschera; per un testo, quella di tutte le sue lettere.
   */
  segno: string | null;
  /** Quanto è complessa la sagoma: tratti e curve; 0 per una foto. */
  tratti: number;
  /** Il riquadro è tagliato da una maschera con una sagoma sua. */
  ritagliato: boolean;
  /** Quante lettere ha un testo; 0 per forme e foto. */
  lettere: number;
  /** Il testo contiene cifre: può essere un prezzo. Il testo non esce mai da Olimpo. */
  cifre: boolean;
}

/** Risposta di GET /olimpo/veste/elementiPagina. */
export interface ElementiPagina {
  /** Larghezza/altezza della pagina rifilata. */
  proporzione: number;
  /** In punti tipografici: servono a distinguere un testo piccolo da uno grande. */
  larghezza: number;
  altezza: number;
  elementi: ElementoPagina[];
}

/** Le larghezze di un estratto, in pixel: poche e fisse. */
export const LARGHEZZE_ESTRATTO = [600, 1200] as const;
export type LarghezzaEstratto = (typeof LARGHEZZE_ESTRATTO)[number];

// ─── La lettura di un volantino ─────────────────────────────────────

/** Un'immagine conservata in immagini_veste: WebP con trasparenza. */
export interface ImmagineVeste {
  /** 16 cifre esadecimali del suo contenuto: stessa immagine, stessa impronta. */
  impronta: string;
  larghezza: number;
  altezza: number;
}

/** Perché il titolo trovato chiede una conferma, con il testo per l'operatore. */
export const ETICHETTA_DUBBIO = {
  cifre: 'Contiene cifre: potrebbe essere un prezzo',
  box: 'Tocca il box di un prodotto',
  'altro-gruppo': "C'è un'altra scritta grande quasi quanto questa",
  alto: 'Occupa troppo spazio per essere un titolo',
  bordo: 'Tocca il bordo della pagina',
  'pezzi-fuori': 'Nel suo riquadro ci sono pezzi non presi',
  foto: 'Nel suo riquadro c\'è una foto',
  'riga-a-meta': 'Una riga di testo è presa a metà',
} as const;
export type DubbioTitolo = keyof typeof ETICHETTA_DUBBIO;

/** Un gruppo di elementi riconoscibile: il titolo in copertina o la testata di una pagina. */
export interface GraficaLetta {
  riquadro: GeometriaPagina;
  /** I numeri degli elementi, crescenti. */
  elementi: number[];
  /**
   * Le sagome diverse fra loro, senza i null: con queste la grafica si riconosce altrove. Se i pezzi sono più di
   * uno, in fondo c'è il segno di tutta la riga (comincia con "riga."): dice anche quante volte e in che ordine compaiono.
   */
  segni: string[];
}

export interface TitoloLetto extends GraficaLetta {
  /** Vuoto: la lettura è certa. */
  dubbi: DubbioTitolo[];
}

export interface FondoLetto {
  /** Il colore prevalente della copertina dietro il titolo. */
  tinta: string;
  sfumatura: Sfumatura | null;
  /** La foto che fa da fondo, se è un elemento separato e grande; il suo numero in copertina. */
  scena: number | null;
}

/** Il colore prevalente delle sue scritte, per sapere su quale fondo si legge; null o assente: non si distingue. */
export interface ColoreTestata {
  colore?: string | null;
}

/** Le pagine con la stessa testata, o senza testata dopo una che ce l'ha: il volantino continua lì. */
export interface CapitoloLetto {
  /** Da 1, crescenti, non sempre consecutive. */
  pagine: number[];
  testata: (GraficaLetta & { pagina: number } & ColoreTestata) | null;
  /** Il colore dietro la testata o, se lì è bianco, quello prevalente delle sue pagine; null se è bianco o non si distingue. */
  tinta: string | null;
}

/** vesti_web.lettura: ciò che ha letto la macchina, mai le correzioni. */
export interface LetturaVeste {
  /**
   * `grafica`: il titolo confermato che si è riconosciuto in copertina, da cui viene il testo; null se è nuovo.
   * Con una grafica i dubbi sono vuoti. L'immagine è di questo PDF, o quella di un riquadro disegnato altrove
   * che qui è uguale in tutto.
   */
  titolo: (TitoloLetto & { immagine: ImmagineVeste; grafica: string | null }) | null;
  fondo: Omit<FondoLetto, 'scena'> & { scena: ImmagineVeste | null };
  capitoli: Array<Omit<CapitoloLetto, 'testata'> & {
    /** `grafica`: l'id in grafiche_web, uguale per la stessa testata in ogni area e promozione. */
    testata: (GraficaLetta & { pagina: number; grafica: string; immagine: ImmagineVeste } & ColoreTestata) | null;
  }>;
}

/**
 * - da-leggere: mai letto, o da rifare;
 * - in-lettura: preso da un processo, con scadenza;
 * - certa: il titolo si mostra;
 * - da-confermare: colori e capitoli si usano, al posto del titolo c'è la copertina stampata;
 * - non-letta: tre tentativi non riusciti, il sito usa l'aspetto dell'insegna.
 */
export const STATI_VESTE = ['da-leggere', 'in-lettura', 'certa', 'da-confermare', 'non-letta'] as const;
export type StatoVeste = (typeof STATI_VESTE)[number];

export const ETICHETTA_STATO_VESTE: Readonly<Record<StatoVeste, string>> = {
  'da-leggere': 'Lettura del volantino in attesa',
  'in-lettura': 'Lettura del volantino in corso',
  certa: 'Volantino letto',
  'da-confermare': 'Titolo da confermare',
  'non-letta': 'Volantino non leggibile',
};

// ─── Le grafiche conosciute ─────────────────────────────────────────

/** titolo: il titolo di una promozione; servizio: un riquadro che non è un titolo (WhatsApp, Club); testata: di un capitolo. */
export const RUOLI_GRAFICA = ['titolo', 'servizio', 'testata'] as const;
export type RuoloGrafica = (typeof RUOLI_GRAFICA)[number];

/** Una riga di grafiche_web. */
export interface GraficaConosciuta {
  id: string;
  ruolo: RuoloGrafica;
  segni: string[];
  /** Che cosa c'è scritto; null finché nessuno l'ha scritto. */
  testo: string | null;
  immagine: ImmagineVeste | null;
  /** Una grafica non confermata non si applica da sola a un altro volantino. */
  confermata: boolean;
}

/** Quanta parte delle sagome devono avere in comune due grafiche per essere la stessa. */
export const QUOTA_RICONOSCIMENTO = 0.8;
/** Una grafica si riconosce con almeno tanti segni, o con almeno tanti tratti in tutto: "BIS" è una sagoma sola, di 231. */
export const SEGNI_MINIMI = 4;
export const TRATTI_MINIMI = 60;

// ─── La forma della pagina ──────────────────────────────────────────

/** coppia: 1+1, NxM, secondo pezzo; grande: prezzi bassi o nessuna meccanica prevalente. */
export const FORME_PAGINA = ['coppia', 'percentuale', 'sottocosto', 'grande', 'festa'] as const;
export type FormaPagina = (typeof FORME_PAGINA)[number];

export const ETICHETTA_FORMA_PAGINA: Readonly<Record<FormaPagina, string>> = {
  coppia: 'Coppia',
  percentuale: 'Percentuale',
  sottocosto: 'Sottocosto',
  grande: 'Prezzo grande',
  festa: 'Festa',
};

// ─── Le funzioni ────────────────────────────────────────────────────

/** titolo.ts, `leggiTitolo`: `box` sono i riquadri delle offerte in copertina. Null: nessun candidato. */
export type LeggiTitolo = (
  copertina: ElementiPagina,
  contesto: { box: readonly GeometriaPagina[]; servizio: readonly GraficaConosciuta[] }
) => TitoloLetto | null;

/** titolo.ts, `graficaNelRiquadro`: ciò che sta dentro un riquadro disegnato a mano, foto escluse. Null se è vuoto. */
export type GraficaNelRiquadro = (pagina: ElementiPagina, riquadro: GeometriaPagina) => GraficaLetta | null;

/** titolo.ts, `graficaDiElementi`: gli elementi toccati a mano; quelli che non esistono si ignorano. Null se non ne resta nessuno. */
export type GraficaDiElementi = (pagina: ElementiPagina, elementi: readonly number[]) => GraficaLetta | null;

/** fondo.ts, `leggiFondo`. */
export type LeggiFondo = (copertina: ElementiPagina, contesto: { box: readonly GeometriaPagina[]; titolo: GraficaLetta | null }) => FondoLetto;

/** Una pagina interna con i riquadri delle sue offerte. */
export interface PaginaDaLeggere {
  pagina: number;
  elementi: ElementiPagina;
  box: GeometriaPagina[];
}

/**
 * capitoli.ts, `leggiCapitoli`: le pagine dalla seconda in poi. Ogni pagina con offerte sta in un solo capitolo.
 * `copertina`: in cima ha l'insegna, che nelle pagine non è una testata.
 */
export type LeggiCapitoli = (pagine: readonly PaginaDaLeggere[], copertina?: ElementiPagina) => CapitoloLetto[];

/**
 * riconosci.ts, `riconosci`: la grafica del ruolo che è quella con i segni dati, di una grafica letta. Si
 * riconosce che cosa dice, non che disegno ha: il disegno si prende sempre dal PDF letto. Con un testo senza
 * cifre bastano quasi tutte le sagome; con un numero, o senza testo, devono essere tutte uguali.
 */
export type Riconosci = (
  segni: readonly string[],
  grafiche: readonly GraficaConosciuta[],
  ruolo: RuoloGrafica
) => GraficaConosciuta | null;
