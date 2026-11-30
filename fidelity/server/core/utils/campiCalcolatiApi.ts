import { NOME_USCITA, PERCORSO_CAMPO, SEGMENTI_VIETATI, leggiPercorso, richiesta } from './apiQuery';

/**
 * Campi calcolati dei dati delle API (spec fidelity/api-per-gdo): la GDO aggiunge un campo derivato
 * scegliendo una funzione fra quelle qui sotto e i suoi argomenti. Nessun codice libero: si può solo
 * comporre quello che questo elenco permette, e il calcolo avviene a ogni chiamata.
 */

export type NomeFunzione =
  | 'percentuale_sconto'
  | 'concat'
  | 'se_vuoto'
  | 'arrotonda'
  | 'data'
  | 'url'
  | 'maiuscolo'
  | 'minuscolo';

export type ArgomentoCalcolato = { campo: string } | { valore: string | number };

export interface CampoCalcolato {
  /** Nome in uscita. */
  come: string;
  funzione: NomeFunzione;
  argomenti: ArgomentoCalcolato[];
}

export interface DescrizioneFunzione {
  nome: NomeFunzione;
  titolo: string;
  descrizione: string;
  minArgomenti: number;
  /** null: nessun massimo (fino a MAX_ARGOMENTI). */
  maxArgomenti: number | null;
  /** Segnaposto per i nomi degli argomenti, per l'editor. */
  argomenti: string[];
}

export const MAX_CAMPI_CALCOLATI = 20;
const MAX_ARGOMENTI = 10;
const MAX_LUNGHEZZA_VALORE = 200;

export const FUNZIONI_CALCOLATE: readonly DescrizioneFunzione[] = [
  { nome: 'percentuale_sconto', titolo: 'Sconto in percentuale', descrizione: 'Quanto è sceso il prezzo rispetto al prezzo barrato, in %.', minArgomenti: 2, maxArgomenti: 2, argomenti: ['Prezzo', 'Prezzo barrato'] },
  { nome: 'concat', titolo: 'Unisci testi', descrizione: 'Unisce campi e testi fissi, saltando i campi vuoti.', minArgomenti: 2, maxArgomenti: null, argomenti: ['Testo'] },
  { nome: 'se_vuoto', titolo: 'Se vuoto', descrizione: 'Il primo valore se c\'è, altrimenti il secondo.', minArgomenti: 2, maxArgomenti: 2, argomenti: ['Valore', 'Se vuoto'] },
  { nome: 'arrotonda', titolo: 'Arrotonda', descrizione: 'Arrotonda un numero ai decimali indicati (da 0 a 6).', minArgomenti: 1, maxArgomenti: 2, argomenti: ['Numero', 'Decimali'] },
  { nome: 'data', titolo: 'Data gg/mm/aaaa', descrizione: 'Scrive una data come gg/mm/aaaa.', minArgomenti: 1, maxArgomenti: 1, argomenti: ['Data'] },
  { nome: 'url', titolo: 'Indirizzo completo', descrizione: 'Aggiunge l\'indirizzo di Fidelity a un percorso (per le foto e i file).', minArgomenti: 1, maxArgomenti: 1, argomenti: ['Percorso'] },
  { nome: 'maiuscolo', titolo: 'Maiuscolo', descrizione: 'Scrive il testo in maiuscolo.', minArgomenti: 1, maxArgomenti: 1, argomenti: ['Testo'] },
  { nome: 'minuscolo', titolo: 'Minuscolo', descrizione: 'Scrive il testo in minuscolo.', minArgomenti: 1, maxArgomenti: 1, argomenti: ['Testo'] },
];

const vuoto = (v: unknown): boolean => v === null || v === undefined || v === '';

/** Numeri anche scritti all'italiana ("1,99"); altro valore: null. */
export const comeNumero = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const comeTesto = (v: unknown): string | null => {
  if (vuoto(v)) return null;
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
};

const arrotondaA = (n: number, decimali: number): number => {
  const f = 10 ** decimali;
  return Math.round(n * f) / f;
};

const dataItaliana = (v: unknown): string | null => {
  if (vuoto(v)) return null;
  const testo = String(v);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(testo);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const d = new Date(testo);
  if (Number.isNaN(d.getTime())) return null;
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
};

export interface ContestoCalcolo {
  /** Origine del server (https://host), per la funzione url. */
  origine: string;
}

const valoreDi = (riga: unknown, argomento: ArgomentoCalcolato): unknown =>
  'campo' in argomento ? leggiPercorso(riga, argomento.campo) : argomento.valore;

/** Valore di un campo calcolato per una riga; null quando non si può calcolare. */
export const calcola = (riga: unknown, campo: CampoCalcolato, contesto: ContestoCalcolo): unknown => {
  const v = campo.argomenti.map(a => valoreDi(riga, a));
  switch (campo.funzione) {
    case 'percentuale_sconto': {
      const prezzo = comeNumero(v[0]);
      const barrato = comeNumero(v[1]);
      if (prezzo === null || barrato === null || barrato <= 0 || prezzo < 0) return null;
      return arrotondaA(((barrato - prezzo) / barrato) * 100, 1);
    }
    case 'concat': {
      const parti = v.map(comeTesto).filter((p): p is string => p !== null);
      return parti.length === 0 ? null : parti.join('');
    }
    case 'se_vuoto':
      return vuoto(v[0]) ? (v[1] ?? null) : v[0];
    case 'arrotonda': {
      const n = comeNumero(v[0]);
      if (n === null) return null;
      const d = v.length > 1 ? comeNumero(v[1]) : 0;
      return arrotondaA(n, d === null ? 0 : Math.min(6, Math.max(0, Math.trunc(d))));
    }
    case 'data':
      return dataItaliana(v[0]);
    case 'url': {
      const t = comeTesto(v[0]);
      if (t === null) return null;
      if (/^https?:\/\//i.test(t)) return t;
      return `${contesto.origine.replace(/\/+$/, '')}${t.startsWith('/') ? '' : '/'}${t}`;
    }
    case 'maiuscolo':
      return comeTesto(v[0])?.toUpperCase() ?? null;
    case 'minuscolo':
      return comeTesto(v[0])?.toLowerCase() ?? null;
  }
};

/** Controlla i campi calcolati scritti dall'utente. `nomiGiaUsati`: i nomi in uscita dei campi normali. */
export const validaCampiCalcolati = (valore: unknown, nomiGiaUsati: string[]): CampoCalcolato[] => {
  if (valore === undefined || valore === null) return [];
  if (!Array.isArray(valore)) return richiesta('campi_calcolati deve essere un elenco');
  if (valore.length > MAX_CAMPI_CALCOLATI) return richiesta(`Al massimo ${MAX_CAMPI_CALCOLATI} campi calcolati`);
  const usati = new Set(nomiGiaUsati);
  return valore.map((voce: unknown) => {
    const { come, funzione, argomenti } = (voce ?? {}) as Record<string, unknown>;
    if (typeof come !== 'string' || !NOME_USCITA.test(come.trim())) {
      return richiesta('Il nome di un campo calcolato usa lettere, cifre e _ (massimo 60 caratteri)');
    }
    const nome = come.trim();
    if (usati.has(nome)) return richiesta(`Il nome ${nome} compare due volte fra i campi restituiti`);
    usati.add(nome);
    const descrizione = FUNZIONI_CALCOLATE.find(f => f.nome === funzione);
    if (!descrizione) return richiesta(`${nome}: funzione sconosciuta`);
    if (!Array.isArray(argomenti)) return richiesta(`${nome}: mancano gli argomenti`);
    const massimo = descrizione.maxArgomenti ?? MAX_ARGOMENTI;
    if (argomenti.length < descrizione.minArgomenti || argomenti.length > massimo) {
      return richiesta(`${nome}: ${descrizione.titolo} vuole da ${descrizione.minArgomenti} a ${massimo} argomenti`);
    }
    const args = argomenti.map((a: unknown): ArgomentoCalcolato => {
      const { campo, valore: fisso } = (a ?? {}) as Record<string, unknown>;
      if (typeof campo === 'string') {
        if (!PERCORSO_CAMPO.test(campo) || campo.length > 120 || campo.split('.').some(s => SEGMENTI_VIETATI.has(s))) {
          return richiesta(`${nome}: campo non valido (${campo})`);
        }
        return { campo };
      }
      if (typeof fisso === 'number' && Number.isFinite(fisso)) return { valore: fisso };
      if (typeof fisso === 'string' && fisso.length <= MAX_LUNGHEZZA_VALORE) return { valore: fisso };
      return richiesta(`${nome}: ogni argomento è un campo o un valore fisso`);
    });
    return { come: nome, funzione: descrizione.nome, argomenti: args };
  });
};
