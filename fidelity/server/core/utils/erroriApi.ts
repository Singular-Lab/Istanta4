/**
 * Errori stabili delle API dei dati (spec fidelity/api-per-gdo): ogni errore ha un codice che una macchina
 * può leggere, un messaggio per una persona, il parametro a cui si riferisce e l'identificativo della richiesta.
 */

export const CODICI_ERRORE_API = [
  'CHIAVE_MANCANTE',
  'CHIAVE_NON_VALIDA',
  'CHIAVE_SCADUTA',
  'DATO_NON_PERMESSO',
  'IP_NON_AMMESSO',
  'LIMITE_RAGGIUNTO',
  'BUDGET_SUPERATO',
  'PARAMETRO_SCONOSCIUTO',
  'PARAMETRO_MANCANTE',
  'PARAMETRO_NON_VALIDO',
  'CAMPO_NON_VALIDO',
  'CURSORE_NON_VALIDO',
  'DATO_NON_TROVATO',
  'RICHIESTA_NON_VALIDA',
  'ERRORE_INTERNO',
] as const;

export type CodiceErroreApi = (typeof CODICI_ERRORE_API)[number];

export class ErroreApi extends Error {
  constructor(
    readonly httpStatus: number,
    readonly codice: CodiceErroreApi,
    message: string,
    readonly parametro?: string,
    readonly ritentaTraSecondi?: number
  ) {
    super(message);
    this.name = 'ErroreApi';
  }
}

export interface CorpoErroreApi {
  success: false;
  errore: { codice: CodiceErroreApi; messaggio: string; parametro?: string; richiesta_id: string };
}

const CODICE_PER_STATO: Record<number, CodiceErroreApi> = {
  400: 'RICHIESTA_NON_VALIDA',
  401: 'CHIAVE_NON_VALIDA',
  403: 'DATO_NON_PERMESSO',
  404: 'DATO_NON_TROVATO',
  422: 'BUDGET_SUPERATO',
  429: 'LIMITE_RAGGIUNTO',
};

const eCodiceNoto = (v: unknown): v is CodiceErroreApi => typeof v === 'string' && (CODICI_ERRORE_API as readonly string[]).includes(v);

/** Dall'errore lanciato dal codice (ErroreApi o errore dell'applicazione) alla risposta stabile. Un errore interno non rivela niente. */
export const rispostaErrore = (errore: unknown, richiestaId: string): { stato: number; corpo: CorpoErroreApi; ritentaTraSecondi?: number } => {
  if (errore instanceof ErroreApi) {
    return {
      stato: errore.httpStatus,
      ritentaTraSecondi: errore.ritentaTraSecondi,
      corpo: { success: false, errore: { codice: errore.codice, messaggio: errore.message, ...(errore.parametro ? { parametro: errore.parametro } : {}), richiesta_id: richiestaId } },
    };
  }
  const e = (errore ?? {}) as { httpStatus?: number; message?: string; details?: { codice?: unknown; parametro?: unknown } };
  const stato = typeof e.httpStatus === 'number' && e.httpStatus >= 400 && e.httpStatus < 500 ? e.httpStatus : 500;
  if (stato === 500) {
    return { stato, corpo: { success: false, errore: { codice: 'ERRORE_INTERNO', messaggio: 'Errore interno: riprova, o comunica l\'identificativo della richiesta', richiesta_id: richiestaId } } };
  }
  const codice = eCodiceNoto(e.details?.codice) ? e.details.codice : (CODICE_PER_STATO[stato] ?? 'RICHIESTA_NON_VALIDA');
  const parametro = typeof e.details?.parametro === 'string' ? e.details.parametro : undefined;
  return { stato, corpo: { success: false, errore: { codice, messaggio: e.message ?? 'Richiesta non valida', ...(parametro ? { parametro } : {}), richiesta_id: richiestaId } } };
};
