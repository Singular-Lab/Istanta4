import { elencoDiTesti, richiesta, validaFiltri } from './apiQuery';
import { intervalloDaParametri, intervalloRichiesto, richiedeIntervallo, risolviData } from './dateDinamicheApi';
import type { FiltroApiDato } from '../models/api_gdo';

/**
 * Parametri dei dati delle API (spec fidelity/api-per-gdo): ogni dato dichiara quali parametri ha e chi
 * chiama li manda a ogni richiesta. Qui si controllano i valori.
 */

export type TipoParametro = 'testo' | 'intero' | 'booleano' | 'elenco' | 'filtri' | 'data';

export interface ParametroDato {
  nome: string;
  tipo: TipoParametro;
  titolo: string;
  descrizione: string;
  obbligatorio?: boolean;
  /** Valori ammessi, per un testo. */
  valori?: readonly string[];
  /** Valore di partenza quando non lo indica nessuno. */
  predefinito?: unknown;
}

const MAX_TESTO = 200;
const MAX_ELENCO = 50;

/** Porta un valore al tipo del parametro, o rifiuta con un errore che dice quale parametro. */
export const coerci = (parametro: ParametroDato, valore: unknown): unknown => {
  const nome = parametro.nome;
  switch (parametro.tipo) {
    case 'testo': {
      if (typeof valore !== 'string' && typeof valore !== 'number') return richiesta(`${nome} deve essere un testo`, 'PARAMETRO_NON_VALIDO', nome);
      const testo = String(valore).trim();
      if (testo.length > MAX_TESTO) return richiesta(`${nome} è troppo lungo (massimo ${MAX_TESTO} caratteri)`, 'PARAMETRO_NON_VALIDO', nome);
      if (parametro.valori && !parametro.valori.includes(testo)) {
        return richiesta(`${nome} deve essere uno fra: ${parametro.valori.join(', ')}`, 'PARAMETRO_NON_VALIDO', nome);
      }
      return testo;
    }
    case 'intero': {
      const n = typeof valore === 'string' && valore.trim() !== '' ? Number(valore) : valore;
      if (typeof n !== 'number' || !Number.isInteger(n)) return richiesta(`${nome} deve essere un numero intero`, 'PARAMETRO_NON_VALIDO', nome);
      return n;
    }
    case 'booleano': {
      if (valore === true || valore === 'true' || valore === '1') return true;
      if (valore === false || valore === 'false' || valore === '0') return false;
      return richiesta(`${nome} deve essere true o false`, 'PARAMETRO_NON_VALIDO', nome);
    }
    case 'elenco': {
      const voci = typeof valore === 'string' ? valore.split(',').map(v => v.trim()).filter(Boolean) : valore;
      const testi = elencoDiTesti(voci, nome);
      if (testi.length > MAX_ELENCO) return richiesta(`${nome} ha troppi valori (massimo ${MAX_ELENCO})`, 'PARAMETRO_NON_VALIDO', nome);
      return testi;
    }
    case 'data':
      return risolviData(valore, nome);
    case 'filtri': {
      let dati = valore;
      if (typeof valore === 'string') {
        try { dati = JSON.parse(valore); } catch { return richiesta(`${nome} deve essere un JSON di gruppi di condizioni`, 'PARAMETRO_NON_VALIDO', nome); }
      }
      return validaFiltri(dati) as FiltroApiDato[][];
    }
  }
};

const mancante = (valore: unknown): boolean =>
  valore === undefined || valore === null || valore === '' || (Array.isArray(valore) && valore.length === 0);

/**
 * I parametri con cui leggere il dato, dalla chiamata. Un parametro che il dato non ha è un errore, come
 * un valore di tipo sbagliato o un obbligatorio senza valore.
 */
export const risolviParametri = (
  schema: readonly ParametroDato[],
  richiesti: Record<string, unknown>
): Record<string, unknown> => {
  const risolti: Record<string, unknown> = {};
  for (const [nome, valore] of Object.entries(richiesti)) {
    const parametro = schema.find(p => p.nome === nome);
    if (!parametro) return richiesta(`Parametro sconosciuto: ${nome}`, 'PARAMETRO_SCONOSCIUTO', nome);
    if (mancante(valore)) continue;
    risolti[nome] = coerci(parametro, valore);
  }
  for (const p of schema) {
    if (risolti[p.nome] === undefined && p.predefinito !== undefined) risolti[p.nome] = p.predefinito;
    if (p.obbligatorio && mancante(risolti[p.nome])) return richiesta(`Manca il parametro ${p.nome}`, 'PARAMETRO_MANCANTE', p.nome);
  }
  // Un dato con validità si legge solo per date: almeno un estremo, e l'inizio non dopo la fine
  if (richiedeIntervallo(schema.map(p => p.nome))) intervalloRichiesto(risolti);
  else intervalloDaParametri(risolti);
  return risolti;
};
