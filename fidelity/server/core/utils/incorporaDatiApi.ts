import { NOME_USCITA, leggiPercorso, richiesta } from './apiQuery';
import { datoDi, type DatoApi } from './catalogoDatiApi';
import { MESSAGGIO_INTERVALLO_MANCANTE, PARAMETRI_DATE_VALIDITA, richiedeIntervallo } from './dateDinamicheApi';
import { validaForma, type FormaRichiesta } from './formaRichiestaApi';

/**
 * Chiamate composite (spec fidelity/api-per-gdo): un dato con altri dati collegati in un solo passaggio.
 * Per ogni riga della pagina del dato principale si legge il dato collegato, con parametri presi dalla riga
 * ("{id}"), e il risultato entra nella riga sotto il nome scelto.
 */

export const MAX_INCORPORAZIONI = 3;
export const MAX_RIGHE_CON_INCORPORA = 50;
export const MAX_RIGHE_INCORPORATE = 1000;
export const LETTURE_IN_PARALLELO = 4;

export interface IncorporaValidata extends FormaRichiesta {
  dato: DatoApi;
  come: string;
  /** Parametri come scritti: testi con segnaposto {campo}, valori fissi, mai ancora validati. */
  modello: Record<string, unknown>;
  uno: boolean;
}

const oggetto = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

/**
 * Controlla `incorpora` della richiesta. `nomiGiaUsati`: i nomi in uscita del dato principale, che il nome
 * di un dato collegato non può ripetere. `catalogo`: i dati dell'installazione. I parametri si validano alla
 * lettura di ogni riga, ma qui si controlla che appartengano al dato.
 */
export const validaIncorpora = (grezzo: unknown, nomiGiaUsati: string[], catalogo: readonly DatoApi[]): IncorporaValidata[] => {
  if (grezzo === undefined || grezzo === null) return [];
  if (!Array.isArray(grezzo)) return richiesta('incorpora deve essere un elenco');
  if (grezzo.length > MAX_INCORPORAZIONI) return richiesta(`Al massimo ${MAX_INCORPORAZIONI} dati collegati in una chiamata`);
  const usati = new Set(nomiGiaUsati);
  return grezzo.map((voce: unknown, i: number) => {
    const dove = `incorpora[${i}]: `;
    const v = oggetto(voce);
    if ('incorpora' in v) return richiesta(`${dove}un dato collegato non può avere a sua volta dati collegati`);
    const dato = typeof v.dato === 'string' ? datoDi(catalogo, v.dato) : undefined;
    if (!dato) return richiesta(`${dove}dato fuori catalogo`);
    const come = typeof v.come === 'string' && v.come.trim() ? v.come.trim() : dato.codice;
    if (!NOME_USCITA.test(come)) return richiesta(`${dove}il nome usa lettere, cifre e _ (massimo 60 caratteri)`);
    if (usati.has(come)) return richiesta(`${dove}il nome ${come} compare due volte fra i campi restituiti`);
    usati.add(come);
    const modello = oggetto(v.parametri);
    for (const nome of Object.keys(modello)) {
      if (!dato.parametri.some(p => p.nome === nome)) return richiesta(`${dove}Parametro sconosciuto: ${nome}`);
    }
    // Un dato con validità si legge solo per date: le date si scrivono fisse o prese dalla riga ("{valida_dal}")
    const conDate = PARAMETRI_DATE_VALIDITA.some(nome => modello[nome] !== undefined && modello[nome] !== null && modello[nome] !== '');
    if (richiedeIntervallo(dato.parametri.map(p => p.nome)) && !conDate) {
      return richiesta(`${dove}${MESSAGGIO_INTERVALLO_MANCANTE}, fisse o prese dalla riga come "{valida_dal}"`, 'PARAMETRO_MANCANTE', 'valida_dal');
    }
    let forma: ReturnType<typeof validaForma>;
    try {
      forma = validaForma(v, dato, dove);
    } catch (errore) {
      // Anche gli errori dei campi e dei calcolati dicono in quale dato collegato sono
      const e = errore as { message?: string; details?: { codice?: string; parametro?: string } };
      if (e.message?.startsWith(dove)) throw errore;
      return richiesta(`${dove}${e.message ?? 'richiesta non valida'}`, e.details?.codice, e.details?.parametro);
    }
    return { ...forma, dato, come, modello, uno: v.uno === true };
  });
};

const SEGNAPOSTO = /\{([A-Za-z0-9_.]+)\}/g;

/**
 * Riempie i parametri di un dato collegato con la riga del dato principale. Un testo che è solo "{campo}"
 * prende il valore com'è; un testo con altro attorno ne prende il testo. Un valore che resta vuoto si toglie.
 */
export const riempiModello = (modello: Record<string, unknown>, riga: unknown): Record<string, unknown> => {
  const risolti: Record<string, unknown> = {};
  for (const [nome, valore] of Object.entries(modello)) {
    let risolto: unknown = valore;
    if (typeof valore === 'string') {
      const intero = /^\{([A-Za-z0-9_.]+)\}$/.exec(valore);
      risolto = intero
        ? leggiPercorso(riga, intero[1])
        : valore.replace(SEGNAPOSTO, (_m, percorso: string) => {
          const v = leggiPercorso(riga, percorso);
          return v === undefined || v === null ? '' : String(v);
        });
    }
    if (risolto !== undefined && risolto !== null && risolto !== '') risolti[nome] = risolto;
  }
  return risolti;
};

/** Esegue i compiti al più `n` alla volta, mantenendo l'ordine dei risultati. */
export const inParallelo = async <T>(compiti: (() => Promise<T>)[], n: number = LETTURE_IN_PARALLELO): Promise<T[]> => {
  const risultati: T[] = new Array(compiti.length);
  let prossimo = 0;
  const lavoratore = async (): Promise<void> => {
    while (prossimo < compiti.length) {
      const i = prossimo;
      prossimo += 1;
      risultati[i] = await compiti[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, compiti.length) }, lavoratore));
  return risultati;
};
