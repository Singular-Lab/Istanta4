import { MAX_RIGHE_PER_PAGINA, RIGHE_PER_PAGINA_DEFAULT, richiesta, type CampoUscita } from './apiQuery';
import type { CampoCalcolato } from './campiCalcolatiApi';
import type { DatoApi } from './catalogoDatiApi';
import { nomiDiPrimoLivello, validaForma } from './formaRichiestaApi';
import { MAX_RIGHE_CON_INCORPORA, validaIncorpora, type IncorporaValidata } from './incorporaDatiApi';
import { risolviParametri } from './parametriApi';

/**
 * La richiesta a un dato delle API (spec fidelity/api-per-gdo): chi chiama decide parametri, campi (anche
 * rinominati), campi calcolati, ordine e pagina. Niente è salvato: qui si legge la richiesta e la si controlla.
 */

export interface RichiestaGrezza {
  parametri: Record<string, unknown>;
  campi?: unknown;
  calcolati?: unknown;
  ordina_per?: unknown;
  ordine?: unknown;
  pagina?: unknown;
  righe_per_pagina?: unknown;
  incorpora?: unknown;
  cursore?: unknown;
  interfaccia?: unknown;
}

export interface RichiestaDato {
  parametri: Record<string, unknown>;
  campi: CampoUscita[];
  /** Escono anche tutti i campi dell'installazione della riga (FormaRichiesta.liberi). */
  liberi: boolean;
  calcolati: CampoCalcolato[];
  ordina_per: string | null;
  ordine: 'asc' | 'desc';
  pagina: unknown;
  righe_per_pagina: number;
  incorpora: IncorporaValidata[];
  /** Il cursore della pagina chiesta, se c'è: al posto di `pagina`. */
  cursore: string | null;
  /** Al posto del JSON, la pagina HTML dimostrativa della risposta (DatoApi.interfaccia). */
  interfaccia: boolean;
}

const CHIAVI_DELLA_RICHIESTA = ['parametri', 'campi', 'calcolati', 'ordina_per', 'ordine', 'pagina', 'righe_per_pagina', 'incorpora', 'cursore', 'interfaccia'] as const;

const oggetto = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

/**
 * Unisce corpo e indirizzo. Le chiavi della richiesta (campi, calcolati, ordine, pagina...) sono quelle di
 * CHIAVI_DELLA_RICHIESTA; ogni altra chiave dell'indirizzo è un parametro del dato e si somma a `parametri`
 * del corpo. Nell'indirizzo `campi` è un elenco separato da virgole.
 */
export const leggiRichiesta = (corpo: unknown, indirizzo: unknown): RichiestaGrezza => {
  const c = oggetto(corpo);
  const q = oggetto(indirizzo);
  const parametri = { ...oggetto(c.parametri) };
  for (const [nome, valore] of Object.entries(q)) {
    if (!(CHIAVI_DELLA_RICHIESTA as readonly string[]).includes(nome)) parametri[nome] = valore;
  }
  const scelta = (nome: (typeof CHIAVI_DELLA_RICHIESTA)[number]) => (q[nome] !== undefined ? q[nome] : c[nome]);
  const campi = scelta('campi');
  return {
    parametri,
    campi: typeof campi === 'string' ? campi.split(',').map(v => v.trim()).filter(Boolean) : campi,
    calcolati: scelta('calcolati'),
    ordina_per: scelta('ordina_per'),
    ordine: scelta('ordine'),
    pagina: scelta('pagina'),
    righe_per_pagina: scelta('righe_per_pagina'),
    // I dati collegati sono un elenco di oggetti: si scrivono nel corpo, non nell'indirizzo
    incorpora: c.incorpora,
    cursore: scelta('cursore'),
    interfaccia: scelta('interfaccia'),
  };
};

/**
 * La richiesta chiede la pagina dimostrativa al posto del JSON? Sì con true (o "true", "1"); no senza, o con
 * false ("false", "0"). Un altro valore è un errore su interfaccia.
 */
export const interfacciaChiesta = (valore: unknown): boolean => {
  if (valore === undefined || valore === null || valore === '' || valore === false || valore === 'false' || valore === '0') return false;
  if (valore === true || valore === 'true' || valore === '1') return true;
  return richiesta('interfaccia vale true oppure false', 'PARAMETRO_NON_VALIDO', 'interfaccia');
};

/**
 * Controlla la richiesta contro il dato: parametri, campi, calcolati, ordine, dati collegati e dimensione.
 * `catalogo`: i dati dell'installazione, fra cui si scelgono i dati collegati.
 */
export const validaRichiesta = (grezza: RichiestaGrezza, dato: DatoApi, catalogo: readonly DatoApi[]): RichiestaDato => {
  const parametri = risolviParametri(dato.parametri, grezza.parametri);
  const { campi, liberi, calcolati, ordina_per, ordine } = validaForma(grezza, dato);
  const incorpora = validaIncorpora(grezza.incorpora, nomiDiPrimoLivello({ campi, calcolati }), catalogo);

  // Con dati collegati ogni riga costa una lettura in più: le righe per pagina sono poche
  const massimo = incorpora.length > 0 ? MAX_RIGHE_CON_INCORPORA : MAX_RIGHE_PER_PAGINA;
  const righe = grezza.righe_per_pagina === undefined || grezza.righe_per_pagina === null || grezza.righe_per_pagina === ''
    ? Math.min(RIGHE_PER_PAGINA_DEFAULT, massimo)
    : Number(grezza.righe_per_pagina);
  if (!Number.isInteger(righe) || righe < 1 || righe > massimo) {
    return richiesta(incorpora.length > 0
      ? `Con i dati collegati le righe per pagina vanno da 1 a ${MAX_RIGHE_CON_INCORPORA}`
      : `Le righe per pagina vanno da 1 a ${MAX_RIGHE_PER_PAGINA}`);
  }

  let cursore: string | null = null;
  if (grezza.cursore !== undefined && grezza.cursore !== null && grezza.cursore !== '') {
    if (typeof grezza.cursore !== 'string' || grezza.cursore.length > 400) return richiesta('Il cursore non è valido', 'CURSORE_NON_VALIDO', 'cursore');
    if (grezza.pagina !== undefined && grezza.pagina !== null && grezza.pagina !== '') return richiesta('Usa pagina oppure cursore, non tutti e due', 'RICHIESTA_NON_VALIDA', 'cursore');
    cursore = grezza.cursore;
  }

  const interfaccia = interfacciaChiesta(grezza.interfaccia);
  if (interfaccia && !dato.interfaccia) {
    return richiesta(`Il dato ${dato.codice} non ha un'interfaccia dimostrativa: chiamalo senza interfaccia`, 'PARAMETRO_NON_VALIDO', 'interfaccia');
  }

  return { parametri, campi, liberi, calcolati, ordina_per, ordine, pagina: grezza.pagina, righe_per_pagina: righe, incorpora, cursore, interfaccia };
};
