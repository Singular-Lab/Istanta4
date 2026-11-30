/**
 * Limiti delle API dei dati (spec fidelity/api-per-gdo). Sono stime di partenza, da tarare sul carico vero:
 * stanno qui, in un solo posto. Il limite al minuto di una chiave si può cambiare chiave per chiave.
 */

/** Richieste al minuto per chiave, se la chiave non ha un limite suo. */
export const LIMITE_MINUTO_CHIAVE = 120;
/** Richieste al minuto per tutte le chiavi di una GDO insieme. */
export const LIMITE_MINUTO_GDO = 600;
export const LIMITE_MINUTO_MASSIMO_CHIAVE = 6000;
export const FINESTRA_LIMITE_MS = 60_000;

/** Letture di dati collegati per chiamata composita. */
export const BUDGET_LETTURE_COLLEGATE = 60;
/** Tempo massimo di una chiamata, in millisecondi. */
export const BUDGET_TEMPO_MS = 25_000;

export const SCADENZE_CHIAVE_GIORNI = [30, 90, 180, 365] as const;
export const SCADENZA_CHIAVE_PREDEFINITA_GIORNI = 365;
/** Una chiave che scade entro questi giorni è "in scadenza" nell'interfaccia. */
export const GIORNI_AVVISO_SCADENZA = 30;

export const VERSIONE_API = '1';
export const PREFISSO_API = '/api/v1/q';
