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

/** Un argomento di una funzione: il suo nome nell'editor e cosa ci va. */
export interface ArgomentoFunzione {
  nome: string;
  aiuto: string;
}

/**
 * Un esempio della funzione: una riga, gli argomenti e il risultato. È un dato vero, non un testo:
 * i test lo calcolano con `calcola`, così la documentazione non può dire una cosa diversa dal calcolo.
 */
export interface EsempioFunzione {
  riga: Record<string, unknown>;
  argomenti: ArgomentoCalcolato[];
  risultato: string | number | null;
}

export interface DescrizioneFunzione {
  nome: NomeFunzione;
  titolo: string;
  /** Cosa calcola, in una o due frasi. */
  descrizione: string;
  minArgomenti: number;
  /** null: nessun massimo (fino a MAX_ARGOMENTI). */
  maxArgomenti: number | null;
  /** Gli argomenti in ordine; l'ultimo vale anche per quelli in più (unisci testi). */
  argomenti: ArgomentoFunzione[];
  /** Che cosa esce: "Un numero con un decimale", "Un testo"... */
  risultato: string;
  /** Quando esce null, dopo "Vale null se". */
  nullo: string;
  esempio: EsempioFunzione;
}

export const MAX_CAMPI_CALCOLATI = 20;
const MAX_ARGOMENTI = 10;
const MAX_LUNGHEZZA_VALORE = 200;

/** L'origine usata nell'esempio dell'indirizzo completo: nelle chiamate vere è quella del server. */
export const ORIGINE_ESEMPIO = 'https://fidelity.esempio.it';

export const FUNZIONI_CALCOLATE: readonly DescrizioneFunzione[] = [
  {
    nome: 'percentuale_sconto',
    titolo: 'Sconto in percentuale',
    descrizione: 'Di quanto è sceso il prezzo rispetto al prezzo barrato: (prezzo barrato - prezzo) / prezzo barrato x 100.',
    minArgomenti: 2,
    maxArgomenti: 2,
    argomenti: [
      { nome: 'Prezzo', aiuto: 'Il prezzo in offerta: un campo numerico, per esempio prezzo.' },
      { nome: 'Prezzo barrato', aiuto: 'Il prezzo di prima, per esempio prezzo_barrato.' },
    ],
    risultato: 'Un numero con un decimale.',
    nullo: 'manca uno dei due prezzi, il prezzo barrato è zero o il prezzo è negativo',
    esempio: { riga: { prezzo: 1.5, prezzo_barrato: 2 }, argomenti: [{ campo: 'prezzo' }, { campo: 'prezzo_barrato' }], risultato: 25 },
  },
  {
    nome: 'concat',
    titolo: 'Unisci testi',
    descrizione: 'Unisce nell\'ordine campi e testi fissi, senza aggiungere spazi. I campi vuoti si saltano.',
    minArgomenti: 2,
    maxArgomenti: null,
    argomenti: [
      { nome: 'Testo', aiuto: 'Un campo o un testo fisso. Per separare due campi metti in mezzo un valore fisso, per esempio uno spazio o " - ".' },
    ],
    risultato: 'Un testo.',
    nullo: 'tutti i valori sono vuoti',
    esempio: {
      riga: { nome: 'Pasta di semola', marca: 'Marca Uno' },
      argomenti: [{ campo: 'nome' }, { valore: ' ' }, { campo: 'marca' }],
      risultato: 'Pasta di semola Marca Uno',
    },
  },
  {
    nome: 'se_vuoto',
    titolo: 'Se vuoto',
    descrizione: 'Il primo valore quando c\'è; quando è vuoto, il secondo.',
    minArgomenti: 2,
    maxArgomenti: 2,
    argomenti: [
      { nome: 'Valore', aiuto: 'Il campo da restituire quando ha un valore.' },
      { nome: 'Se vuoto', aiuto: 'Il valore di riserva: un testo fisso o un altro campo.' },
    ],
    risultato: 'Il primo valore, o il secondo, com\'è.',
    nullo: 'sono vuoti tutti e due',
    esempio: { riga: { marca: null }, argomenti: [{ campo: 'marca' }, { valore: 'Senza marca' }], risultato: 'Senza marca' },
  },
  {
    nome: 'arrotonda',
    titolo: 'Arrotonda',
    descrizione: 'Arrotonda un numero ai decimali indicati.',
    minArgomenti: 1,
    maxArgomenti: 2,
    argomenti: [
      { nome: 'Numero', aiuto: 'Un campo numerico, per esempio quota_fidelity.' },
      { nome: 'Decimali', aiuto: 'Da 0 a 6. Facoltativo: senza, il numero diventa intero.' },
    ],
    risultato: 'Un numero.',
    nullo: 'il primo argomento non è un numero',
    esempio: { riga: { quota_fidelity: 30.41 }, argomenti: [{ campo: 'quota_fidelity' }, { valore: 0 }], risultato: 30 },
  },
  {
    nome: 'data',
    titolo: 'Data gg/mm/aaaa',
    descrizione: 'Scrive una data AAAA-MM-GG, come escono le date dei dati, nella forma gg/mm/aaaa.',
    minArgomenti: 1,
    maxArgomenti: 1,
    argomenti: [{ nome: 'Data', aiuto: 'Un campo data, per esempio promozione.valida_dal.' }],
    risultato: 'Un testo gg/mm/aaaa.',
    nullo: 'il campo è vuoto o non è una data',
    esempio: { riga: { promozione: { valida_dal: '2026-10-26' } }, argomenti: [{ campo: 'promozione.valida_dal' }], risultato: '26/10/2026' },
  },
  {
    nome: 'url',
    titolo: 'Indirizzo completo',
    descrizione: 'Mette l\'indirizzo del server di Istanta Web Platform davanti a un percorso che comincia con /. Foto, anteprime, loghi e download escono già completi: serve per i percorsi dentro i campi dell\'installazione.',
    minArgomenti: 1,
    maxArgomenti: 1,
    argomenti: [{ nome: 'Percorso', aiuto: 'Un campo con un percorso, per esempio /olimpo/...; un indirizzo già completo resta com\'è.' }],
    risultato: 'Un indirizzo https://...',
    nullo: 'il campo è vuoto',
    esempio: { riga: { scheda: '/olimpo/documenti/123' }, argomenti: [{ campo: 'scheda' }], risultato: `${ORIGINE_ESEMPIO}/olimpo/documenti/123` },
  },
  {
    nome: 'maiuscolo',
    titolo: 'Maiuscolo',
    descrizione: 'Scrive il testo tutto in maiuscolo.',
    minArgomenti: 1,
    maxArgomenti: 1,
    argomenti: [{ nome: 'Testo', aiuto: 'Un campo di testo, per esempio canale.nome.' }],
    risultato: 'Un testo.',
    nullo: 'il campo è vuoto',
    esempio: { riga: { canale: { nome: 'Superstore' } }, argomenti: [{ campo: 'canale.nome' }], risultato: 'SUPERSTORE' },
  },
  {
    nome: 'minuscolo',
    titolo: 'Minuscolo',
    descrizione: 'Scrive il testo tutto in minuscolo.',
    minArgomenti: 1,
    maxArgomenti: 1,
    argomenti: [{ nome: 'Testo', aiuto: 'Un campo di testo, per esempio area.nome.' }],
    risultato: 'Un testo.',
    nullo: 'il campo è vuoto',
    esempio: { riga: { area: { nome: 'Liguria' } }, argomenti: [{ campo: 'area.nome' }], risultato: 'liguria' },
  },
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
