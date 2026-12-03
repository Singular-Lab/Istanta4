import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaFile, creaKitRuntime, creaTipoExport, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import { fotoDellEan, kitNellAmbito, pdfDelKit, righeDelKit, volantiniConEan } from '../InsightVolantinoRepository';

// Le letture degli insight del volantino su PostgreSQL: il kit solo nella GDO della richiesta (un
// kit di un'altra GDO e' come uno che non esiste), il PDF del volantino in Olimpo e le referenze
// nell'ordine che fa della prima riga di un box la pilota.
describeConDatabase('InsightVolantinoRepository', () => {
  usaDatabase();

  beforeEach(async () => {
    await svuotaTabelle('referenze', 'files_runtime', 'gdo', 'promo', 'formati', 'tipi_export');
  });

  const giorno = (data: string) => new Date(`${data}T10:00:00Z`);

  async function creaRiga(kit: KitDiProva, dati: { pag: number | null; x?: number | null; y?: number | null; creataIl?: Date; data?: Record<string, unknown> }): Promise<string> {
    const id = randomUUID();
    const creataIl = dati.creataIl ?? new Date('2026-01-01T10:00:00Z');
    await sequelize.query(
      `INSERT INTO referenze (id, codice_box, compiled_fields, data_fields, id_runtime_kit, id_promo,
         pag, x, y, w, h, w_page, h_page, perc_ingombro, "createdAt", "updatedAt")
       VALUES (:id, :id, '[]'::jsonb, CAST(:dati AS jsonb), :kit, :promo, :pag, :x, :y, 50, 50, 210, 287, 4.15, :creataIl, :creataIl)`,
      {
        replacements: {
          id, dati: JSON.stringify(dati.data ?? {}), kit: kit.idRuntime, promo: kit.idPromo,
          pag: dati.pag, x: dati.x === undefined ? 10 : dati.x, y: dati.y === undefined ? 10 : dati.y, creataIl,
        },
      }
    );
    return id;
  }

  it('il kit con promo, area, canale, date e GDO, solo nell\'ambito della richiesta', async () => {
    const kit = await creaKitRuntime({ titolo: 'SS TO VOL', nomePromo: 'Promo di marzo', validitaDal: giorno('2026-03-05'), validitaAl: giorno('2026-03-18') });

    const letto = await kitNellAmbito(kit.idRuntime, { idGdo: kit.idGdo });

    expect(letto).toEqual({
      id: kit.idRuntime,
      titolo: 'SS TO VOL',
      idPromo: kit.idPromo,
      nomePromo: 'Promo di marzo',
      idArea: kit.idArea,
      idCanale: kit.idCanale,
      area: 'Toscana',
      canale: 'Superstore',
      validitaDal: '2026-03-05',
      validitaAl: '2026-03-18',
      data: '2026-03-05',
      storico: false,
      importStorico: null,
      gdo: kit.idGdo,
    });
    expect(await kitNellAmbito(kit.idRuntime, 'tutte')).toMatchObject({ id: kit.idRuntime });
  });

  it('un kit di un\'altra GDO, nessuna GDO, un kit inesistente o un id che non e\' un UUID: null', async () => {
    const kit = await creaKitRuntime();
    const altra = await creaKitRuntime();

    expect(await kitNellAmbito(kit.idRuntime, { idGdo: altra.idGdo })).toBeNull();
    expect(await kitNellAmbito(kit.idRuntime, 'nessuna')).toBeNull();
    expect(await kitNellAmbito(randomUUID(), 'tutte')).toBeNull();
    expect(await kitNellAmbito('non-un-uuid', 'tutte')).toBeNull();
  });

  it('i kit non pubblicati si leggono lo stesso: gli insight si aprono anche dalla Dashboard', async () => {
    const kit = await creaKitRuntime({ statoLavorazione: 'IN_LAVORAZIONE' });

    expect(await kitNellAmbito(kit.idRuntime, { idGdo: kit.idGdo })).toMatchObject({ id: kit.idRuntime });
  });

  it('kit dello storico: import_storico come oggetto', async () => {
    const storico = await creaKitRuntime();
    const importStorico = { importatoIl: '2026-01-01', fuoriListino: [{ codiceBox: '7' }], nonImpaginate: [], lasciapassareNonImpaginate: false, fuoriListinoIgnorati: 0 };
    await sequelize.query('UPDATE runtime_kit SET import_storico = CAST(:importStorico AS jsonb) WHERE id = :id', {
      replacements: { id: storico.idRuntime, importStorico: JSON.stringify(importStorico) },
    });

    expect(await kitNellAmbito(storico.idRuntime, 'tutte')).toMatchObject({ storico: true, importStorico });
  });

  it('PDF del volantino: il file VOL su Olimpo, meglio se PDF, con le sue pagine; senza file null', async () => {
    const kit = await creaKitRuntime();
    const senzaPdf = await creaKitRuntime({ stessaCombinazioneDi: kit });
    const vol = await creaTipoExport('VOL');
    await creaFile({ nome: 'a-anteprima.jpg', idRuntime: kit.idRuntime, tipoExport: vol, idOlimpoCloud: 'olimpo-jpg', mime: 'image/jpeg' });
    const idPdf = await creaFile({ nome: 'b-volantino.pdf', idRuntime: kit.idRuntime, tipoExport: vol, idOlimpoCloud: 'olimpo-pdf', mime: 'application/pdf' });
    await creaFile({ nome: 'non-su-olimpo.pdf', idRuntime: senzaPdf.idRuntime, tipoExport: vol, mime: 'application/pdf' });
    await sequelize.query('UPDATE files_runtime SET pages = 12 WHERE id = :id', { replacements: { id: idPdf } });

    expect(await pdfDelKit(kit.idRuntime)).toEqual({ idOlimpoCloud: 'olimpo-pdf', pagine: 12 });
    expect(await pdfDelKit(senzaPdf.idRuntime)).toBeNull();
    expect(await pdfDelKit('non-un-uuid')).toBeNull();
  });

  it('PDF senza il numero di pagine: pagine 0, chi lo usa ripiega sulle pagine del volantino', async () => {
    const kit = await creaKitRuntime();
    const vol = await creaTipoExport('VOL');
    await creaFile({ nome: 'volantino.pdf', idRuntime: kit.idRuntime, tipoExport: vol, idOlimpoCloud: 'olimpo-pdf', mime: 'application/pdf' });

    expect(await pdfDelKit(kit.idRuntime)).toEqual({ idOlimpoCloud: 'olimpo-pdf', pagine: 0 });
  });

  it('referenze per pagina, dall\'alto e da sinistra, poi per creazione; senza pagina in fondo; tutte le colonne', async () => {
    const kit = await creaKitRuntime();
    const altro = await creaKitRuntime({ stessaCombinazioneDi: kit });
    const seconda = await creaRiga(kit, { pag: 2, y: 50 });
    const prima = await creaRiga(kit, { pag: 1, y: 10, data: { codice_referenza: '42' } });
    const secondaADestra = await creaRiga(kit, { pag: 2, y: 10, x: 100 });
    const secondaASinistra = await creaRiga(kit, { pag: 2, y: 10, x: 10, creataIl: new Date('2026-01-02T10:00:00Z') });
    const secondaASinistraPrima = await creaRiga(kit, { pag: 2, y: 10, x: 10, creataIl: new Date('2026-01-01T09:00:00Z') });
    const senzaPagina = await creaRiga(kit, { pag: null });
    await creaRiga(altro, { pag: 1 });

    const righe = await righeDelKit(kit.idRuntime);

    expect(righe.map(riga => riga.id)).toEqual([prima, secondaASinistraPrima, secondaASinistra, secondaADestra, seconda, senzaPagina]);
    expect(righe.find(riga => riga.id === prima)).toMatchObject({
      pag: 1, w_page: 210, h_page: 287, compiled_fields: [], data_fields: { codice_referenza: '42' }, id_runtime_kit: kit.idRuntime,
    });
    expect(await righeDelKit(randomUUID())).toEqual([]);
    expect(await righeDelKit('non-un-uuid')).toEqual([]);
  });

  it('volantini con un EAN: pubblicati della GDO, di ogni periodo, con l\'EAN nella referenza o nel suo gruppo, per date, dal più vecchio', async () => {
    const EAN = '8001234567890';
    const autunno = await creaKitRuntime({ titolo: 'SS TO VOL', nomePromo: 'P2620_KIT', statoPromo: 'VALIDA', validitaDal: giorno('2026-10-26'), validitaAl: giorno('2026-11-12') });
    const idGdo = autunno.idGdo;
    const storico = await creaKitRuntime({ idGdo, titolo: 'SS LI VOL', statoPromo: 'ARCHIVIATA', validitaDal: giorno('2026-01-10'), validitaAl: giorno('2026-01-20') });
    const nelGruppo = await creaKitRuntime({ idGdo, titolo: 'CY TO VOL', statoPromo: 'PIANIFICATA', validitaDal: giorno('2026-12-01'), validitaAl: giorno('2026-12-15') });
    const esclusi = [
      await creaKitRuntime({ idGdo, statoLavorazione: 'IN_LAVORAZIONE' }),
      await creaKitRuntime({ idGdo, statoPromo: 'ELIMINATA' }),
      await creaKitRuntime({ idGdo, tipo: 'MANUALE' }),
      await creaKitRuntime({ idGdo, tipoLavorazione: 2 }),
      await creaKitRuntime(),
    ];
    for (const kit of [autunno, ...esclusi]) await creaRiga(kit, { pag: 1, data: { ean_referenza: EAN } });
    await creaRiga(storico, { pag: 1, data: { 'Referenza.Ean': `8000000000017_${EAN}` } });
    const conGruppo = await creaRiga(nelGruppo, { pag: 1, data: { ean_referenza: '8000000000017' } });
    await sequelize.query('UPDATE referenze SET group_elements = CAST(:gruppo AS jsonb) WHERE id = :id', {
      replacements: { id: conGruppo, gruppo: JSON.stringify([{ data_fields: { ean_referenza: EAN } }]) },
    });
    await creaRiga(await creaKitRuntime({ idGdo }), { pag: 1, data: { ean_referenza: '8000000000024' } });

    const tutti = await volantiniConEan(idGdo, EAN, { dal: null, al: null });

    expect(tutti.map(v => v.id)).toEqual([storico.idRuntime, autunno.idRuntime, nelGruppo.idRuntime]);
    expect(tutti[1]).toEqual({
      id: autunno.idRuntime, titolo: 'SS TO VOL', idPromo: autunno.idPromo, nomePromo: 'P2620_KIT', statoPromo: 'VALIDA',
      validitaDal: '2026-10-26', validitaAl: '2026-11-12', idArea: autunno.idArea, area: 'Toscana', idCanale: autunno.idCanale, canale: 'Superstore',
    });
    expect((await volantiniConEan(idGdo, EAN, { dal: '2026-10-01', al: '2026-11-30' })).map(v => v.id)).toEqual([autunno.idRuntime]);
    expect((await volantiniConEan(idGdo, EAN, { dal: '2026-11-15', al: null })).map(v => v.id)).toEqual([nelGruppo.idRuntime]);
    expect((await volantiniConEan(idGdo, EAN, { dal: null, al: '2026-01-31' })).map(v => v.id)).toEqual([storico.idRuntime]);
    expect(await volantiniConEan(idGdo, '8009999999999', { dal: null, al: null })).toEqual([]);
    expect(await volantiniConEan(idGdo, "1' OR '1'='1", { dal: null, al: null })).toEqual([]);
  });

  it('la foto di un EAN: la prima della riga più recente in cui l\'EAN è il principale, dei kit pubblicati della GDO', async () => {
    const EAN = '8001234567890';
    const conFoto = async (kit: KitDiProva, data: Record<string, unknown>, foto: string[], gruppo?: unknown[]) => {
      const id = await creaRiga(kit, { pag: 1, data });
      await sequelize.query('UPDATE referenze SET foto = CAST(:foto AS varchar[]), group_elements = CAST(:gruppo AS jsonb) WHERE id = :id', {
        replacements: { id, foto: `{${foto.map(f => `"${f}"`).join(',')}}`, gruppo: JSON.stringify(gruppo ?? []) },
      });
    };
    const marzo = await creaKitRuntime({ statoPromo: 'ARCHIVIATA', validitaDal: giorno('2026-03-01'), validitaAl: giorno('2026-03-15') });
    const idGdo = marzo.idGdo;
    const ottobre = await creaKitRuntime({ idGdo, statoPromo: 'VALIDA', validitaDal: giorno('2026-10-01'), validitaAl: giorno('2026-10-15') });
    const dicembre = await creaKitRuntime({ idGdo, statoPromo: 'PIANIFICATA', validitaDal: giorno('2026-12-01'), validitaAl: giorno('2026-12-15') });
    const piuRecente = { validitaDal: giorno('2027-01-01'), validitaAl: giorno('2027-01-15') };

    // La prima foto non vuota della riga
    await conFoto(marzo, { ean_referenza: EAN }, ['', 'foto-marzo']);
    await conFoto(ottobre, { 'Referenza.Ean': `8000000000017_${EAN}` }, ['foto-ottobre-1', 'foto-ottobre-2']);
    // A dicembre l'EAN è solo nel gruppo di un altro prodotto, o è il principale ma senza foto: non contano
    await conFoto(dicembre, { ean_referenza: '8000000000024' }, ['foto-di-un-altro'], [{ ean_referenza: EAN }]);
    await conFoto(dicembre, { ean_referenza: EAN }, []);
    await conFoto(dicembre, { ean_referenza: EAN }, ['', '']);
    // Più recenti ma fuori: non pubblicati, promo eliminata, un'altra GDO, un EAN più lungo
    await conFoto(await creaKitRuntime({ idGdo, statoLavorazione: 'IN_LAVORAZIONE', ...piuRecente }), { ean_referenza: EAN }, ['foto-non-pubblicata']);
    await conFoto(await creaKitRuntime({ idGdo, statoPromo: 'ELIMINATA', ...piuRecente }), { ean_referenza: EAN }, ['foto-eliminata']);
    await conFoto(await creaKitRuntime(piuRecente), { ean_referenza: EAN }, ['foto-altra-gdo']);
    await conFoto(await creaKitRuntime({ idGdo, ...piuRecente }), { ean_referenza: `${EAN}1` }, ['foto-ean-piu-lungo']);

    expect(await fotoDellEan(idGdo, EAN)).toBe('foto-ottobre-1');
    expect(await fotoDellEan(idGdo, '8000000000024')).toBe('foto-di-un-altro');
    expect(await fotoDellEan(idGdo, '8009999999999')).toBeNull();
    expect(await fotoDellEan(idGdo, "1' OR '1'='1")).toBeNull();
  });
});
