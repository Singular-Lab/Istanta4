import type { ModificaCampi } from './tipi';

/**
 * Le modifiche ai campi grezzi di una referenza (spec correzione-volantino, "Campi del box con la
 * lettura aggiornata"): si applicano solo alle chiavi toccate, sul valore attuale della riga; ogni
 * altra chiave, anche quelle che la pagina non conosce, resta com'è. Una modifica che non cambia
 * niente non tocca la riga. Funzioni pure, uguali nel browser (anteprima) e nel server (salvataggio).
 */

type Dati = Record<string, unknown>;

/** Le colonne della riga che le modifiche possono toccare, come stanno nella tabella. */
export interface ColonneCampi {
  data_fields: unknown;
  compiled_fields: unknown;
  meccanica: unknown;
  foto: unknown;
}

export interface EsitoModifiche {
  /** Solo le colonne cambiate, col valore intero da scrivere. */
  colonne: Partial<{ data_fields: unknown; compiled_fields: Dati[]; meccanica: string; foto: string[] }>;
  /** Le chiavi toccate prima e dopo, per il registro. */
  prima: Dati;
  dopo: Dati;
  cambiate: boolean;
}

export const MASSIMA_LUNGHEZZA_TESTO = 10_000;
const MASSIMA_LUNGHEZZA_CHIAVE = 200;
const MASSIMO_FOTO = 50;

const eTestoBreve = (valore: unknown, massimo: number): valore is string => typeof valore === 'string' && valore.length <= massimo;

/** I dati della riga come oggetto: data_fields a volte è un JSON scritto come testo. */
export function datiComeOggetto(valore: unknown): { dati: Dati; comeTesto: boolean } {
  if (valore && typeof valore === 'object' && !Array.isArray(valore)) return { dati: valore as Dati, comeTesto: false };
  if (typeof valore === 'string') {
    try {
      const letto = JSON.parse(valore);
      if (letto && typeof letto === 'object' && !Array.isArray(letto)) return { dati: letto as Dati, comeTesto: true };
    } catch {
      // testo non JSON: nessun dato
    }
  }
  return { dati: {}, comeTesto: false };
}

const valoreAmmesso = (valore: unknown): boolean =>
  valore === null || typeof valore === 'boolean' || (typeof valore === 'number' && Number.isFinite(valore))
  || eTestoBreve(valore, MASSIMA_LUNGHEZZA_TESTO);

/** Null se le modifiche sono ben fatte, altrimenti il motivo. Gli indici si controllano con le colonne (applicaModifiche). */
export function problemaDelleModifiche(modifiche: unknown): string | null {
  if (!modifiche || typeof modifiche !== 'object' || Array.isArray(modifiche)) return 'Modifiche mancanti';
  const { data_fields, compiled_fields, meccanica, foto } = modifiche as ModificaCampi;
  if (data_fields !== undefined) {
    if (!data_fields || typeof data_fields !== 'object') return 'data_fields non valido';
    const imposta = data_fields.imposta ?? {};
    if (typeof imposta !== 'object' || Array.isArray(imposta)) return 'data_fields.imposta deve essere un oggetto';
    for (const [chiave, valore] of Object.entries(imposta)) {
      if (chiave.trim() === '' || chiave.length > MASSIMA_LUNGHEZZA_CHIAVE) return `Nome di campo non valido: "${chiave.slice(0, 40)}"`;
      if (!valoreAmmesso(valore)) return `Valore non valido per il campo "${chiave}": testo, numero, sì/no o vuoto`;
    }
    const togli = data_fields.togli ?? [];
    if (!Array.isArray(togli) || !togli.every(chiave => eTestoBreve(chiave, MASSIMA_LUNGHEZZA_CHIAVE))) return 'data_fields.togli deve essere un elenco di nomi';
  }
  if (compiled_fields !== undefined) {
    if (!compiled_fields || typeof compiled_fields !== 'object') return 'compiled_fields non valido';
    const modifica = compiled_fields.modifica ?? [];
    if (!Array.isArray(modifica) || !modifica.every(voce => voce && Number.isInteger(voce.indice) && voce.indice >= 0 && eTestoBreve(voce.content, MASSIMA_LUNGHEZZA_TESTO))) {
      return 'compiled_fields.modifica deve dire indice e testo';
    }
    const aggiungi = compiled_fields.aggiungi ?? [];
    if (!Array.isArray(aggiungi) || !aggiungi.every(voce => voce && eTestoBreve(voce.content, MASSIMA_LUNGHEZZA_TESTO)
      && (voce.label_name === undefined || eTestoBreve(voce.label_name, MASSIMA_LUNGHEZZA_CHIAVE))
      && (voce.paragraph_name === undefined || eTestoBreve(voce.paragraph_name, MASSIMA_LUNGHEZZA_CHIAVE)))) {
      return 'compiled_fields.aggiungi deve dire il testo di ogni voce';
    }
  }
  if (meccanica !== undefined && !eTestoBreve(meccanica, MASSIMA_LUNGHEZZA_CHIAVE)) return 'meccanica deve essere un testo';
  if (foto !== undefined && (!Array.isArray(foto) || foto.length > MASSIMO_FOTO || !foto.every(guid => eTestoBreve(guid, MASSIMA_LUNGHEZZA_CHIAVE) && guid.trim() !== ''))) {
    return 'foto deve essere un elenco di identificativi';
  }
  return null;
}

const uguali = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Le modifiche sulle colonne attuali della riga: le colonne da scrivere (intere, con le sole chiavi
 * toccate cambiate) e le chiavi toccate prima e dopo. Lancia un Error se un indice di
 * compiled_fields non esiste.
 */
export function applicaModifiche(attuali: ColonneCampi, modifiche: ModificaCampi): EsitoModifiche {
  const colonne: EsitoModifiche['colonne'] = {};
  const prima: Dati = {};
  const dopo: Dati = {};

  if (modifiche.data_fields) {
    const { dati, comeTesto } = datiComeOggetto(attuali.data_fields);
    const nuovi: Dati = { ...dati };
    const primaDati: Dati = {};
    const dopoDati: Dati = {};
    for (const chiave of modifiche.data_fields.togli ?? []) {
      if (!(chiave in nuovi)) continue;
      primaDati[chiave] = nuovi[chiave];
      dopoDati[chiave] = null;
      delete nuovi[chiave];
    }
    for (const [chiave, valore] of Object.entries(modifiche.data_fields.imposta ?? {})) {
      if (chiave in nuovi && uguali(nuovi[chiave], valore)) continue;
      primaDati[chiave] = chiave in dati ? dati[chiave] : null;
      dopoDati[chiave] = valore;
      nuovi[chiave] = valore;
    }
    if (Object.keys(dopoDati).length > 0) {
      colonne.data_fields = comeTesto ? JSON.stringify(nuovi) : nuovi;
      prima.data_fields = primaDati;
      dopo.data_fields = dopoDati;
    }
  }

  if (modifiche.compiled_fields) {
    const voci: Dati[] = Array.isArray(attuali.compiled_fields)
      ? (attuali.compiled_fields as unknown[]).map(voce => (voce && typeof voce === 'object' ? { ...(voce as Dati) } : {}))
      : [];
    const primaVoci: Dati = {};
    const dopoVoci: Dati = {};
    for (const { indice, content } of modifiche.compiled_fields.modifica ?? []) {
      if (indice >= voci.length) throw new Error(`compiled_fields: la voce ${indice} non esiste`);
      if (voci[indice].content === content) continue;
      primaVoci[indice] = voci[indice].content ?? null;
      dopoVoci[indice] = content;
      voci[indice] = { ...voci[indice], content };
    }
    for (const voce of modifiche.compiled_fields.aggiungi ?? []) {
      const nuova: Dati = { content: voce.content };
      if (voce.label_name !== undefined) nuova.label_name = voce.label_name;
      if (voce.paragraph_name !== undefined) nuova.paragraph_name = voce.paragraph_name;
      dopoVoci[voci.length] = voce.content;
      primaVoci[voci.length] = null;
      voci.push(nuova);
    }
    if (Object.keys(dopoVoci).length > 0) {
      colonne.compiled_fields = voci;
      prima.compiled_fields = primaVoci;
      dopo.compiled_fields = dopoVoci;
    }
  }

  if (modifiche.meccanica !== undefined && modifiche.meccanica !== (attuali.meccanica ?? '')) {
    colonne.meccanica = modifiche.meccanica;
    prima.meccanica = attuali.meccanica ?? '';
    dopo.meccanica = modifiche.meccanica;
  }

  if (modifiche.foto !== undefined) {
    const attualiFoto = Array.isArray(attuali.foto) ? attuali.foto : [];
    if (!uguali(attualiFoto, modifiche.foto)) {
      colonne.foto = [...modifiche.foto];
      prima.foto = attualiFoto;
      dopo.foto = [...modifiche.foto];
    }
  }

  return { colonne, prima, dopo, cambiate: Object.keys(colonne).length > 0 };
}
