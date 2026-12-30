import { QueryTypes, type Transaction } from 'sequelize';
import { validate as isUuid } from 'uuid';
import { STATO_LAVORAZIONE_KIT_RUNTIME } from '../../../lib/enums';
import { CODICE_EXPORT_WEB, tipiSalvati, type TipoDiExportDisponibile, type TipoDiExportSalvato } from '../../../lib/tipiDiExportKit';
import { sequelize } from '../db';
import { RuntimeKit } from '../models/runtime_kit';

/**
 * Dati dei tipi di export di un kit avviato (TASK-4a7463f3). Solo accesso al database: le regole stanno in
 * lib/tipiDiExportKit.ts, le risposte HTTP nel controller. I kit maschera sono in kitMaschera.ts.
 */

export interface RuntimeConTipi {
  id: string;
  idPromo: string | null;
  stato: string;
  tipi: TipoDiExportSalvato[];
}

/** Il runtime con i suoi tipi di export come sono salvati; null se non c'e' o e' eliminato. */
export async function runtimeConTipi(id: string): Promise<RuntimeConTipi | null> {
  if (!isUuid(id)) return null;
  const riga = await sequelize.query<RuntimeConTipi>(
    `SELECT id, id_promo AS "idPromo", stato_lavorazione::text AS stato, tipi_di_export_in_kit AS tipi
       FROM runtime_kit
      WHERE id = :id AND stato_lavorazione <> :eliminato`,
    { replacements: { id, eliminato: STATO_LAVORAZIONE_KIT_RUNTIME.ELIMINATO }, type: QueryTypes.SELECT, plain: true }
  );
  return riga ? { ...riga, tipi: tipiSalvati(riga.tipi) } : null;
}

/** I tipi di export dell'installazione, in ordine di nome. */
export async function tipiDiExportDisponibili(): Promise<TipoDiExportDisponibile[]> {
  return sequelize.query<TipoDiExportDisponibile>(
    `SELECT id_tipiexport AS id, nome_tipiexport AS nome, codice_tipiexport AS codice
       FROM tipi_export
      ORDER BY lower(nome_tipiexport), id_tipiexport`,
    { type: QueryTypes.SELECT }
  );
}

/**
 * I tipi di export per cui almeno uno dei runtime ha gia' ricevuto materiale. Il file dice il suo tipo con
 * l'identificativo; quelli piu' vecchi solo con il codice. L'export WebPliant non lascia un file: sostituisce
 * le referenze del kit, che pero' arrivano anche con il volantino. Nel dubbio il tipo WebPliant non si toglie.
 */
export async function tipiConMateriale(idRuntime: readonly string[]): Promise<string[]> {
  if (idRuntime.length === 0) return [];
  const righe = await sequelize.query<{ id: string }>(
    `SELECT te.id_tipiexport AS id
       FROM tipi_export te
      WHERE EXISTS (
              SELECT 1 FROM files_runtime f
               WHERE f.id_runtime IN (:idRuntime)
                 AND (f.tipo_export = te.id_tipiexport::text
                      OR (COALESCE(f.tipo_export, '') = '' AND f.tipo_export_codice = te.codice_tipiexport)))
         OR (te.codice_tipiexport = :web AND EXISTS (SELECT 1 FROM referenze r WHERE r.id_runtime_kit IN (:idRuntime)))`,
    { replacements: { idRuntime: [...idRuntime], web: CODICE_EXPORT_WEB }, type: QueryTypes.SELECT }
  );
  return righe.map(r => r.id);
}

/** Senza la validazione del modello: i tipi gia' salvati si riscrivono come sono, anche nelle forme piu' vecchie. */
export async function salvaTipiDiExportRuntime(id: string, tipi: readonly TipoDiExportSalvato[], transaction?: Transaction): Promise<void> {
  await RuntimeKit.update(
    { tipi_di_export_in_kit: [...tipi] } as unknown as Partial<InstanceType<typeof RuntimeKit>['_attributes']>,
    { where: { id }, validate: false, transaction }
  );
}
