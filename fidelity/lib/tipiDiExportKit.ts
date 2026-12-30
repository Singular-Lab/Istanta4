import { STATO_LAVORAZIONE_KIT_RUNTIME, STATO_PROMO } from './enums';

/**
 * Tipi di export di un kit avviato (TASK-4a7463f3). All'avvio il runtime prende quelli del design; dopo si
 * possono aggiungere e togliere, senza toccare il design. Prima li prende Istanta, poi FP.
 *
 * Regole pure, senza database: le usano il server (KitRuntimeController) e la pagina del kit.
 */

/** Un tipo di export come sta in runtime_kit.tipi_di_export_in_kit e in kit_maschera.tipi_di_export_in_kit. */
export interface TipoDiExportSalvato {
  tipo_di_export_guid_id: string;
  filtro?: unknown[] | null;
  use_webhook?: boolean;
  webhook_events?: string;
}

/** Un tipo di export fra quelli dell'installazione, per le caselle della pagina. */
export interface TipoDiExportDisponibile {
  id: string;
  nome: string;
  codice: string;
}

/** Cio' che serve alla pagina del kit per mostrare e cambiare i tipi di export. */
export interface VistaTipiDiExport {
  disponibili: TipoDiExportDisponibile[];
  /** I tipi del kit. */
  scelti: string[];
  /** I tipi per cui il kit ha gia' ricevuto materiale: non si tolgono. */
  conMateriale: string[];
  /** Perche' i tipi non si possono cambiare; null se si possono. */
  blocco: string | null;
}

/** Il codice del tipo di export WebPliant: il suo materiale sono le referenze del kit, non un file. */
export const CODICE_EXPORT_WEB = 'WEB';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** I tipi richiesti sono almeno uno, tutti con un identificativo valido? */
export const tipiRichiestiValidi = (tipi: readonly TipoDiExportSalvato[]): boolean =>
  tipi.length > 0 && tipi.every(t => GUID.test(t.tipo_di_export_guid_id));

/** I tipi letti dal database: nei kit piu' vecchi l'identificativo puo' stare in tipoDiExportGuidID. */
export const tipiSalvati = (grezzi: ReadonlyArray<Partial<TipoDiExportSalvato> & { tipoDiExportGuidID?: string }> | null | undefined): TipoDiExportSalvato[] =>
  (grezzi ?? []).map(t => ({ ...t, tipo_di_export_guid_id: t.tipo_di_export_guid_id ?? t.tipoDiExportGuidID ?? '' }));

export const guidDeiTipi = (tipi: readonly TipoDiExportSalvato[] | null | undefined): string[] =>
  (tipi ?? []).map(t => t.tipo_di_export_guid_id).filter(Boolean);

/**
 * I tipi del kit dopo la modifica: quelli che restano come sono salvati, con il loro filtro e il loro
 * webhook, poi i nuovi nell'ordine della richiesta. Un tipo chiesto due volte conta una volta sola.
 */
export function unisciTipiDiExport<T extends TipoDiExportSalvato>(salvati: readonly T[] | null | undefined, richiesti: readonly T[]): T[] {
  const chiesti = new Set(guidDeiTipi(richiesti));
  const restano = (salvati ?? []).filter(t => chiesti.has(t.tipo_di_export_guid_id));
  const presenti = new Set(guidDeiTipi(restano));
  const nuovi = richiesti.filter(t => {
    if (presenti.has(t.tipo_di_export_guid_id)) return false;
    presenti.add(t.tipo_di_export_guid_id);
    return true;
  });
  return [...restano, ...nuovi];
}

/** I tipi salvati che la richiesta toglie. */
export function tipiTolti(salvati: readonly TipoDiExportSalvato[] | null | undefined, richiesti: readonly TipoDiExportSalvato[]): string[] {
  const chiesti = new Set(guidDeiTipi(richiesti));
  return guidDeiTipi(salvati).filter(id => !chiesti.has(id));
}

/** Promo in uno stato finale: i suoi kit li cambia solo il Superadmin (spec ruoli-permessi). */
const STATI_PROMO_CHIUSA: ReadonlySet<string> = new Set([STATO_PROMO.VALIDA, STATO_PROMO.VALIDA_CON_ERRORI, STATO_PROMO.ARCHIVIATA]);

export const promoChiusa = (stato: string | null | undefined): boolean => STATI_PROMO_CHIUSA.has(stato ?? '');

/**
 * Perche' i tipi di export non si possono cambiare, o null. `stati` sono quelli del kit, o dei figli vivi
 * di un kit maschera: ne basta uno pubblicato, perche' il materiale di un tipo nuovo andrebbe anche a lui.
 */
export function bloccoTipiDiExport({ stati, maschera, statoPromo, superadmin }: {
  stati: ReadonlyArray<string | null | undefined>;
  maschera: boolean;
  statoPromo: string | null | undefined;
  superadmin: boolean;
}): string | null {
  if (stati.includes(STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO)) {
    return maschera
      ? 'Uno dei kit del kit maschera è pubblicato: i tipi di export non si possono più cambiare.'
      : 'Il kit è pubblicato: i tipi di export non si possono più cambiare.';
  }
  if (!superadmin && promoChiusa(statoPromo)) {
    return 'La promo è chiusa: solo un Superadmin può cambiare i tipi di export dei suoi kit.';
  }
  return null;
}

/** Il rifiuto quando la richiesta toglie tipi con del materiale: li nomina. */
export function messaggioTipiConMateriale(nomi: readonly string[]): string {
  return nomi.length === 1
    ? `Il tipo di export ${nomi[0]} ha già del materiale in questo kit: non si può togliere.`
    : `I tipi di export ${nomi.join(', ')} hanno già del materiale in questo kit: non si possono togliere.`;
}

export const MESSAGGIO_TIPI_NON_VALIDI = 'Serve almeno un tipo di export valido.';
export const MESSAGGIO_TIPI_SCONOSCIUTI = 'La scelta contiene tipi di export che non esistono più: ricarica la pagina.';
export const MESSAGGIO_TIPI_DEL_KIT_MASCHERA = 'Questo kit fa parte di un kit maschera: i tipi di export si cambiano dal kit maschera.';
export const MESSAGGIO_ISTANTA_NON_CONFERMA_TIPI = 'Istanta non ha confermato i tipi di export: restano quelli di prima.';
