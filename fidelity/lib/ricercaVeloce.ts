/**
 * Ricerca veloce della barra in alto. Le pagine del menu dell'utente arrivano da
 * GET /api/get_quick_search_settings e si filtrano nel browser; i contenuti della GDO (promozioni,
 * kit in lavorazione, ordini di stampa, volantini pubblicati, punti vendita) li cerca il server con
 * GET /api/ricerca-veloce?q=<testo>, a ogni richiesta sui dati correnti. Server e browser
 * confrontano il testo con le stesse regole: senza distinguere maiuscole e accenti ("forli" trova
 * "Forlì").
 */

/** Sotto questa lunghezza (dopo aver tolto gli spazi ai lati) il server non cerca. */
export const LUNGHEZZA_MINIMA_RICERCA_VELOCE = 2;

/** Oltre questa lunghezza il testo cercato si tronca. */
export const LUNGHEZZA_MASSIMA_RICERCA_VELOCE = 100;

/** Risultati mostrati per gruppo: oltre, il client scrive quanti altri ce ne sono. */
export const RISULTATI_PER_GRUPPO_RICERCA_VELOCE = 8;

/** I gruppi della risposta, nell'ordine in cui si mostrano. */
export const GRUPPI_RICERCA_VELOCE = ['promozioni', 'kit', 'ordiniStampa', 'volantini', 'puntiVendita'] as const;

export type GruppoRicercaVeloce = typeof GRUPPI_RICERCA_VELOCE[number];

export interface RisultatoRicercaVeloce {
  /** Id del contenuto; per un volantino promo, canale e area separati da "|". */
  id: string;
  titolo: string;
  /** Riga secondaria (stato, periodo, indirizzo); null quando non c'e' niente da aggiungere. */
  descrizione: string | null;
  /** Codice tecnico mostrato come dato secondario (il titolo tecnico del kit); null se non c'e'. */
  codice: string | null;
  /** Pagina che apre il risultato, gia' controllata con i permessi dell'utente. */
  percorso: string;
}

export interface RisultatiGruppoRicercaVeloce {
  /** Al massimo RISULTATI_PER_GRUPPO_RICERCA_VELOCE, dal piu' pertinente. */
  risultati: RisultatoRicercaVeloce[];
  /** Quanti contenuti corrispondono in tutto. */
  totale: number;
}

export interface RispostaRicercaVeloce {
  /** Il testo cercato davvero: senza spazi ai lati e al massimo LUNGHEZZA_MASSIMA_RICERCA_VELOCE caratteri. */
  testo: string;
  gruppi: Record<GruppoRicercaVeloce, RisultatiGruppoRicercaVeloce>;
}

export const gruppiRicercaVeloceVuoti = (): Record<GruppoRicercaVeloce, RisultatiGruppoRicercaVeloce> => ({
  promozioni: { risultati: [], totale: 0 },
  kit: { risultati: [], totale: 0 },
  ordiniStampa: { risultati: [], totale: 0 },
  volantini: { risultati: [], totale: 0 },
  puntiVendita: { risultati: [], totale: 0 },
});

/** Il testo da cercare come arriva nella richiesta: stringa, senza spazi ai lati, troncata. */
export const testoRicercaVeloce = (valore: unknown): string =>
  typeof valore === 'string' ? valore.trim().slice(0, LUNGHEZZA_MASSIMA_RICERCA_VELOCE).trim() : '';

/** Minuscolo e senza accenti: "Forlì" e "FORLI" diventano entrambi "forli". */
export const normalizzaTestoRicerca = (valore: string): string =>
  valore.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('it-IT').replace(/\s+/g, ' ').trim();

export interface TestoDaCercare {
  /** Il testo intero, normalizzato. */
  intero: string;
  /** Le sue parole, per i testi di piu' parole. */
  parole: string[];
}

export const preparaTestoDaCercare = (testo: string): TestoDaCercare => {
  const intero = normalizzaTestoRicerca(testo);
  return { intero, parole: intero.split(' ').filter(parola => parola.length > 0) };
};

/**
 * Quanto un contenuto corrisponde al testo cercato, confrontato con i suoi campi (nome, citta'...):
 * 0 se un campo inizia con il testo, 1 se un campo lo contiene, 2 se il testo ha piu' parole e
 * ciascuna sta in uno dei campi ("natale emilia" in "P2620 Natale, Volantino, Superstore Emilia");
 * null se non corrisponde. Un numero piu' basso e' piu' pertinente.
 */
export const pertinenzaRicerca = (cercato: TestoDaCercare, campi: ReadonlyArray<string | null | undefined>): number | null => {
  if (!cercato.intero) return null;
  const testi = campi
    .filter((campo): campo is string => typeof campo === 'string' && campo.trim().length > 0)
    .map(normalizzaTestoRicerca);
  if (testi.some(testo => testo.startsWith(cercato.intero))) return 0;
  if (testi.some(testo => testo.includes(cercato.intero))) return 1;
  if (cercato.parole.length > 1) {
    const insieme = testi.join(' ');
    if (cercato.parole.every(parola => insieme.includes(parola))) return 2;
  }
  return null;
};
