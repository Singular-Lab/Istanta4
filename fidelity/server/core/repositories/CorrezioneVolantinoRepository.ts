import { QueryTypes, type Transaction } from 'sequelize';
import { sequelize } from '../db/SequelizeConnector';
import type { RigaReferenza } from '../utils/referenzaStampata';
import { PDF_VOLANTINO, SOSTITUZIONI_FISSE } from './PuntiVenditaVolantinoRepository';

/**
 * Le letture della correzione del volantino (spec correzione-volantino): le righe del kit come sono
 * nelle tabelle, con la versione (ultima modifica, al microsecondo) che protegge le correzioni da dati
 * cambiati nel frattempo, e il PDF del volantino. Le scritture le fa il servizio con i modelli,
 * direttamente sulle tabelle del dato, in transazione.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const istante = (colonna: string) => `to_char(${colonna} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** Una riga di referenze intera, con la versione come testo (ISO al microsecondo). */
export interface RigaReferenzaDb extends RigaReferenza {
  id_runtime_kit: string;
  id_promo: string;
  deleted_fields?: unknown;
  aspect_ratio?: number | string | null;
  createdAt?: Date | string;
  updatedAt?: Date | string;
  versione: string;
}

export interface RigaPuntoVenditaDb {
  id: string;
  id_gdo: string;
  id_kit_runtime: string;
  id_promo: string;
  id_canale: string | null;
  id_area: string | null;
  nome_file: string | null;
  posizione: number;
  riga: string;
  regione: string | null;
  provincia: string | null;
  gruppo: string | null;
  localita: string | null;
  indirizzo: string | null;
  telefono: string | null;
  chiave_indirizzo: string | null;
  chiave_telefono: string | null;
  id_punto_vendita: string | null;
  abbinamento: string | null;
  createdat?: Date | string;
  nome_punto_vendita: string | null;
}

export interface PdfDelKitDb {
  id: string;
  nome: string | null;
  id_olimpo_cloud: string;
  pages: number | string | null;
  meta_olimpo_cloud: unknown;
}

async function seleziona<T extends object>(sql: string, sostituzioni: Record<string, unknown>, transaction?: Transaction): Promise<T[]> {
  return sequelize.query<T>(sql, {
    replacements: { ...SOSTITUZIONI_FISSE, ...sostituzioni },
    type: QueryTypes.SELECT,
    ...(transaction ? { transaction } : {}),
  });
}

const COLONNE_REFERENZA = `r.*, ${istante('r."updatedAt"')} AS versione`;

/** Le referenze del kit nell'ordine della lettura (la prima riga di un box è la pilota). */
export async function referenzeDelKit(idKit: string, transaction?: Transaction): Promise<RigaReferenzaDb[]> {
  if (!UUID.test(idKit)) return [];
  return seleziona<RigaReferenzaDb>(
    `SELECT ${COLONNE_REFERENZA}
       FROM referenze r
      WHERE r.id_runtime_kit = :idKit
      ORDER BY r.pag NULLS LAST, r.y NULLS LAST, r.x NULLS LAST, r."createdAt", r.id`,
    { idKit },
    transaction,
  );
}

/** Una referenza del kit, bloccata per la transazione (FOR UPDATE). */
export async function referenzaDaModificare(idKit: string, idRiga: string, transaction: Transaction): Promise<RigaReferenzaDb | null> {
  if (!UUID.test(idKit) || !UUID.test(idRiga)) return null;
  const [riga] = await seleziona<RigaReferenzaDb>(
    `SELECT ${COLONNE_REFERENZA} FROM referenze r WHERE r.id = :idRiga AND r.id_runtime_kit = :idKit FOR UPDATE`,
    { idKit, idRiga },
    transaction,
  );
  return riga ?? null;
}

/** Le righe dello stesso box (stessa pagina e stesso codice box non vuoto), bloccate; senza codice la riga sola. */
export async function righeDelBox(idKit: string, riga: RigaReferenzaDb, transaction: Transaction): Promise<RigaReferenzaDb[]> {
  const codice = String(riga.codice_box ?? '').trim();
  if (codice === '') return [riga];
  return seleziona<RigaReferenzaDb>(
    `SELECT ${COLONNE_REFERENZA}
       FROM referenze r
      WHERE r.id_runtime_kit = :idKit AND r.pag IS NOT DISTINCT FROM :pag AND TRIM(COALESCE(r.codice_box, '')) = :codice
      ORDER BY r."createdAt", r.id
      FOR UPDATE`,
    { idKit, pag: riga.pag ?? null, codice },
    transaction,
  );
}

/** Le righe della lista dei punti vendita del kit, con il nome del PV collegato. */
export async function righePuntiVenditaDelKit(idKit: string, transaction?: Transaction): Promise<RigaPuntoVenditaDb[]> {
  if (!UUID.test(idKit)) return [];
  return seleziona<RigaPuntoVenditaDb>(
    `SELECT r.*, pv.nome_puntivendita AS nome_punto_vendita
       FROM punti_vendita_volantino r
       LEFT JOIN punti_vendita pv ON pv.id_puntivendita = r.id_punto_vendita
      WHERE r.id_kit_runtime = :idKit
      ORDER BY r.posizione, r.id`,
    { idKit },
    transaction,
  );
}

export async function rigaPuntoVenditaDaModificare(idKit: string, idRiga: string, transaction: Transaction): Promise<RigaPuntoVenditaDb | null> {
  if (!UUID.test(idKit) || !UUID.test(idRiga)) return null;
  const [riga] = await seleziona<RigaPuntoVenditaDb>(
    `SELECT r.*, NULL::text AS nome_punto_vendita
       FROM punti_vendita_volantino r
      WHERE r.id = :idRiga AND r.id_kit_runtime = :idKit
      FOR UPDATE`,
    { idKit, idRiga },
    transaction,
  );
  return riga ?? null;
}

/** Il file del PDF del volantino, scelto come negli insight (PDF_VOLANTINO). */
export async function pdfDelVolantino(idKit: string, transaction?: Transaction): Promise<PdfDelKitDb | null> {
  if (!UUID.test(idKit)) return null;
  const [riga] = await seleziona<PdfDelKitDb>(
    `SELECT vol.id, vol.nome, vol.id_olimpo_cloud, vol.pages, f.meta_olimpo_cloud
       FROM runtime_kit k
       ${PDF_VOLANTINO}
       LEFT JOIN files_runtime f ON f.id::text = vol.id
      WHERE k.id = :idKit AND vol.id IS NOT NULL`,
    { idKit },
    transaction,
  );
  return riga?.id_olimpo_cloud ? riga : null;
}

/** La GDO del kit, come la registra la storia dei PV: dalla combinazione canale/area, o dal canale. */
export async function gdoDelKit(idKit: string, transaction?: Transaction): Promise<string | null> {
  if (!UUID.test(idKit)) return null;
  const [riga] = await seleziona<{ id_gdo: string | null }>(
    `SELECT COALESCE(
              (SELECT cca.id_gdo_combinazione_canale_area::text
                 FROM combinazione_canale_area cca
                WHERE cca.id_canale_combinazione_canale_area = k.id_canale
                  AND cca.id_area_combinazione_canale_area = k.id_area
                LIMIT 1),
              c.id_gdo_canali::text
            ) AS id_gdo
       FROM runtime_kit k
       LEFT JOIN canali c ON c.id_canali = k.id_canale
      WHERE k.id = :idKit`,
    { idKit },
    transaction,
  );
  return riga?.id_gdo ?? null;
}

/** Solo le colonne della geometria delle referenze del kit: per scegliere come scrivere un riquadro. */
export async function geometrieDelKit(idKit: string, transaction?: Transaction): Promise<Array<Pick<RigaReferenza, 'pag' | 'x' | 'w_page' | 'h_page' | 'perc_ingombro'>>> {
  if (!UUID.test(idKit)) return [];
  return seleziona(
    `SELECT r.pag, r.x, r.w_page, r.h_page, r.perc_ingombro FROM referenze r WHERE r.id_runtime_kit = :idKit`,
    { idKit },
    transaction,
  );
}

/** Alcune referenze del kit per id, con la versione aggiornata (dopo una correzione). */
export async function referenzePerId(idKit: string, ids: readonly string[], transaction?: Transaction): Promise<RigaReferenzaDb[]> {
  const validi = ids.filter(id => UUID.test(id));
  if (!UUID.test(idKit) || validi.length === 0) return [];
  return seleziona<RigaReferenzaDb>(
    `SELECT ${COLONNE_REFERENZA}
       FROM referenze r
      WHERE r.id_runtime_kit = :idKit AND r.id IN (:ids)
      ORDER BY r."createdAt", r.id`,
    { idKit, ids: validi },
    transaction,
  );
}

/** Una riga della lista dei PV del kit, con il nome del PV collegato. */
export async function rigaPuntoVendita(idKit: string, idRiga: string, transaction?: Transaction): Promise<RigaPuntoVenditaDb | null> {
  if (!UUID.test(idKit) || !UUID.test(idRiga)) return null;
  const [riga] = await seleziona<RigaPuntoVenditaDb>(
    `SELECT r.*, pv.nome_puntivendita AS nome_punto_vendita
       FROM punti_vendita_volantino r
       LEFT JOIN punti_vendita pv ON pv.id_puntivendita = r.id_punto_vendita
      WHERE r.id = :idRiga AND r.id_kit_runtime = :idKit`,
    { idKit, idRiga },
    transaction,
  );
  return riga ?? null;
}

/** Lo stato di lavorazione del kit (runtime_kit.stato_lavorazione): si correggono solo i pubblicati. */
export async function statoDelKit(idKit: string, transaction?: Transaction): Promise<string | null> {
  if (!UUID.test(idKit)) return null;
  const [riga] = await seleziona<{ stato: string | null }>(
    'SELECT k.stato_lavorazione::text AS stato FROM runtime_kit k WHERE k.id = :idKit',
    { idKit },
    transaction,
  );
  return riga?.stato ?? null;
}
