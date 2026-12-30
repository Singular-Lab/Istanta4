import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { beforeEach, expect, it, vi } from 'vitest';
import { STILE_PREDEFINITO } from '../../../../../lib/sitoWeb/tipi';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../../__tests__/integrazione/database';
import { creaFile, creaKitRuntime, creaTipoExport, type KitDiProva } from '../../../../__tests__/integrazione/dati';
import type { IAgenziaLib } from '../../../agenzia_lib/types';
import { sequelize } from '../../../db/SequelizeConnector';
import type { IConfigService } from '../../../interfaces/IConfigService';
import { EdizioneWeb, IndirizzoWeb, KitMaschera, KitMascheraFigli, SitoWebGdo, VolantinoWeb } from '../../../models';
import { EdizioniWebRepository } from '../../../repositories/EdizioniWebRepository';
import type { IImpostazioniGdoRepository } from '../../../repositories/ImpostazioniGdoRepository';
import { EdizioneWebService } from '../EdizioneWebService';

// Le edizioni web su PostgreSQL: i dati veri di un kit, le versioni con due richieste insieme e cio' che
// succede quando il kit cambia dopo.

const finti = vi.hoisted(() => ({ cliente: null as string | null }));
vi.mock('../../configPerGdo', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  idGdoCliente: async () => finti.cliente,
}));

/** lock_not_available di PostgreSQL. */
const LOCK_NON_DISPONIBILE = '55P03';

const CAMPI = [
  { labelName: 'descrizione', paragraphName: '', content: '<DES_descr_nome>Pasta di prova</DES_descr_nome>' },
  { labelName: 'prezzo', paragraphName: '', content: '1,50' },
];

describeConDatabase('edizioni web', () => {
  usaDatabase();

  const edizioni = new EdizioneWebService(
    { getFlyerInsightsConfig: async () => ({}) } as unknown as IConfigService,
    { repartiSalvati: async () => [] } as unknown as IImpostazioniGdoRepository,
    {} as IAgenziaLib,
  );

  let kit: KitDiProva;
  let utente: string;

  const creaReferenza = async ({ idRuntime, idPromo }: KitDiProva, codice = 'COD-1'): Promise<string> => {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO referenze (id, codice_box, compiled_fields, data_fields, group_elements, id_runtime_kit, id_promo,
         pag, x, y, w, h, w_page, h_page, "createdAt", "updatedAt")
       VALUES (:id, :id, CAST(:campi AS jsonb), CAST(:dati AS jsonb), '[]'::jsonb, :idRuntime, :idPromo, 1, 10, 10, 50, 50, 210, 287, NOW(), NOW())`,
      { replacements: { id, campi: JSON.stringify(CAMPI), dati: JSON.stringify({ codice_referenza: codice }), idRuntime, idPromo } },
    );
    return id;
  };

  const esporta = async ({ idRuntime }: KitDiProva, pdf: string) => {
    const idFile = await creaFile({ nome: 'volantino.pdf', tipoExportCodice: 'VOL', idRuntime, idOlimpoCloud: pdf, mime: 'application/pdf' });
    await sequelize.query('UPDATE files_runtime SET pages = 4 WHERE id = :idFile', { replacements: { idFile } });
  };

  const crea = (idKit = kit.idRuntime) => edizioni.creaEdizione({ idKit, origine: 'pubblicazione', idUtente: utente });
  const versioni = async (idKit = kit.idRuntime) =>
    (await EdizioneWeb.findAll({ where: { id_runtime_kit: idKit }, order: [['versione', 'ASC']], raw: true })).map(({ versione }) => versione);
  const stato = async () => (await edizioni.stato(kit.idRuntime, kit.idGdo)).stato;

  beforeEach(async () => {
    await svuotaTabelle(
      'edizioni_web', 'indirizzi_web', 'ritocchi_web', 'sito_web_gdo', 'volantini_web', 'kit_maschera', 'combinazione_canale_area',
      'referenze', 'files_runtime', 'runtime_kit', 'tipi_export', 'promo', 'aree', 'canali', 'gdo',
    );
    utente = randomUUID();
    await sequelize.query(
      `INSERT INTO utenti (id_utenti, nome_utenti, cognome_utenti, email_utenti, tipo_utenti, createdat, updatedat)
       VALUES (:utente, 'Mario', 'Rossi', :email, 'GDO', NOW(), NOW())`,
      { replacements: { utente, email: `${utente}@esempio.it` } },
    );
    kit = await creaKitRuntime();
    finti.cliente = kit.idGdo;
    await sequelize.query(
      `INSERT INTO combinazione_canale_area (id_combinazione_canale_area, id_gdo_combinazione_canale_area, id_canale_combinazione_canale_area,
         id_area_combinazione_canale_area, stato_combinazione_canale_area, createdat, updatedat)
       VALUES (uuid_generate_v4(), :idGdo, :idCanale, :idArea, 'ATTIVO', NOW(), NOW())`,
      { replacements: { ...kit } },
    );
    await SitoWebGdo.create({ id_gdo: kit.idGdo, data_avvio: '2027-01-11', stile: { ...STILE_PREDEFINITO, logo: null, firma: null } });
    await creaReferenza(kit);
    await esporta(kit, 'pdf-1');
  });

  it('un kit pubblicato prima del sito ha la sua prima edizione e il suo indirizzo', async () => {
    expect(await crea()).toEqual({ idKit: kit.idRuntime, nome: 'Volantino, Superstore Toscana', esito: 'aggiornato', messaggio: null });

    const [edizione] = await EdizioneWeb.findAll({ raw: true });
    expect(edizione).toMatchObject({
      id_runtime_kit: kit.idRuntime, versione: 1, id_gdo: kit.idGdo, id_promo: kit.idPromo, id_canale: kit.idCanale, id_area: kit.idArea,
      origine: 'pubblicazione', creata_da: utente,
      contenuto: { insegna: 'Superstore', area: 'Toscana', offerte: [{ nome: 'Pasta di prova', prezzo: 1.5 }] },
      privato: { idPdf: 'pdf-1' },
    });
    expect(JSON.stringify(edizione.contenuto)).not.toMatch(/COD-1|pdf-1/);
    expect(await IndirizzoWeb.findAll({ raw: true })).toMatchObject([{ id_canale: kit.idCanale, id_area: kit.idArea }]);
    expect(await edizioni.stato(kit.idRuntime, kit.idGdo)).toMatchObject({
      stato: 'online', nonAmmesso: null, edizione: { versione: 1 }, href: expect.stringMatching(/^\/offerte\/superstore\/toscana\//),
    });
    expect(await edizioni.ultimaEdizione(kit.idRuntime, kit.idGdo)).toMatchObject({ versione: 1, contenuto: { area: 'Toscana' } });
  });

  it('un kit dello storico va sul sito come gli altri', async () => {
    await sequelize.query('UPDATE runtime_kit SET import_storico = \'{"origine":"prova"}\'::jsonb WHERE id = :idRuntime', { replacements: { ...kit } });
    expect(await crea()).toMatchObject({ esito: 'aggiornato' });
    expect(await versioni()).toEqual([1]);
  });

  it('le versioni di un kit vanno da 1 senza salti, anche con due richieste insieme', async () => {
    const insieme = await Promise.all([crea(), crea()]);
    expect(insieme.map(esito => esito?.esito)).toEqual(['aggiornato', 'aggiornato']);
    await crea();
    expect(await versioni()).toEqual([1, 2, 3]);

    // Ogni kit conta per se'
    const altro = await creaKitRuntime({ stessaCombinazioneDi: kit });
    await creaReferenza(altro);
    await esporta(altro, 'pdf-altro');
    await crea(altro.idRuntime);
    expect(await versioni(altro.idRuntime)).toEqual([1]);
  });

  it('un kit riesportato o corretto ha dati nuovi, e il sito resta com\'era', async () => {
    await crea();
    const prima = await EdizioneWeb.findAll({ raw: true });

    await sequelize.query('DELETE FROM files_runtime WHERE id_runtime = :idRuntime', { replacements: { ...kit } });
    await esporta(kit, 'pdf-2');
    expect(await stato()).toBe('dati-nuovi');
    await crea();
    expect(await stato()).toBe('online');

    await sequelize.query('UPDATE referenze SET "updatedAt" = "updatedAt" + INTERVAL \'1 second\' WHERE id_runtime_kit = :idRuntime', { replacements: { ...kit } });
    expect(await stato()).toBe('dati-nuovi');
    expect(await EdizioneWeb.findAll({ where: { versione: 1 }, raw: true })).toEqual(prima);
    expect(await versioni()).toEqual([1, 2]);
  });

  it('durante una riesportazione, senza PDF, non nasce un\'edizione e quella di prima resta', async () => {
    const tipo = await creaTipoExport('VOL');
    await sequelize.query('UPDATE runtime_kit SET tipi_di_export_in_kit = CAST(:tipi AS jsonb) WHERE id = :idRuntime',
      { replacements: { ...kit, tipi: JSON.stringify([{ tipo_di_export_guid_id: tipo }]) } });
    await crea();
    await sequelize.query('DELETE FROM files_runtime WHERE id_runtime = :idRuntime', { replacements: { ...kit } });
    expect(await crea()).toMatchObject({ esito: 'impedito' });
    expect(await versioni()).toEqual([1]);
  });

  it('un kit senza export del volantino, o ancora da pubblicare, non e\' ammesso', async () => {
    const senzaVolantino = await creaKitRuntime({ stessaCombinazioneDi: kit });
    expect(await crea(senzaVolantino.idRuntime)).toMatchObject({ esito: 'non-ammesso', messaggio: 'Il kit non è un volantino' });
    await sequelize.query('UPDATE runtime_kit SET stato_lavorazione = \'IN_REVISIONE\' WHERE id = :idRuntime', { replacements: { ...kit } });
    expect(await crea()).toMatchObject({ esito: 'non-ammesso', messaggio: 'Il kit non è pubblicato' });
    expect(await versioni()).toEqual([]);
  });

  it('l\'edizione e chi lavora sul kit non si aspettano mai', async () => {
    // Un altro sistema tiene il kit: l'edizione nasce lo stesso
    await sequelize.transaction(async transaction => {
      await sequelize.query('SELECT 1 FROM runtime_kit WHERE id = :idRuntime FOR UPDATE', { replacements: { ...kit }, transaction });
      expect(await crea()).toMatchObject({ esito: 'aggiornato' });
    });
    // L'edizione e' a meta': il kit si modifica e si elimina senza aspettarla
    await new EdizioniWebRepository().conBlocco(kit.idRuntime, async () => {
      await sequelize.transaction(async transaction => {
        await sequelize.query("SET LOCAL lock_timeout = '1s'", { transaction });
        await sequelize.query('UPDATE runtime_kit SET titolo = \'ALTRO\' WHERE id = :idRuntime', { replacements: { ...kit }, transaction });
        await sequelize.query('SELECT 1 FROM runtime_kit WHERE id = :idRuntime FOR UPDATE NOWAIT', { replacements: { ...kit }, transaction });
      });
    });
    expect(await versioni()).toEqual([1]);
  });

  it('un\'edizione ferma sullo stesso kit fa aspettare per poco, quella di un altro kit non c\'entra', async () => {
    const altro = await creaKitRuntime({ stessaCombinazioneDi: kit });
    await creaReferenza(altro);
    await esporta(altro, 'pdf-altro');
    await new EdizioniWebRepository().conBlocco(kit.idRuntime, async () => {
      expect(await crea(altro.idRuntime)).toMatchObject({ esito: 'aggiornato' });
      const inizio = Date.now();
      await expect(crea()).rejects.toMatchObject({ original: { code: LOCK_NON_DISPONIBILE } });
      expect(Date.now() - inizio).toBeLessThan(8000);
    });
    expect(await versioni()).toEqual([]);
    // Il limite vale per la sola transazione dell'edizione
    expect(await sequelize.query('SHOW lock_timeout', { type: QueryTypes.SELECT })).toEqual([{ lock_timeout: '0' }]);
  }, 20_000);

  it('dice insieme l\'edizione di piu\' kit, anche dal loro id in maiuscolo', async () => {
    await crea();
    const inRevisione = await creaKitRuntime({ stessaCombinazioneDi: kit, statoLavorazione: 'IN_REVISIONE' });
    await esporta(inRevisione, 'pdf-altro');
    const lette = await edizioni.edizioniDeiKit([kit.idRuntime.toUpperCase(), inRevisione.idRuntime, randomUUID(), 'non-un-uuid']);
    expect([...lette.keys()].sort()).toEqual([kit.idRuntime, inRevisione.idRuntime].sort());
    const { impronta, edizione, ...resto } = lette.get(kit.idRuntime) ?? {};
    expect(resto).toEqual({ idGdo: kit.idGdo, nonAmmesso: null });
    expect(edizione).toMatchObject({ versione: 1, impronta });
    expect(lette.get(inRevisione.idRuntime)).toMatchObject({ nonAmmesso: 'Il kit non è pubblicato', edizione: null });
  });

  it('un volantino tolto dal sito resta tolto anche dopo un aggiornamento', async () => {
    await crea();
    await VolantinoWeb.create({ id_runtime_kit: kit.idRuntime, ritirato_il: new Date() });
    expect(await stato()).toBe('ritirato');
    await crea();
    expect(await stato()).toBe('ritirato');
  });

  it('il confronto elenca gli altri kit del kit maschera con lo stesso materiale', async () => {
    const fratello = await creaKitRuntime({ stessaCombinazioneDi: kit });
    await creaReferenza(fratello);
    await esporta(fratello, 'pdf-fratello');
    const { id } = await KitMaschera.create({
      id: randomUUID(), id_promo: kit.idPromo, id_design: kit.idDesign, id_canale: kit.idCanale, id_area: kit.idArea,
      id_raccoglitore: kit.idRaccoglitore, id_formato: kit.idFormato, canali_scelti: [kit.idCanale], aree_scelte: [kit.idArea], id_pilota: kit.idRuntime,
    });
    await KitMascheraFigli.bulkCreate([kit, fratello].map(({ idRuntime }) => ({ id_kit_maschera: id, id_runtime: idRuntime })));

    const { gruppo, confronto, impronta } = await edizioni.confronto(kit.idRuntime, kit.idGdo);
    expect(gruppo).toMatchObject([{ idKit: fratello.idRuntime, uguale: true }]);
    expect(confronto).toMatchObject({ paginePrima: null, pagineDopo: 4 });
    expect(await edizioni.aggiornaKit([{ idKit: kit.idRuntime, impronta }, gruppo[0]], kit.idGdo, utente)).toMatchObject([{ esito: 'aggiornato' }, { esito: 'aggiornato' }]);
  });
});
