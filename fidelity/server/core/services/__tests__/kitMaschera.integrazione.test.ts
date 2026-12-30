import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaKitRuntime, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import {
  combinazioniAttive, creaKitMascheraConFigli, figliRiservati, kitMascheraDelFiglio, kitMascheraDi, kitMascheraPerId,
  promoHaKitMaschera, ruoliNeiKitMaschera, runtimeViviSulleCombinazioni, salvaPilota, salvaTipiDiExport, vociAnagrafica,
} from '../kitMaschera';

/**
 * TASK-2a519749: kit maschera su PostgreSQL (migrazione 0032). Il kit e' un puntatore: un runtime per
 * combinazione scelta (i figli), il pilota fra i figli, un solo kit per promo e design. Pilota e figli
 * non si cancellano finche' il kit esiste (FK RESTRICT); cancellare il kit toglie solo i legami.
 */

async function canale(idGdo: string, codice: string, nome: string): Promise<string> {
  const id = randomUUID();
  await sequelize.query(
    `INSERT INTO canali (id_canali, codice_canali, nome_canali, id_gdo_canali, createdat, updatedat)
     VALUES (:id, :codice, :nome, :idGdo, now(), now())`,
    { replacements: { id, codice, nome, idGdo } }
  );
  return id;
}

async function combinazione(idGdo: string, idCanale: string, idArea: string, stato = 'ATTIVO'): Promise<void> {
  await sequelize.query(
    `INSERT INTO combinazione_canale_area (id_combinazione_canale_area, id_gdo_combinazione_canale_area,
       id_canale_combinazione_canale_area, id_area_combinazione_canale_area, stato_combinazione_canale_area, createdat, updatedat)
     VALUES (:id, :idGdo, :idCanale, :idArea, :stato, now(), now())`,
    { replacements: { id: randomUUID(), idGdo, idCanale, idArea, stato } }
  );
}

const conta = async (sql: string, replacements: Record<string, unknown>) =>
  Number(((await sequelize.query(sql, { replacements, plain: true })) as { n: string | number }).n);

const tipiDelRuntime = async (id: string) =>
  ((await sequelize.query('SELECT tipi_di_export_in_kit AS tipi FROM runtime_kit WHERE id = :id', { replacements: { id }, plain: true })) as { tipi: unknown }).tipi;

describeConDatabase('kitMaschera: kit maschera e figli su PostgreSQL', () => {
  usaDatabase();

  // Il kit di partenza: promo, design (qui fa da design maschera), raccoglitore, formato, canale SS e area TO
  let base: KitDiProva;
  let cn: string;
  let cy: string;

  beforeEach(async () => {
    await svuotaTabelle('kit_maschera_figli', 'kit_maschera', 'gdo', 'canali', 'aree', 'combinazione_canale_area', 'promo', 'formati', 'design_kit', 'runtime_kit');
    base = await creaKitRuntime({ titolo: 'RIL SSCNCY TO', statoLavorazione: 'IN_LAVORAZIONE' });
    cn = await canale(base.idGdo, 'CN', 'Conad');
    cy = await canale(base.idGdo, 'CY', 'City');
  });

  const design = () => ({
    guidId: base.idDesign, guidCanale: base.idCanale, guidArea: base.idArea, guidFormato: base.idFormato,
    guidIdRaccoglitore: base.idRaccoglitore, titolo: 'RIL SSCNCY TO', tipo: 'AUTOMATICO', stato: 'ATTIVO',
    tipiDiExportInKit: [{ tipoDiExportGuidID: randomUUID(), filtro: [] }],
  });

  const avvia = async (idPromo = base.idPromo) => {
    const voci = await vociAnagrafica([cn, cy], [base.idArea]);
    return creaKitMascheraConFigli({
      design: design(),
      idPromo,
      scelta: { canali: [cn, cy], aree: [base.idArea] },
      pilota: { guidCanale: cy, guidArea: base.idArea },
      combinazioni: [{ guidCanale: cn, guidArea: base.idArea }, { guidCanale: cy, guidArea: base.idArea }],
      voci,
    });
  };

  it('crea in una transazione il kit, un runtime per combinazione con codici e nomi, e il pilota fra i figli', async () => {
    const kit = await avvia();

    expect(kit).toMatchObject({ idPromo: base.idPromo, idDesign: base.idDesign, canaliScelti: [cn, cy], areeScelte: [base.idArea] });
    expect(kit.figli.map(f => [f.guidCanale, f.guidArea, f.stato])).toEqual([[cn, base.idArea, 'IN_LAVORAZIONE'], [cy, base.idArea, 'IN_LAVORAZIONE']]);
    expect(kit.idPilota).toBe(kit.figli[1].guidIdRuntime);
    expect(kit.tipiDiExportInKit?.[0]).toMatchObject({ filtro: [] });
    const figlioCn = await sequelize.query(
      'SELECT codice_canale, nome_canale, codice_area, id_design, id_promo, stato_lavorazione FROM runtime_kit WHERE id = :id',
      { replacements: { id: kit.figli[0].guidIdRuntime }, plain: true }
    );
    expect(figlioCn).toMatchObject({ codice_canale: 'CN', nome_canale: 'Conad', codice_area: 'TO', id_design: base.idDesign, id_promo: base.idPromo });

    expect((await kitMascheraDi(base.idPromo, base.idDesign))?.id).toBe(kit.id);
    expect((await kitMascheraDelFiglio(kit.figli[0].guidIdRuntime))?.id).toBe(kit.id);
    expect(await kitMascheraDelFiglio(base.idRuntime)).toBeNull();
    expect(await promoHaKitMaschera(base.idPromo)).toBe(true);
    expect(await promoHaKitMaschera(randomUUID())).toBe(false);
  });

  it('un solo kit maschera per promo e design: il secondo fallisce e non lascia runtime', async () => {
    await avvia();
    const runtimePrima = await conta('SELECT count(*) AS n FROM runtime_kit', {});

    await expect(avvia()).rejects.toThrow();

    expect(await conta('SELECT count(*) AS n FROM runtime_kit', {})).toBe(runtimePrima);
    expect(await conta('SELECT count(*) AS n FROM kit_maschera', {})).toBe(1);
  });

  it('pilota e figli non si cancellano finche\' il kit esiste; cancellare il kit toglie solo i legami', async () => {
    const kit = await avvia();
    const [figlio, pilota] = kit.figli.map(f => f.guidIdRuntime);

    await expect(sequelize.query('DELETE FROM runtime_kit WHERE id = :id', { replacements: { id: pilota } })).rejects.toThrow();
    await expect(sequelize.query('DELETE FROM runtime_kit WHERE id = :id', { replacements: { id: figlio } })).rejects.toThrow();

    await sequelize.query('DELETE FROM kit_maschera WHERE id = :id', { replacements: { id: kit.id } });

    expect(await conta('SELECT count(*) AS n FROM kit_maschera_figli WHERE id_kit_maschera = :id', { id: kit.id })).toBe(0);
    expect(await conta('SELECT count(*) AS n FROM runtime_kit WHERE id IN (:ids)', { ids: [figlio, pilota] })).toBe(2);
  });

  it('figli riservati senza gli eliminati, ruoli nei kit, pilota e tipi di export aggiornati', async () => {
    const kit = await avvia();
    const [figlio, pilota] = kit.figli.map(f => f.guidIdRuntime);
    await sequelize.query('UPDATE runtime_kit SET stato_lavorazione = :stato WHERE id = :id', { replacements: { id: figlio, stato: 'ELIMINATO' } });

    expect((await figliRiservati(base.idPromo)).map(f => [f.guidIdRuntime, f.guidCanale, f.guidIdRaccoglitore, f.guidFormato])).toEqual([
      [pilota, cy, base.idRaccoglitore, base.idFormato],
    ]);
    const ruoli = await ruoliNeiKitMaschera([figlio, pilota, base.idRuntime]);
    expect(ruoli.get(pilota)).toEqual({ idKitMaschera: kit.id, pilota: true });
    expect(ruoli.get(figlio)).toEqual({ idKitMaschera: kit.id, pilota: false });
    expect(ruoli.has(base.idRuntime)).toBe(false);

    await salvaPilota(kit.id, figlio);
    const tipo = randomUUID();
    await salvaTipiDiExport(kit.id, [{ tipo_di_export_guid_id: tipo, filtro: [] }]);
    const aggiornato = await kitMascheraPerId(kit.id);
    expect(aggiornato?.idPilota).toBe(figlio);
    expect(aggiornato?.tipiDiExportInKit).toEqual([{ tipo_di_export_guid_id: tipo, filtro: [] }]);
  });

  // TASK-4a7463f3: la pagina e i webhook di un figlio guardano i tipi del figlio
  it('i tipi di export del kit maschera valgono anche per i figli vivi, che tengono filtro e webhook', async () => {
    const kit = await avvia();
    const [eliminato, vivo] = kit.figli.map(f => f.guidIdRuntime);
    const [resta, tolto, nuovo] = [randomUUID(), randomUUID(), randomUUID()];
    const delFiglio = { tipo_di_export_guid_id: resta, filtro: [{ titolo_filtro: 'Solo food', condizioni: [] }], use_webhook: true };
    const prima = [delFiglio, { tipo_di_export_guid_id: tolto, filtro: [] }];
    await sequelize.query('UPDATE runtime_kit SET tipi_di_export_in_kit = CAST(:tipi AS jsonb) WHERE id IN (:ids)', {
      replacements: { tipi: JSON.stringify(prima), ids: [eliminato, vivo] },
    });
    await sequelize.query('UPDATE runtime_kit SET stato_lavorazione = :stato WHERE id = :id', { replacements: { id: eliminato, stato: 'ELIMINATO' } });

    await salvaTipiDiExport(kit.id, [{ tipo_di_export_guid_id: resta, filtro: [] }, { tipo_di_export_guid_id: nuovo, filtro: [] }]);

    expect(await tipiDelRuntime(vivo)).toEqual([delFiglio, { tipo_di_export_guid_id: nuovo, filtro: [] }]);
    expect(await tipiDelRuntime(eliminato)).toEqual(prima);
    // Un runtime della stessa promo fuori dal kit maschera non cambia
    expect(await tipiDelRuntime(base.idRuntime)).toEqual([]);
  });

  it('combinazioni attive e runtime vivi sulle combinazioni scelte, stesso raccoglitore e formato', async () => {
    await combinazione(base.idGdo, cn, base.idArea);
    await combinazione(base.idGdo, cy, base.idArea, 'DISATTIVO');

    const attive = await combinazioniAttive([cn, cy], [base.idArea]);
    expect([...attive]).toEqual([`${cn}|${base.idArea}`]);

    // Il runtime di partenza sta su SS·TO, con il raccoglitore e il formato del design
    const conflitti = await runtimeViviSulleCombinazioni(base.idPromo, base.idRaccoglitore, base.idFormato, [
      { guidCanale: base.idCanale, guidArea: base.idArea }, { guidCanale: cn, guidArea: base.idArea },
    ]);
    expect(conflitti).toEqual([{ guidIdRuntime: base.idRuntime, guidCanale: base.idCanale, guidArea: base.idArea, titolo: 'RIL SSCNCY TO' }]);
    expect(await runtimeViviSulleCombinazioni(base.idPromo, base.idRaccoglitore, randomUUID(), [{ guidCanale: base.idCanale, guidArea: base.idArea }])).toEqual([]);
  });
});
