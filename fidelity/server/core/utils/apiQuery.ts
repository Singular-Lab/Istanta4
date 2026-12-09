import { BadRequestError } from '../../../lib/errors';
import type { FiltroApiDato } from '../models/api_gdo';

/**
 * Regole pure delle query per GDO (spec fidelity/api-per-gdo): validazione di quello che
 * l'utente scrive, proiezione dei campi e impaginazione. Niente database: si prova da sola.
 */

export const SLUG_VALIDO = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const PERCORSO_CAMPO = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/;
export const NOME_USCITA = /^[A-Za-z0-9_]{1,60}$/;
export const SEGMENTI_VIETATI = new Set(['__proto__', 'constructor', 'prototype']);
export const OPERATORI = ['equals', 'not_equals', 'greater_than', 'less_than', 'contains', 'not_contains', 'in', 'not_in'] as const;
export const MAX_CAMPI = 100;
export const MAX_RIGHE_PER_PAGINA = 500;
export const RIGHE_PER_PAGINA_DEFAULT = 100;

/** Richiesta non valida. `codice` e `parametro` finiscono nell'errore stabile che l'API restituisce (utils/erroriApi.ts). */
export const richiesta = (message: string, codice = 'RICHIESTA_NON_VALIDA', parametro?: string): never => {
  throw new BadRequestError({ message, details: { codice, ...(parametro ? { parametro } : {}) } });
};

export const validaSlug = (valore: unknown, cosa: string): string => {
  if (typeof valore !== 'string') return richiesta(`${cosa}: l'indirizzo è obbligatorio`);
  const slug = valore.trim().toLowerCase();
  if (slug.length < 3 || slug.length > 60 || !SLUG_VALIDO.test(slug)) {
    return richiesta(`${cosa}: l'indirizzo deve avere da 3 a 60 caratteri fra lettere minuscole, cifre e trattini`);
  }
  return slug;
};

export const elencoDiTesti = (valore: unknown, nome: string): string[] => {
  if (valore === undefined || valore === null) return [];
  if (!Array.isArray(valore) || !valore.every(v => typeof v === 'string' && v.trim() !== '')) {
    return richiesta(`${nome} deve essere un elenco di testi`);
  }
  return [...new Set(valore.map(v => v.trim()))];
};

export const validaFiltri = (valore: unknown): FiltroApiDato[][] => {
  if (valore === undefined || valore === null) return [];
  if (!Array.isArray(valore)) return richiesta('filtri deve essere un elenco di gruppi di condizioni');
  return valore.map((gruppo, i) => {
    if (!Array.isArray(gruppo)) return richiesta(`Il gruppo di filtri ${i + 1} deve essere un elenco di condizioni`);
    return gruppo.map((c: unknown): FiltroApiDato => {
      const { field, operator, value, priority } = (c ?? {}) as Record<string, unknown>;
      if (typeof field !== 'string' || !field.trim()) return richiesta(`Il gruppo di filtri ${i + 1} ha una condizione senza campo`);
      if (typeof operator !== 'string' || !(OPERATORI as readonly string[]).includes(operator)) {
        return richiesta(`Il gruppo di filtri ${i + 1} ha un operatore non valido`);
      }
      if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
        return richiesta(`Il gruppo di filtri ${i + 1} ha un valore non valido per ${field}`);
      }
      const condizione: FiltroApiDato = { field: field.trim(), operator: operator as FiltroApiDato['operator'], value: String(value) };
      if (typeof priority === 'number' && Number.isFinite(priority)) condizione.priority = priority;
      return condizione;
    });
  });
};

/** Un campo chiesto: il percorso nel dato e, se chi chiama lo vuole, il nome piatto con cui esce. */
export interface CampoChiesto {
  campo: string;
  come?: string;
}

/** Controlla la forma dei campi chiesti: percorsi validi e nomi in uscita validi. Le collisioni si controllano dopo, sull'uscita. */
export const validaCampi = (valore: unknown): CampoChiesto[] => {
  if (!Array.isArray(valore) || valore.length === 0) {
    return richiesta('Scegli almeno un campo da restituire: l\'API manda solo i campi elencati');
  }
  if (valore.length > MAX_CAMPI) return richiesta(`Al massimo ${MAX_CAMPI} campi per query`);
  return valore.map((voce: unknown) => {
    const { campo, come } = (voce ?? {}) as Record<string, unknown>;
    if (typeof campo !== 'string' || !PERCORSO_CAMPO.test(campo) || campo.split('.').some(s => SEGMENTI_VIETATI.has(s)) || campo.length > 120) {
      return richiesta(`Campo non valido: ${typeof campo === 'string' ? campo : '(vuoto)'}`, 'CAMPO_NON_VALIDO', typeof campo === 'string' ? campo : undefined);
    }
    if (come === undefined || come === null || (typeof come === 'string' && come.trim() === '')) return { campo };
    if (typeof come !== 'string' || !NOME_USCITA.test(come.trim())) {
      return richiesta(`Nome in uscita non valido per ${campo}: usa lettere, cifre e _ (massimo 60 caratteri)`);
    }
    return { campo, come: come.trim() };
  });
};

/** Un campo in uscita: da dove si legge nella riga e dove si scrive nella risposta (percorso annidato). */
export interface CampoUscita {
  sorgente: string;
  destinazione: string[];
  /** Un campo dell'installazione, non elencato nel catalogo: si legge solo se la riga lo dichiara (NOMI_LIBERI). */
  libero?: boolean;
}

/**
 * I nomi dei campi dell'installazione che una riga ha al primo livello (DatoApi.campiLiberi). Non è un campo e
 * non esce mai: dice quali chiavi della riga sono campi dell'installazione, così nessun'altra chiave della
 * sorgente esce chiedendola per nome.
 */
export const NOMI_LIBERI = Symbol('campi dell\'installazione');

/** I nomi dei campi dell'installazione di una riga, nell'ordine in cui escono; vuoto se non ne ha. */
export const nomiLiberiDi = (riga: unknown): readonly string[] => {
  if (!riga || typeof riga !== 'object') return [];
  const nomi = (riga as { [NOMI_LIBERI]?: unknown })[NOMI_LIBERI];
  return Array.isArray(nomi) ? nomi : [];
};

/**
 * Le destinazioni non si sovrappongono: lo stesso nome due volte, o un campo dentro un oggetto già
 * restituito intero (promozione e promozione.nome), sono un errore che dice quali.
 */
export const controllaUscite = (uscite: readonly CampoUscita[]): void => {
  const chiavi = uscite.map(u => u.destinazione.join('.')).sort();
  for (let i = 1; i < chiavi.length; i += 1) {
    const [prima, dopo] = [chiavi[i - 1], chiavi[i]];
    if (prima === dopo) richiesta(`Il nome ${prima} compare due volte fra i campi restituiti`);
    // In ordine, un percorso che sta dentro un altro viene subito dopo di lui: i nomi non hanno caratteri prima del punto
    if (dopo.startsWith(`${prima}.`)) richiesta(`Il campo ${dopo} compare due volte fra i campi restituiti: è già dentro ${prima}`);
  }
};

/** Valore di un percorso con punti ("dataFields.prezzo"); undefined se manca. */
export const leggiPercorso = (riga: unknown, percorso: string): unknown => {
  let corrente: unknown = riga;
  for (const segmento of percorso.split('.')) {
    if (corrente === null || typeof corrente !== 'object' || SEGMENTI_VIETATI.has(segmento)) return undefined;
    if (!Object.prototype.hasOwnProperty.call(corrente, segmento)) return undefined;
    corrente = (corrente as Record<string, unknown>)[segmento];
  }
  return corrente;
};

/**
 * Solo i campi scelti, ognuno nella sua destinazione (annidata o piatta): quello che non è elencato non esce mai.
 * Un campo dell'installazione si legge solo se la riga lo dichiara; con `tuttiILiberi` escono dopo gli altri
 * tutti quelli della riga che l'uscita non ha già.
 */
export const proiettaRiga = (riga: unknown, campi: readonly CampoUscita[], tuttiILiberi = false): Record<string, unknown> => {
  const uscita: Record<string, unknown> = {};
  const liberi = nomiLiberiDi(riga);
  for (const { sorgente, destinazione, libero } of campi) {
    const valore = libero && !liberi.includes(sorgente.split('.')[0]) ? undefined : leggiPercorso(riga, sorgente);
    let corrente = uscita;
    destinazione.slice(0, -1).forEach(segmento => {
      if (!corrente[segmento] || typeof corrente[segmento] !== 'object') corrente[segmento] = {};
      corrente = corrente[segmento] as Record<string, unknown>;
    });
    corrente[destinazione[destinazione.length - 1]] = valore === undefined ? null : valore;
  }
  if (tuttiILiberi) {
    for (const nome of liberi) {
      if (!Object.prototype.hasOwnProperty.call(uscita, nome)) uscita[nome] = leggiPercorso(riga, nome) ?? null;
    }
  }
  return uscita;
};

const confronta = (a: unknown, b: unknown): number => {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const na = Number(a);
  const nb = Number(b);
  if (typeof a !== 'object' && typeof b !== 'object' && a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a).localeCompare(String(b), 'it', { numeric: true });
};

export const ordinaRighe = (righe: Record<string, unknown>[], per: string | null, ordine: 'asc' | 'desc'): Record<string, unknown>[] => {
  if (!per) return righe;
  const segno = ordine === 'desc' ? -1 : 1;
  const vuoto = (v: unknown) => v === null || v === undefined;
  // I valori vuoti restano in fondo anche in ordine decrescente
  // per è un nome in uscita, anche annidato (promozione.valida_dal)
  return [...righe].sort((a, b) => {
    const [va, vb] = [leggiPercorso(a, per), leggiPercorso(b, per)];
    return vuoto(va) || vuoto(vb) ? confronta(va, vb) : segno * confronta(va, vb);
  });
};

export interface Pagina<T> {
  pagina: number;
  righe_per_pagina: number;
  totale: number;
  totale_pagine: number;
  dati: T[];
}

/** Chi chiama puo' chiedere meno righe di quelle della query, mai di piu'. */
export const impaginaRighe = <T>(righe: T[], tetto: number, paginaChiesta: unknown, perPaginaChiesta: unknown): Pagina<T> => {
  const intero = (v: unknown, nome: string): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1) return richiesta(`${nome} deve essere un numero intero maggiore di zero`);
    return n;
  };
  const pagina = intero(paginaChiesta, 'pagina') ?? 1;
  const perPagina = Math.min(intero(perPaginaChiesta, 'righe_per_pagina') ?? tetto, tetto);
  const totale = righe.length;
  const inizio = (pagina - 1) * perPagina;
  return {
    pagina,
    righe_per_pagina: perPagina,
    totale,
    totale_pagine: Math.max(1, Math.ceil(totale / perPagina)),
    dati: righe.slice(inizio, inizio + perPagina),
  };
};

/** Una pagina a partire da una posizione (cursore): `prossimo` è la posizione della pagina dopo, null se è l'ultima. */
export const impaginaDaPosizione = <T>(righe: T[], perPagina: number, posizione: number): Pagina<T> & { prossimo: number | null } => {
  const totale = righe.length;
  const fine = posizione + perPagina;
  return {
    pagina: Math.floor(posizione / perPagina) + 1,
    righe_per_pagina: perPagina,
    totale,
    totale_pagine: Math.max(1, Math.ceil(totale / perPagina)),
    dati: righe.slice(posizione, fine),
    prossimo: fine < totale ? fine : null,
  };
};
