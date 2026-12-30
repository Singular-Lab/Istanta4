import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaFile, creaKitRuntime, creaTipoExport, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import { QueryTypes } from 'sequelize';
import { fotoDellEan, kitNellAmbito, pdfDeiKit, pdfDelKit, righeDeiBoxConEan, righeDelKit, versioniRigheDeiKit, volantiniConEan } from '../InsightVolantinoRepository';

// Le letture degli insight del volantino su PostgreSQL: il kit solo nella GDO della richiesta (un
// kit di un'altra GDO e' come uno che non esiste), il PDF del volantino in Olimpo e le referenze
// nell'ordine che fa della prima riga di un box la pilota.
describeConDatabase('InsightVolantinoRepository', () => {
  usaDatabase();

  beforeEach(async () => {
    await svuotaTabelle('referenze', 'files_runtime', 'gdo', 'promo', 'formati', 'tipi_export');
  });

  const giorno = (data: string) => new Date(`${data}T10:00:00Z`);

  async function creaRiga(kit: KitDiProva, dati: {
    pag: number | null; x?: number | null; y?: number | null; creataIl?: Date; data?: Record<string, unknown>;
    /** Codice del box: senza, l'id della riga (un box a sé). */
    codiceBox?: string;
    /** Gli altri prodotti del box (group_elements). */
    gruppo?: unknown[];
  }): Promise<string> {
    const id = randomUUID();
    const creataIl = dati.creataIl ?? new Date('2026-01-01T10:00:00Z');
    await sequelize.query(
      `INSERT INTO referenze (id, codice_box, compiled_fields, data_fields, group_elements, id_runtime_kit, id_promo,
         pag, x, y, w, h, w_page, h_page, perc_ingombro, "createdAt", "updatedAt")
       VALUES (:id, :codiceBox, '[]'::jsonb, CAST(:dati AS jsonb), CAST(:gruppo AS jsonb), :kit, :promo, :pag, :x, :y, 50, 50, 210, 287, 4.15, :creataIl, :creataIl)`,
      {
        replacements: {
          id, codiceBox: dati.codiceBox ?? id, dati: JSON.stringify(dati.data ?? {}), gruppo: JSON.stringify(dati.gruppo ?? []),
          kit: kit.idRuntime, promo: kit.idPromo,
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

  it('le righe dei box con un EAN, per kit: tutte le righe del box nell\'ordine di righeDelKit, anche con l\'EAN nel gruppo o fra più EAN', async () => {
    const EAN = '8001234567890';
    const ALTRO = '8000000000024';
    const kit = await creaKitRuntime();
    const senzaEan = await creaKitRuntime({ stessaCombinazioneDi: kit });
    const nonChiesto = await creaKitRuntime({ stessaCombinazioneDi: kit });

    // Box X a pagina 1: la pilota è di un altro prodotto, l'EAN è nel gruppo della seconda riga (creata dopo)
    const pilotaX = await creaRiga(kit, { pag: 1, codiceBox: 'X', data: { ean_referenza: ALTRO } });
    const variante = await creaRiga(kit, {
      pag: 1, codiceBox: 'X', creataIl: new Date('2026-01-02T10:00:00Z'), data: { ean_referenza: '8000000000017' }, gruppo: [{ codice_referenza: 'R3', ean_referenza: EAN }],
    });
    // Box Y a pagina 2: più EAN nello stesso campo
    const piuEan = await creaRiga(kit, { pag: 2, codiceBox: 'Y', data: { 'Referenza.Ean': `8000000000017_${EAN}` } });
    // Fuori: stesso codice X ma un'altra pagina senza l'EAN, un EAN più lungo, un altro kit (chiesto o no)
    await creaRiga(kit, { pag: 3, codiceBox: 'X', data: { ean_referenza: ALTRO } });
    await creaRiga(kit, { pag: 1, codiceBox: 'W', data: { ean_referenza: `${EAN}1` } });
    await creaRiga(senzaEan, { pag: 1, codiceBox: 'X', data: { ean_referenza: ALTRO } });
    await creaRiga(nonChiesto, { pag: 1, codiceBox: 'X', data: { ean: EAN } });

    const righe = await righeDeiBoxConEan([kit.idRuntime.toUpperCase(), senzaEan.idRuntime, 'non-un-uuid'], EAN);

    expect([...righe.keys()]).toEqual([kit.idRuntime.toLowerCase()]);
    expect(righe.get(kit.idRuntime.toLowerCase())!.map(riga => riga.id)).toEqual([pilotaX, variante, piuEan]);
    // Tutte le colonne, come righeDelKit: servono alla lettura delle referenze e alle opzioni degli insight
    expect(righe.get(kit.idRuntime.toLowerCase())![1]).toMatchObject({ codice_box: 'X', pag: 1, group_elements: [{ codice_referenza: 'R3', ean_referenza: EAN }] });
    expect((await righeDeiBoxConEan([kit.idRuntime], ALTRO)).get(kit.idRuntime.toLowerCase())!.map(riga => riga.id).sort())
      .toEqual([pilotaX, variante, (await righeDelKit(kit.idRuntime)).find(riga => riga.pag === 3)!.id].sort());
    expect((await righeDeiBoxConEan([kit.idRuntime], '8009999999999')).size).toBe(0);
    expect((await righeDeiBoxConEan([], EAN)).size).toBe(0);
    expect((await righeDeiBoxConEan([kit.idRuntime], "1' OR '1'='1")).size).toBe(0);
  });

  it('gli EAN di una referenza (migrazione 0028): i numeri da 8 a 14 cifre dei campi EAN e del gruppo, cercati con l\'indice (0029)', async () => {
    const [{ ean }] = await sequelize.query<{ ean: string[] }>(
      `SELECT public.ean_della_referenza(CAST(:dati AS jsonb), CAST(:gruppo AS jsonb)) AS ean`,
      {
        type: QueryTypes.SELECT,
        replacements: {
          dati: JSON.stringify({ ean_referenza: '8033281161575_8033281162091', ean: '1234567', descrizione: '8001111111116', codice_referenza: '12345678' }),
          gruppo: JSON.stringify([{ ean: 8001234567890, prezzo: '2,45' }]),
        },
      }
    );
    // Non i campi che non sono EAN (descrizione, codice), non i numeri corti; un EAN scritto come numero sì
    expect([...ean].sort()).toEqual(['8001234567890', '8033281161575', '8033281162091']);

    // La ricerca per EAN usa l'indice quando la tabella non si scorre
    const piano = await sequelize.transaction(async (transaction) => {
      await sequelize.query('SET LOCAL enable_seqscan = off', { transaction });
      return sequelize.query<Record<string, string>>(
        `EXPLAIN SELECT r.id FROM referenze r WHERE public.ean_della_referenza(r.data_fields, r.group_elements) @> ARRAY['8001234567890']::text[]`,
        { type: QueryTypes.SELECT, transaction }
      );
    });
    expect(piano.map(riga => Object.values(riga)[0]).join('\n')).toContain('idx_referenze_ean');
  });

  it('versione delle righe e PDF dei kit si leggono anche dentro una transazione, che vede le sue modifiche', async () => {
    const kit = await creaKitRuntime();
    await creaRiga(kit, { pag: 1, creataIl: new Date('2026-01-01T10:00:00Z') });
    await creaFile({ nome: 'volantino.pdf', tipoExportCodice: 'VOL', idRuntime: kit.idRuntime, idOlimpoCloud: 'pdf-1', mime: 'application/pdf' });
    const prima = await versioniRigheDeiKit([kit.idRuntime]);

    const transaction = await sequelize.transaction();
    try {
      expect(await versioniRigheDeiKit([kit.idRuntime], transaction)).toEqual(prima);
      await sequelize.query('DELETE FROM referenze WHERE id_runtime_kit = :id', { replacements: { id: kit.idRuntime }, transaction });
      await sequelize.query('UPDATE files_runtime SET id_olimpo_cloud = \'pdf-2\' WHERE id_runtime = :id', { replacements: { id: kit.idRuntime }, transaction });
      expect((await versioniRigheDeiKit([kit.idRuntime], transaction)).get(kit.idRuntime)).toBe('0');
      expect((await pdfDeiKit([kit.idRuntime], transaction)).get(kit.idRuntime)?.idOlimpoCloud).toBe('pdf-2');
      // Senza transazione restano i dati confermati
      expect(await versioniRigheDeiKit([kit.idRuntime])).toEqual(prima);
      expect((await pdfDeiKit([kit.idRuntime])).get(kit.idRuntime)?.idOlimpoCloud).toBe('pdf-1');
    } finally {
      await transaction.rollback();
    }
  });
});
