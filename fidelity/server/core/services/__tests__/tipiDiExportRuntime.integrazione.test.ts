import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaFile, creaKitRuntime, creaReferenza, creaTipoExport, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import { runtimeConTipi, salvaTipiDiExportRuntime, tipiConMateriale, tipiDiExportDisponibili } from '../tipiDiExportRuntime';

/** TASK-4a7463f3: i tipi di export di un kit avviato su PostgreSQL. */
describeConDatabase('tipiDiExportRuntime', () => {
  usaDatabase();

  let kit: KitDiProva;

  beforeEach(async () => {
    await svuotaTabelle('gdo', 'promo', 'formati', 'tipi_export', 'files_runtime', 'referenze');
    kit = await creaKitRuntime({ statoLavorazione: 'IN_LAVORAZIONE' });
  });

  const scriviGrezzi = (tipi: unknown[]) =>
    sequelize.query('UPDATE runtime_kit SET tipi_di_export_in_kit = CAST(:tipi AS jsonb) WHERE id = :id', {
      replacements: { tipi: JSON.stringify(tipi), id: kit.idRuntime },
    });

  it('i tipi salvati si rileggono con filtro e webhook, anche nella forma piu\' vecchia', async () => {
    const [vol, web] = [randomUUID(), randomUUID()];
    const tipi = [{ tipo_di_export_guid_id: vol, filtro: [{ titolo_filtro: 'Solo food', condizioni: [] }], use_webhook: true }];

    await salvaTipiDiExportRuntime(kit.idRuntime, tipi);
    expect(await runtimeConTipi(kit.idRuntime)).toEqual({ id: kit.idRuntime, idPromo: kit.idPromo, stato: 'IN_LAVORAZIONE', tipi });

    await scriviGrezzi([{ tipoDiExportGuidID: web }]);
    expect((await runtimeConTipi(kit.idRuntime))?.tipi[0].tipo_di_export_guid_id).toBe(web);
  });

  it('un kit eliminato, inesistente o con un id non valido non c\'e\'', async () => {
    const eliminato = await creaKitRuntime({ stessaCombinazioneDi: kit, promo: kit, statoLavorazione: 'ELIMINATO' });

    expect(await runtimeConTipi(eliminato.idRuntime)).toBeNull();
    expect(await runtimeConTipi(randomUUID())).toBeNull();
    expect(await runtimeConTipi('non-un-id')).toBeNull();
  });

  it('i tipi dell\'installazione sono in ordine di nome', async () => {
    await creaTipoExport('WEB', 'web');
    await creaTipoExport('POP', 'Locandine');
    await creaTipoExport('VOL', 'Volantino');

    expect((await tipiDiExportDisponibili()).map(t => [t.codice, t.nome])).toEqual([['POP', 'Locandine'], ['VOL', 'Volantino'], ['WEB', 'web']]);
  });

  it('ha materiale un tipo con un file del kit: per identificativo, o per codice nei file piu\' vecchi', async () => {
    const vol = await creaTipoExport('VOL', 'Volantino');
    const pop = await creaTipoExport('POP', 'Locandine');
    const correggo = await creaTipoExport('CORREGGO', 'Correggo');
    const altro = await creaKitRuntime({ stessaCombinazioneDi: kit, promo: kit, statoLavorazione: 'IN_LAVORAZIONE' });
    await creaFile({ nome: 'volantino.pdf', idRuntime: kit.idRuntime, tipoExport: vol });
    await creaFile({ nome: 'locandina.pdf', idRuntime: kit.idRuntime, tipoExportCodice: 'POP' });
    await creaFile({ nome: 'correggo.pdf', idRuntime: altro.idRuntime, tipoExport: correggo });

    expect((await tipiConMateriale([kit.idRuntime])).sort()).toEqual([vol, pop].sort());
    expect((await tipiConMateriale([kit.idRuntime, altro.idRuntime])).sort()).toEqual([vol, pop, correggo].sort());
    expect(await tipiConMateriale([])).toEqual([]);
  });

  it('il tipo WebPliant ha materiale se il kit ha delle referenze', async () => {
    const web = await creaTipoExport('WEB', 'Web');
    await creaTipoExport('VOL', 'Volantino');
    expect(await tipiConMateriale([kit.idRuntime])).toEqual([]);

    await creaReferenza(kit, { codice: '100' });

    expect(await tipiConMateriale([kit.idRuntime])).toEqual([web]);
  });
});
