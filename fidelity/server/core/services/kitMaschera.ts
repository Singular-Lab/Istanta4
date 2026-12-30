import { Op, QueryTypes } from 'sequelize';
import { v4 as uuidv4 } from 'uuid';
import { STATO_LAVORAZIONE_KIT_RUNTIME } from '../../../lib/enums';
import { tipiSalvati, unisciTipiDiExport } from '../../../lib/tipiDiExportKit';
import { chiaveCoppia } from '../../../lib/areeCanali/proxy';
import type { CoppiaMaschera, FiglioRiservato, KitMascheraDati, SceltaMaschera } from '../../../lib/areeCanali/maschera';
import type { RUNTIME_KIT } from '../../../lib/types';
import { sequelize } from '../db';
import { KitMaschera, KitMascheraFigli, type TipoDiExportKitMaschera } from '../models/kit_maschera';
import { RuntimeKit } from '../models/runtime_kit';
import { normalizeRuntimeKitFromPg } from './runtimeKitNormalizzato';
import { salvaTipiDiExportRuntime } from './tipiDiExportRuntime';

/**
 * Dati dei kit maschera (TASK-2a519749, migrazione 0032, regole in lib/areeCanali/maschera.ts).
 * Solo accesso al database: le regole stanno nel modulo puro, le risposte HTTP nei controller.
 * Le tabelle si leggono solo quando c'e' una maschera: per i kit normali nessuna di queste funzioni
 * viene chiamata, salvo promoHaKitMaschera (una lettura sull'indice unico che esce subito).
 */

/** Il kit maschera con i suoi figli (anche eliminati, con lo stato) e i dati del design. */
export interface KitMascheraConFigli extends KitMascheraDati {
  idPromo: string;
  idDesign: string;
  idCanale: string;
  idArea: string;
  idRaccoglitore: string;
  idFormato: string;
  titolo: string | null;
  tipiDiExportInKit: TipoDiExportKitMaschera[] | null;
}

type RigaKitMaschera = {
  id: string; id_promo: string; id_design: string; id_canale: string; id_area: string;
  id_raccoglitore: string; id_formato: string; canali_scelti: string[]; aree_scelte: string[];
  id_pilota: string; titolo: string | null; tipi_di_export_in_kit: TipoDiExportKitMaschera[] | null;
};

async function conFigli(riga: RigaKitMaschera | null): Promise<KitMascheraConFigli | null> {
  if (!riga) return null;
  const figli = await sequelize.query<{ guidIdRuntime: string; guidCanale: string; guidArea: string; stato: string }>(
    `SELECT r.id AS "guidIdRuntime", r.id_canale AS "guidCanale", r.id_area AS "guidArea", r.stato_lavorazione::text AS stato
       FROM kit_maschera_figli f
       JOIN runtime_kit r ON r.id = f.id_runtime
      WHERE f.id_kit_maschera = :id`,
    { replacements: { id: riga.id }, type: QueryTypes.SELECT }
  );
  // Nell'ordine della scelta (canali, poi aree), che e' l'ordine dei membri in FP
  const posizione = (elenco: readonly string[] | null, id: string) => {
    const i = (elenco ?? []).indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  figli.sort((a, b) => posizione(riga.canali_scelti, a.guidCanale) - posizione(riga.canali_scelti, b.guidCanale)
    || posizione(riga.aree_scelte, a.guidArea) - posizione(riga.aree_scelte, b.guidArea)
    || a.guidIdRuntime.localeCompare(b.guidIdRuntime));
  return {
    id: riga.id,
    idPromo: riga.id_promo,
    idDesign: riga.id_design,
    idCanale: riga.id_canale,
    idArea: riga.id_area,
    idRaccoglitore: riga.id_raccoglitore,
    idFormato: riga.id_formato,
    // UUID[] dal driver arriva come elenco di stringhe
    canaliScelti: [...(riga.canali_scelti ?? [])],
    areeScelte: [...(riga.aree_scelte ?? [])],
    idPilota: riga.id_pilota,
    titolo: riga.titolo,
    tipiDiExportInKit: riga.tipi_di_export_in_kit,
    figli,
  };
}

/** La promo ha almeno un kit maschera? Senza, la riserva delle combinazioni dei figli non gira. */
export async function promoHaKitMaschera(idPromo: string | null | undefined): Promise<boolean> {
  if (!idPromo) return false;
  const righe = await sequelize.query('SELECT 1 FROM kit_maschera WHERE id_promo = :idPromo LIMIT 1', {
    replacements: { idPromo }, type: QueryTypes.SELECT,
  });
  return righe.length > 0;
}

export async function kitMascheraDi(idPromo: string, idDesign: string): Promise<KitMascheraConFigli | null> {
  const riga = await KitMaschera.findOne({ where: { id_promo: idPromo, id_design: idDesign }, raw: true });
  return conFigli(riga as unknown as RigaKitMaschera | null);
}

export async function kitMascheraPerId(id: string | null | undefined): Promise<KitMascheraConFigli | null> {
  if (!id) return null;
  const riga = await KitMaschera.findOne({ where: { id }, raw: true });
  return conFigli(riga as unknown as RigaKitMaschera | null);
}

/** Il kit maschera di cui il runtime e' figlio, o null per un runtime normale. */
export async function kitMascheraDelFiglio(idRuntime: string | null | undefined): Promise<KitMascheraConFigli | null> {
  if (!idRuntime) return null;
  const legame = await KitMascheraFigli.findOne({ where: { id_runtime: idRuntime }, raw: true });
  return legame ? kitMascheraPerId(legame.id_kit_maschera) : null;
}

/** Per ogni runtime figlio di un kit maschera: il kit e se e' il pilota. I runtime normali non ci sono. */
export async function ruoliNeiKitMaschera(idRuntime: readonly string[]): Promise<Map<string, { idKitMaschera: string; pilota: boolean }>> {
  if (idRuntime.length === 0) return new Map();
  const righe = await sequelize.query<{ id_runtime: string; id_kit_maschera: string; pilota: boolean }>(
    `SELECT f.id_runtime, f.id_kit_maschera, (k.id_pilota = f.id_runtime) AS pilota
       FROM kit_maschera_figli f
       JOIN kit_maschera k ON k.id = f.id_kit_maschera
      WHERE f.id_runtime IN (:idRuntime)`,
    { replacements: { idRuntime: [...idRuntime] }, type: QueryTypes.SELECT }
  );
  return new Map(righe.map(r => [r.id_runtime, { idKitMaschera: r.id_kit_maschera, pilota: Boolean(r.pilota) }]));
}

/** Combinazioni ATTIVE fra i canali e le aree dati (chiavi di chiaveCoppia). */
export async function combinazioniAttive(canali: readonly string[], aree: readonly string[]): Promise<Set<string>> {
  if (canali.length === 0 || aree.length === 0) return new Set();
  const righe = await sequelize.query<{ id_canale: string; id_area: string }>(
    `SELECT id_canale_combinazione_canale_area AS id_canale, id_area_combinazione_canale_area AS id_area
       FROM combinazione_canale_area
      WHERE stato_combinazione_canale_area = 'ATTIVO'
        AND id_canale_combinazione_canale_area IN (:canali)
        AND id_area_combinazione_canale_area IN (:aree)`,
    { replacements: { canali: [...canali], aree: [...aree] }, type: QueryTypes.SELECT }
  );
  return new Set(righe.map(r => chiaveCoppia(r.id_canale, r.id_area)));
}

/** I figli vivi dei kit maschera della promo: le loro combinazioni sono riservate (contratto §5). */
export async function figliRiservati(idPromo: string): Promise<FiglioRiservato[]> {
  return sequelize.query<FiglioRiservato>(
    `SELECT r.id AS "guidIdRuntime", r.titolo, r.id_raccoglitore AS "guidIdRaccoglitore", r.id_formato AS "guidFormato",
            r.id_canale AS "guidCanale", r.id_area AS "guidArea"
       FROM kit_maschera k
       JOIN kit_maschera_figli f ON f.id_kit_maschera = k.id
       JOIN runtime_kit r ON r.id = f.id_runtime
      WHERE k.id_promo = :idPromo AND r.stato_lavorazione <> :eliminato`,
    { replacements: { idPromo, eliminato: STATO_LAVORAZIONE_KIT_RUNTIME.ELIMINATO }, type: QueryTypes.SELECT }
  );
}

/**
 * I runtime vivi della promo, con lo stesso raccoglitore e formato, su una delle combinazioni date:
 * avviare il kit maschera li confonderebbe con i figli (contratto §4, conflitti).
 */
export async function runtimeViviSulleCombinazioni(
  idPromo: string, idRaccoglitore: string, idFormato: string, coppie: readonly CoppiaMaschera[]
): Promise<Array<{ guidIdRuntime: string; guidCanale: string; guidArea: string; titolo: string }>> {
  if (coppie.length === 0) return [];
  const righe = await RuntimeKit.findAll({
    where: {
      id_promo: idPromo,
      id_raccoglitore: idRaccoglitore,
      id_formato: idFormato,
      id_canale: { [Op.in]: [...new Set(coppie.map(c => c.guidCanale))] },
      id_area: { [Op.in]: [...new Set(coppie.map(c => c.guidArea))] },
      stato_lavorazione: { [Op.ne]: STATO_LAVORAZIONE_KIT_RUNTIME.ELIMINATO },
    },
    attributes: ['id', 'id_canale', 'id_area', 'titolo'],
    raw: true,
  }) as unknown as Array<{ id: string; id_canale: string; id_area: string; titolo: string }>;
  const richieste = new Set(coppie.map(c => chiaveCoppia(c.guidCanale, c.guidArea)));
  return righe
    .filter(r => richieste.has(chiaveCoppia(r.id_canale, r.id_area)))
    .map(r => ({ guidIdRuntime: r.id, guidCanale: r.id_canale, guidArea: r.id_area, titolo: r.titolo }));
}

export interface VoceBreve { codice: string; nome: string }

/** Codici e nomi di canali e aree, per i runtime dei figli e per le sigle del meta Correggo. */
export async function vociAnagrafica(canali: readonly string[], aree: readonly string[]): Promise<{ canali: Map<string, VoceBreve>; aree: Map<string, VoceBreve> }> {
  const [righeCanali, righeAree] = await Promise.all([
    canali.length > 0
      ? sequelize.query<{ id: string; codice: string; nome: string }>(
        'SELECT id_canali AS id, codice_canali AS codice, nome_canali AS nome FROM canali WHERE id_canali IN (:ids)',
        { replacements: { ids: [...canali] }, type: QueryTypes.SELECT })
      : Promise.resolve([]),
    aree.length > 0
      ? sequelize.query<{ id: string; codice: string; nome: string }>(
        'SELECT id_aree AS id, codice_aree AS codice, nome_aree AS nome FROM aree WHERE id_aree IN (:ids)',
        { replacements: { ids: [...aree] }, type: QueryTypes.SELECT })
      : Promise.resolve([]),
  ]);
  return {
    canali: new Map(righeCanali.map(v => [v.id, { codice: v.codice, nome: v.nome }])),
    aree: new Map(righeAree.map(v => [v.id, { codice: v.codice, nome: v.nome }])),
  };
}

/** Il runtime come lo restituisce oggi getKitByPromo (createKitRunTime), o null. */
export async function runtimeNormalizzato(idRuntime: string): Promise<RUNTIME_KIT | null> {
  const riga = await RuntimeKit.findOne({ where: { id: idRuntime }, raw: true });
  return riga ? normalizeRuntimeKitFromPg(riga) : null;
}

/** Il design da avviare, come lo restituisce DesignKitService.getCombinazioneDesignById. */
export interface DesignDaAvviare {
  guidId: string;
  guidCanale: string;
  guidArea: string;
  guidFormato: string;
  guidIdRaccoglitore: string;
  titolo: string;
  tipo: string;
  stato?: string;
  quantitaCopie?: number;
  tipiDiExportInKit?: Array<Record<string, unknown>>;
  filtroContesto?: unknown[];
  filtro?: unknown[];
  declinazioni?: unknown[];
  files?: unknown[];
}

/** I tipi di export del design nella forma delle colonne (snake_case), come in createKitRunTime. */
export const tipiDiExportPerColonna = (tipi: ReadonlyArray<Record<string, unknown>> | undefined): TipoDiExportKitMaschera[] =>
  (tipi ?? []).map(t => ({
    tipo_di_export_guid_id: String(t.tipo_di_export_guid_id ?? t.tipoDiExportGuidID ?? ''),
    filtro: (t.filtro as unknown[] | undefined) || [],
    use_webhook: (t.use_webhook ?? t.useWebhook) as boolean | undefined,
    webhook_events: (t.webhook_events ?? t.webhookEvents) as string | undefined,
  }));

/**
 * Crea in UNA transazione il kit maschera, un runtime IN_LAVORAZIONE per ogni combinazione (design
 * maschera, canale e area reali) e i legami con i figli. Se qualcosa fallisce non resta nulla.
 */
export async function creaKitMascheraConFigli(params: {
  design: DesignDaAvviare;
  idPromo: string;
  scelta: SceltaMaschera;
  pilota: CoppiaMaschera;
  combinazioni: readonly CoppiaMaschera[];
  voci: { canali: ReadonlyMap<string, VoceBreve>; aree: ReadonlyMap<string, VoceBreve> };
}): Promise<KitMascheraConFigli> {
  const { design, idPromo, scelta, pilota, combinazioni, voci } = params;
  const idKit = uuidv4();
  const adesso = new Date();
  const tipi = tipiDiExportPerColonna(design.tipiDiExportInKit);
  const figli = combinazioni.map(c => ({ ...c, id: uuidv4() }));
  const idPilota = figli.find(f => f.guidCanale === pilota.guidCanale && f.guidArea === pilota.guidArea)?.id;
  if (!idPilota) throw new Error('Il pilota non e\' fra le combinazioni da creare');

  await sequelize.transaction(async (transaction) => {
    for (const figlio of figli) {
      const canale = voci.canali.get(figlio.guidCanale);
      const area = voci.aree.get(figlio.guidArea);
      // Stessi campi di createKitRunTime (avvio per id), sul canale e l'area del figlio
      await RuntimeKit.create({
        id: figlio.id,
        id_area: figlio.guidArea,
        id_canale: figlio.guidCanale,
        id_formato: design.guidFormato,
        id_design: design.guidId,
        id_raccoglitore: design.guidIdRaccoglitore,
        id_promo: idPromo,
        tipi_di_export_in_kit: tipi,
        filtro_contesto: design.filtroContesto || [],
        quantita_copie: design.quantitaCopie || 1,
        nome_area: area?.nome,
        nome_canale: canale?.nome,
        codice_area: area?.codice,
        codice_canale: canale?.codice,
        inizio_lavorazione: adesso,
        files_data: design.files || [],
        stato_lavorazione: STATO_LAVORAZIONE_KIT_RUNTIME.IN_LAVORAZIONE,
        stato: design.stato,
        titolo: design.titolo,
        tipo: design.tipo,
        filtro: design.filtro || [],
        declinazioni: design.declinazioni || [],
      } as unknown as InstanceType<typeof RuntimeKit>['_creationAttributes'], { validate: false, transaction });
    }
    await KitMaschera.create({
      id: idKit,
      id_promo: idPromo,
      id_design: design.guidId,
      id_canale: design.guidCanale,
      id_area: design.guidArea,
      id_raccoglitore: design.guidIdRaccoglitore,
      id_formato: design.guidFormato,
      canali_scelti: scelta.canali,
      aree_scelte: scelta.aree,
      id_pilota: idPilota,
      titolo: design.titolo ?? null,
      tipi_di_export_in_kit: tipi,
      createdat: adesso,
      updatedat: adesso,
    }, { transaction });
    await KitMascheraFigli.bulkCreate(figli.map(f => ({ id_kit_maschera: idKit, id_runtime: f.id })), { transaction });
  });

  const creato = await kitMascheraPerId(idKit);
  if (!creato) throw new Error('Kit maschera non trovato dopo la creazione');
  return creato;
}

/** Il nuovo pilota (gia' controllato fra i figli vivi). */
export async function salvaPilota(idKitMaschera: string, idRuntime: string): Promise<void> {
  await KitMaschera.update({ id_pilota: idRuntime, updatedat: new Date() }, { where: { id: idKitMaschera } });
}

/**
 * I tipi di export del kit maschera e, nella stessa transazione, dei suoi figli vivi (TASK-4a7463f3): la pagina
 * e i webhook di un figlio guardano i tipi del figlio. Ogni figlio tiene filtro e webhook dei tipi che ha gia'.
 */
export async function salvaTipiDiExport(idKitMaschera: string, tipi: TipoDiExportKitMaschera[]): Promise<void> {
  await sequelize.transaction(async (transaction) => {
    await KitMaschera.update({ tipi_di_export_in_kit: tipi, updatedat: new Date() }, { where: { id: idKitMaschera }, transaction });
    const figli = await sequelize.query<{ id: string; tipi: TipoDiExportKitMaschera[] | null }>(
      `SELECT r.id, r.tipi_di_export_in_kit AS tipi
         FROM kit_maschera_figli f
         JOIN runtime_kit r ON r.id = f.id_runtime
        WHERE f.id_kit_maschera = :id AND r.stato_lavorazione <> :eliminato
        ORDER BY r.id
          FOR UPDATE OF r`,
      { replacements: { id: idKitMaschera, eliminato: STATO_LAVORAZIONE_KIT_RUNTIME.ELIMINATO }, type: QueryTypes.SELECT, transaction }
    );
    for (const figlio of figli) {
      await salvaTipiDiExportRuntime(figlio.id, unisciTipiDiExport(tipiSalvati(figlio.tipi), tipi), transaction);
    }
  });
}
