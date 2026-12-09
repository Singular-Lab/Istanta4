import { randomUUID } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { beforeEach, expect, it, type Mock, vi } from 'vitest';
import type { RiquadroPagina } from '../../../../lib/correzioneVolantino/tipi';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';
import { creaFile, creaKitRuntime, creaLogFile, creaTipoExport, type KitDiProva } from '../../../__tests__/integrazione/dati';
import { sequelize } from '../../db/SequelizeConnector';
import type { IStoriaPuntoVenditaService } from '../../interfaces/IStoriaPuntoVenditaService';
import { chiaveIndirizzo, chiaveTelefono } from '../../utils/puntoVenditaNormalization';
import type { GestoreCaricamentiPdf } from '../CaricamentiPdfVolantino';
import { CorrezioneVolantinoService, type RegistraTraccia } from '../CorrezioneVolantinoService';

// La correzione di un volantino da parte del Superadmin (spec correzione-volantino) su PostgreSQL:
// le correzioni scrivono direttamente referenze, punti_vendita_volantino e files_runtime, solo le
// righe e i campi toccati ("non cancellare tutto"), con la versione della riga contro i salvataggi
// su dati cambiati nel frattempo (409), la traccia per l'audit log e il PDF di prima nel log del file.
describeConDatabase('CorrezioneVolantinoService', () => {
  usaDatabase();

  type Riga = Record<string, unknown>;

  const AGGIORNATA_IL = '2026-01-01T10:00:00.123456Z';
  const VERSIONE_VECCHIA = '2025-12-31T09:00:00.000000Z';
  const UTENTE = randomUUID();
  const DATI_PILOTA = {
    descrizione: 'Mozzarella', marca: 'Granarolo', prezzo: '1,99', campo_sconosciuto: { annidato: [1, 2] },
  };
  const COMPILATI_PILOTA = [{ label_name: 'Titolo', paragraph_name: 'Titolo', content: 'Mozzarella' }];

  let riabbina: Mock<IStoriaPuntoVenditaService['riabbina']>;
  let caricamenti: { pronto: Mock<GestoreCaricamentiPdf['pronto']>; segnaConfermato: Mock<GestoreCaricamentiPdf['segnaConfermato']> };
  let registra: Mock<RegistraTraccia>;
  let service: CorrezioneVolantinoService;

  beforeEach(async () => {
    await svuotaTabelle(
      'abbinamenti_manuali_pv_volantino', 'posizioni_righe_volantino', 'punti_vendita_volantino', 'analisi_kit',
      'referenze', 'files_runtime_log', 'files_runtime', 'gdo', 'promo', 'formati', 'tipi_export',
    );
    riabbina = vi.fn<IStoriaPuntoVenditaService['riabbina']>(async () => ({ esaminate: 0, cambiate: 0 }));
    caricamenti = {
      pronto: vi.fn<GestoreCaricamentiPdf['pronto']>(async () => ({ nomeFile: 'volantino-corretto.pdf', idOlimpo: 'olimpo-pdf-2', pagine: 20 })),
      segnaConfermato: vi.fn<GestoreCaricamentiPdf['segnaConfermato']>(async () => undefined),
    };
    registra = vi.fn<RegistraTraccia>();
    service = new CorrezioneVolantinoService({ riabbina }, {}, caricamenti as unknown as GestoreCaricamentiPdf);
  });

  // ─── Dati di prova ─────────────────────────────────────────────────

  async function creaRiga(kit: KitDiProva, riga: {
    codiceBox: string; pag: number;
    x: number; y: number; w: number; h: number; wPage: number; hPage: number;
    percIngombro: number | null; aspectRatio?: number | null;
    /** Un testo diventa una stringa JSONB: data_fields scritto come testo JSON. */
    dati?: unknown; compilati?: unknown[]; meccanica?: string; foto?: string[];
    creataIl?: string;
  }): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO referenze (id, codice_box, compiled_fields, data_fields, group_elements, meccanica, foto, id_runtime_kit, id_promo,
         pag, x, y, w, h, w_page, h_page, perc_ingombro, aspect_ratio, "createdAt", "updatedAt")
       VALUES (:id, :codiceBox, CAST(:compilati AS jsonb), CAST(:dati AS jsonb), '[]'::jsonb, :meccanica, CAST(:foto AS varchar[]), :kit, :promo,
         :pag, :x, :y, :w, :h, :wPage, :hPage, :perc, :aspect, CAST(:creataIl AS timestamptz), CAST(:aggiornataIl AS timestamptz))`,
      {
        replacements: {
          id, codiceBox: riga.codiceBox, compilati: JSON.stringify(riga.compilati ?? []), dati: JSON.stringify(riga.dati ?? {}),
          meccanica: riga.meccanica ?? '', foto: `{${(riga.foto ?? []).map(guid => `"${guid}"`).join(',')}}`,
          kit: kit.idRuntime, promo: kit.idPromo,
          pag: riga.pag, x: riga.x, y: riga.y, w: riga.w, h: riga.h, wPage: riga.wPage, hPage: riga.hPage,
          perc: riga.percIngombro, aspect: riga.aspectRatio ?? null,
          creataIl: riga.creataIl ?? '2026-01-01T09:00:00Z', aggiornataIl: AGGIORNATA_IL,
        },
      }
    );
    return id;
  }

  /** La combinazione canale/area del kit e un PV dell'anagrafica: il collegamento delle righe della lista. */
  async function creaPuntoVendita(kit: KitDiProva): Promise<string> {
    const idCombinazione = randomUUID();
    await sequelize.query(
      `INSERT INTO combinazione_canale_area (id_combinazione_canale_area, id_gdo_combinazione_canale_area, id_canale_combinazione_canale_area,
         id_area_combinazione_canale_area, stato_combinazione_canale_area, createdat, updatedat)
       VALUES (:id, :idGdo, :idCanale, :idArea, 'ATTIVO', NOW(), NOW())`,
      { replacements: { id: idCombinazione, idGdo: kit.idGdo, idCanale: kit.idCanale, idArea: kit.idArea } }
    );
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO punti_vendita (id_puntivendita, nome_puntivendita, citta_puntivendita, cap_puntivendita, indirizzo_puntivendita,
         id_combinazione_canale_area_puntivendita, id_gdo_puntivendita, telefono_puntivendita, createdat, updatedat)
       VALUES (:id, 'PV Genova', 'Genova', '16100', 'Via Murtola 12', :idCombinazione, :idGdo, '010 6543210', NOW(), NOW())`,
      { replacements: { id, idCombinazione, idGdo: kit.idGdo } }
    );
    return id;
  }

  async function creaRigaPv(kit: KitDiProva, riga: {
    posizione: number; riga: string; localita?: string | null; indirizzo?: string | null; telefono?: string | null;
    provincia?: string | null; regione?: string | null; gruppo?: string | null; idPuntoVendita?: string | null; abbinamento?: string | null;
  }): Promise<string> {
    const id = randomUUID();
    await sequelize.query(
      `INSERT INTO punti_vendita_volantino (id, id_gdo, id_kit_runtime, id_promo, id_canale, id_area, nome_file, posizione, riga,
         regione, provincia, gruppo, localita, indirizzo, telefono, chiave_indirizzo, chiave_telefono, id_punto_vendita, abbinamento, createdat)
       VALUES (:id, :idGdo, :idKit, :idPromo, :idCanale, :idArea, 'VOL.pdf', :posizione, :riga,
         :regione, :provincia, :gruppo, :localita, :indirizzo, :telefono, :chiaveIndirizzo, :chiaveTelefono, :idPuntoVendita, :abbinamento, NOW())`,
      {
        replacements: {
          id, idGdo: kit.idGdo, idKit: kit.idRuntime, idPromo: kit.idPromo, idCanale: kit.idCanale, idArea: kit.idArea,
          posizione: riga.posizione, riga: riga.riga, regione: riga.regione ?? null, provincia: riga.provincia ?? null, gruppo: riga.gruppo ?? null,
          localita: riga.localita ?? null, indirizzo: riga.indirizzo ?? null, telefono: riga.telefono ?? null,
          chiaveIndirizzo: chiaveIndirizzo(riga.indirizzo), chiaveTelefono: chiaveTelefono(riga.telefono),
          idPuntoVendita: riga.idPuntoVendita ?? null, abbinamento: riga.abbinamento ?? null,
        },
      }
    );
    return id;
  }

  async function creaAnalisi(idKit: string): Promise<void> {
    await sequelize.query(
      `INSERT INTO analisi_kit (id_kit_runtime, versione, dati, descrizioni) VALUES (:idKit, 1, '{}'::jsonb, '{}'::jsonb)`,
      { replacements: { idKit } }
    );
  }

  /**
   * Un volantino pubblicato con:
   * - il box B1 a pagina 1, due righe (pilota e variante) come le scrive lo storico: x nella pagina,
   *   perc_ingombro in percentuale; la pilota ha aspect_ratio = la proporzione del box, la variante no;
   * - una riga con lo stesso codice B1 a pagina 4 (un altro box);
   * - la riga S1 a pagina 2, dello storico, con data_fields scritto come testo JSON;
   * - la riga I1 a pagina 3 come la scrive Istanta su una pagina destra: x dalla doppia pagina (da
   *   w_page in su), perc_ingombro come frazione;
   * - la lista dei PV: una riga collegata al PV dell'anagrafica, due no (posizioni 1, 2 e 5);
   * - il PDF del volantino (export VOL su Olimpo, 12 pagine) e l'analisi del kit.
   */
  async function creaVolantino(opzioni: { statoLavorazione?: 'IN_LAVORAZIONE' | 'PUBBLICATO' } = {}) {
    const dati = await creaKitRuntime({ statoLavorazione: opzioni.statoLavorazione ?? 'PUBBLICATO' });
    const storicoPagina = { wPage: 210, hPage: 297 };
    const pilota = await creaRiga(dati, {
      codiceBox: 'B1', pag: 1, x: 21, y: 29.7, w: 42, h: 59.4, ...storicoPagina, percIngombro: 4, aspectRatio: 0.707071,
      dati: DATI_PILOTA, compilati: COMPILATI_PILOTA, meccanica: 'SCONTO 30%', foto: ['guid-foto-1'],
    });
    const variante = await creaRiga(dati, {
      codiceBox: 'B1', pag: 1, x: 21, y: 29.7, w: 42, h: 59.4, ...storicoPagina, percIngombro: 4, aspectRatio: 1.5,
      dati: { descrizione: 'Mozzarella light' }, creataIl: '2026-01-01T09:01:00Z',
    });
    const b1Altrove = await creaRiga(dati, {
      codiceBox: 'B1', pag: 4, x: 105, y: 148.5, w: 52.5, h: 74.25, ...storicoPagina, percIngombro: 6.25, dati: { descrizione: 'Altro box' },
    });
    const storico = await creaRiga(dati, {
      codiceBox: 'S1', pag: 2, x: 105, y: 148.5, w: 52.5, h: 74.25, ...storicoPagina, percIngombro: 6.25,
      dati: JSON.stringify({ descrizione: 'Pane toscano', prezzo: '0,99' }),
    });
    const istanta = await creaRiga(dati, {
      codiceBox: 'I1', pag: 3, x: 1200, y: 280, w: 300, h: 420, wPage: 1000, hPage: 1400, percIngombro: 0.09,
      dati: { 'Referenza.Descrizione': 'Olio extravergine' },
    });

    const idPuntoVendita = await creaPuntoVendita(dati);
    const pv = {
      prima: await creaRigaPv(dati, {
        posizione: 1, riga: 'GENOVA - Via Murtola 12', localita: 'GENOVA', indirizzo: 'Via Murtola 12', telefono: '010 6543210',
        provincia: 'GE', regione: 'LIGURIA', gruppo: 'CONAD', idPuntoVendita, abbinamento: 'indirizzo',
      }),
      seconda: await creaRigaPv(dati, { posizione: 2, riga: 'SAVONA - Via Roma 1', localita: 'SAVONA', indirizzo: 'Via Roma 1', provincia: 'SV' }),
      quinta: await creaRigaPv(dati, { posizione: 5, riga: 'IMPERIA - Via Bligny 4', localita: 'IMPERIA', indirizzo: 'Via Bligny 4' }),
    };

    const vol = await creaTipoExport('VOL');
    const idFilePdf = await creaFile({
      nome: 'volantino.pdf', idRuntime: dati.idRuntime, tipoExport: vol, idOlimpoCloud: 'olimpo-pdf-1', mime: 'application/pdf',
      meta: { direttive: '', isOptional: false },
    });
    await sequelize.query('UPDATE files_runtime SET pages = 12 WHERE id = :id', { replacements: { id: idFilePdf } });
    await creaAnalisi(dati.idRuntime);

    const kit = await service.kit(dati.idRuntime, 'tutte');
    return { dati, kit, pilota, variante, b1Altrove, storico, istanta, pv, idPuntoVendita, idFilePdf };
  }

  // ─── Letture di verifica, direttamente dalle tabelle ───────────────

  async function seleziona(sql: string, replacements: Record<string, unknown>): Promise<Riga[]> {
    return sequelize.query<Riga>(sql, { replacements, type: QueryTypes.SELECT });
  }

  async function rigaDb(id: string): Promise<Riga | undefined> {
    const [riga] = await seleziona(
      `SELECT r.*, to_char(r."updatedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS aggiornata_il,
              jsonb_typeof(r.data_fields) AS tipo_dati
         FROM referenze r WHERE r.id = :id`,
      { id }
    );
    return riga;
  }

  /** Gli id delle referenze del kit, in ordine alfabetico (come `[...].sort()`). */
  const idDelleRighe = async (idKit: string): Promise<string[]> =>
    (await seleziona('SELECT id FROM referenze WHERE id_runtime_kit = :idKit', { idKit })).map(riga => String(riga.id)).sort();

  const rigaPvDb = async (id: string): Promise<Riga | undefined> =>
    (await seleziona('SELECT * FROM punti_vendita_volantino WHERE id = :id', { id }))[0];

  const idDelleRighePv = async (idKit: string): Promise<string[]> =>
    (await seleziona('SELECT id FROM punti_vendita_volantino WHERE id_kit_runtime = :idKit ORDER BY posizione', { idKit })).map(riga => String(riga.id));

  const analisiPresente = async (idKit: string): Promise<boolean> =>
    (await seleziona('SELECT 1 FROM analisi_kit WHERE id_kit_runtime = :idKit', { idKit })).length === 1;

  const fileDelKit = async (idKit: string): Promise<Riga[]> =>
    seleziona('SELECT id, nome, id_olimpo_cloud, pages FROM files_runtime WHERE id_runtime = :idKit', { idKit });

  const logDelFile = async (idKit: string): Promise<Array<{ versione: number; stato: string; logs: Riga[] }>> =>
    (await seleziona(
      `SELECT versione, stato::text AS stato, logs FROM files_runtime_log WHERE id_kit_runtime = :idKit AND nome_file = 'volantino.pdf' ORDER BY versione`,
      { idKit }
    )) as Array<{ versione: number; stato: string; logs: Riga[] }>;

  /** Le colonne della riga senza quelle indicate: il resto deve restare com'era. */
  const senza = (riga: Riga | undefined, ...colonne: string[]): Riga =>
    Object.fromEntries(Object.entries(riga ?? {}).filter(([colonna]) => !colonne.includes(colonna)));

  const geometria = (riga: Riga | undefined) => ({
    pag: riga?.pag, x: Number(riga?.x), y: Number(riga?.y), w: Number(riga?.w), h: Number(riga?.h),
    w_page: Number(riga?.w_page), h_page: Number(riga?.h_page), perc_ingombro: Number(riga?.perc_ingombro),
  });

  const vicino = (valore: number) => expect.closeTo(valore, 5);
  const riquadroVicino = (riquadro: RiquadroPagina) => ({ x: vicino(riquadro.x), y: vicino(riquadro.y), w: vicino(riquadro.w), h: vicino(riquadro.h) });

  const conflitto = (code: string) => expect.objectContaining({ httpStatus: 409, code });
  const richiestaNonValida = () => expect.objectContaining({ httpStatus: 400 });

  const ultimaTraccia = () => registra.mock.calls.at(-1)?.[0];

  // ─── Kit e lettura ─────────────────────────────────────────────────

  it('il kit nella GDO della richiesta, con lo stato di pubblicazione; un altro kit o un\'altra GDO: 404', async () => {
    const v = await creaVolantino();
    const altro = await creaKitRuntime();

    expect(v.kit).toMatchObject({ id: v.dati.idRuntime, gdo: v.dati.idGdo, pubblicato: true });
    expect(await service.kit(v.dati.idRuntime, { idGdo: v.dati.idGdo })).toMatchObject({ id: v.dati.idRuntime });
    await expect(service.kit(v.dati.idRuntime, { idGdo: altro.idGdo })).rejects.toEqual(expect.objectContaining({ httpStatus: 404 }));
    await expect(service.kit(randomUUID(), 'tutte')).rejects.toEqual(expect.objectContaining({ httpStatus: 404 }));
  });

  it('volantino: referenze con versione e riquadro nella pagina (anche la pagina destra di Istanta), lista dei PV e PDF', async () => {
    const v = await creaVolantino();

    const letto = await service.volantino(v.kit);

    expect(letto.kit).toMatchObject({ id: v.dati.idRuntime, area: 'Toscana', canale: 'Superstore', idGdo: v.dati.idGdo, storico: false, pubblicato: true });
    expect(letto.pdf).toEqual({ idFile: v.idFilePdf, nome: 'volantino.pdf', idOlimpo: 'olimpo-pdf-1', pagine: 12 });
    expect(letto.pdfPrecedente).toBeNull();
    expect(letto.pagine).toBe(12);

    // Per pagina, dall'alto e da sinistra, poi per creazione: la pilota del box prima della variante
    expect(letto.referenze.map(referenza => referenza.id)).toEqual([v.pilota, v.variante, v.storico, v.istanta, v.b1Altrove]);
    const [pilota] = letto.referenze;
    expect(pilota).toMatchObject({
      codiceBox: 'B1',
      pagina: 1,
      // L'ultima modifica della riga al microsecondo
      versione: AGGIORNATA_IL,
      proporzionePagina: vicino(210 / 297),
      campi: { data_fields: DATI_PILOTA, compiled_fields: COMPILATI_PILOTA, meccanica: 'SCONTO 30%', foto: ['guid-foto-1'], foto_extra: [], group_elements: [] },
    });
    expect(pilota.riquadro).toEqual(riquadroVicino({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }));
    expect(pilota.lettura).toHaveProperty('nome');
    // La pagina destra di Istanta: x meno w_page
    const istanta = letto.referenze.find(referenza => referenza.id === v.istanta)!;
    expect(istanta.riquadro).toEqual(riquadroVicino({ x: 0.2, y: 0.2, w: 0.3, h: 0.3 }));
    expect(istanta.proporzionePagina).toEqual(vicino(1000 / 1400));
    // data_fields scritto come testo si legge come oggetto
    expect(letto.referenze.find(referenza => referenza.id === v.storico)!.campi.data_fields).toEqual({ descrizione: 'Pane toscano', prezzo: '0,99' });

    expect(letto.righePuntiVendita.map(riga => [riga.posizione, riga.riga])).toEqual([
      [1, 'GENOVA - Via Murtola 12'], [2, 'SAVONA - Via Roma 1'], [5, 'IMPERIA - Via Bligny 4'],
    ]);
    expect(letto.righePuntiVendita[0]).toEqual({
      id: v.pv.prima, posizione: 1, riga: 'GENOVA - Via Murtola 12', regione: 'LIGURIA', provincia: 'GE', gruppo: 'CONAD',
      localita: 'GENOVA', indirizzo: 'Via Murtola 12', telefono: '010 6543210',
      idPuntoVendita: v.idPuntoVendita, nomePuntoVendita: 'PV Genova', abbinamento: 'indirizzo',
    });
    expect(letto.righePuntiVendita[1]).toMatchObject({ idPuntoVendita: null, nomePuntoVendita: null, abbinamento: null });
  });

  // ─── Campi delle referenze ─────────────────────────────────────────

  it('modificaCampi: cambiano solo le chiavi toccate di data_fields; le altre chiavi e le altre colonne restano', async () => {
    const v = await creaVolantino();
    const prima = await rigaDb(v.pilota);

    const referenza = await service.modificaCampi(v.kit, v.pilota, {
      versione: AGGIORNATA_IL,
      modifiche: { data_fields: { imposta: { prezzo: '1,49', nota: 'corretto a mano' }, togli: ['marca'] } },
    }, registra);

    const dopo = await rigaDb(v.pilota);
    expect(dopo?.data_fields).toEqual({ descrizione: 'Mozzarella', prezzo: '1,49', campo_sconosciuto: { annidato: [1, 2] }, nota: 'corretto a mano' });
    expect(senza(dopo, 'data_fields', 'updatedAt', 'aggiornata_il')).toEqual(senza(prima, 'data_fields', 'updatedAt', 'aggiornata_il'));
    expect(referenza.versione).toBe(dopo?.aggiornata_il);
    expect(referenza.versione).not.toBe(AGGIORNATA_IL);
    expect(referenza.campi.data_fields).toEqual(dopo?.data_fields);
    // L'altra riga del box non si tocca
    expect((await rigaDb(v.variante))?.aggiornata_il).toBe(AGGIORNATA_IL);

    expect(registra).toHaveBeenCalledTimes(1);
    expect(ultimaTraccia()).toEqual({
      azione: 'campi',
      oggetto: { type: 'Referenza', id: v.pilota },
      dettagli: {
        codiceBox: 'B1',
        pagina: 1,
        prima: { data_fields: { prezzo: '1,99', nota: null, marca: 'Granarolo' } },
        dopo: { data_fields: { prezzo: '1,49', nota: 'corretto a mano', marca: null } },
      },
    });
    // L'analisi del kit si rifà alla prossima lettura
    expect(await analisiPresente(v.dati.idRuntime)).toBe(false);
  });

  it('modificaCampi: meccanica, foto e una voce di compiled_fields; le altre voci restano agli stessi indici', async () => {
    const v = await creaVolantino();

    await service.modificaCampi(v.kit, v.pilota, {
      versione: AGGIORNATA_IL,
      modifiche: {
        compiled_fields: { modifica: [{ indice: 0, content: 'Mozzarella di bufala' }], aggiungi: [{ label_name: 'Prezzo', content: '1,49' }] },
        meccanica: 'SOTTOCOSTO',
        foto: ['guid-foto-2'],
      },
    }, registra);

    const dopo = await rigaDb(v.pilota);
    expect(dopo).toMatchObject({
      compiled_fields: [{ label_name: 'Titolo', paragraph_name: 'Titolo', content: 'Mozzarella di bufala' }, { label_name: 'Prezzo', content: '1,49' }],
      meccanica: 'SOTTOCOSTO',
      foto: ['guid-foto-2'],
      data_fields: DATI_PILOTA,
    });
    expect(ultimaTraccia()?.dettagli).toMatchObject({
      prima: { compiled_fields: { 0: 'Mozzarella', 1: null }, meccanica: 'SCONTO 30%', foto: ['guid-foto-1'] },
      dopo: { compiled_fields: { 0: 'Mozzarella di bufala', 1: '1,49' }, meccanica: 'SOTTOCOSTO', foto: ['guid-foto-2'] },
    });
  });

  it('modificaCampi su data_fields scritto come testo JSON: resta testo, con la sola chiave cambiata', async () => {
    const v = await creaVolantino();

    const referenza = await service.modificaCampi(v.kit, v.storico, {
      versione: AGGIORNATA_IL,
      modifiche: { data_fields: { imposta: { prezzo: '0,89' } } },
    }, registra);

    const dopo = await rigaDb(v.storico);
    expect(dopo?.tipo_dati).toBe('string');
    expect(JSON.parse(String(dopo?.data_fields))).toEqual({ descrizione: 'Pane toscano', prezzo: '0,89' });
    expect(referenza.campi.data_fields).toEqual({ descrizione: 'Pane toscano', prezzo: '0,89' });
    expect(ultimaTraccia()).toMatchObject({ azione: 'campi', dettagli: { prima: { data_fields: { prezzo: '0,99' } }, dopo: { data_fields: { prezzo: '0,89' } } } });
  });

  it('modificaCampi con una versione vecchia: 409, la riga non cambia e non resta traccia', async () => {
    const v = await creaVolantino();
    const modifiche = { data_fields: { imposta: { prezzo: '0,89' } } };

    await expect(service.modificaCampi(v.kit, v.storico, { versione: VERSIONE_VECCHIA, modifiche }, registra))
      .rejects.toEqual(conflitto('CORREZIONE_RIGA_CAMBIATA'));

    expect((await rigaDb(v.storico))?.aggiornata_il).toBe(AGGIORNATA_IL);
    expect(registra).not.toHaveBeenCalled();
    expect(await analisiPresente(v.dati.idRuntime)).toBe(true);

    // Dopo una correzione la versione di prima non vale più
    await service.modificaCampi(v.kit, v.storico, { versione: AGGIORNATA_IL, modifiche }, registra);
    await expect(service.modificaCampi(v.kit, v.storico, { versione: AGGIORNATA_IL, modifiche: { data_fields: { imposta: { prezzo: '0,79' } } } }, registra))
      .rejects.toEqual(conflitto('CORREZIONE_RIGA_CAMBIATA'));
    expect(JSON.parse(String((await rigaDb(v.storico))?.data_fields))).toMatchObject({ prezzo: '0,89' });
  });

  it('modificaCampi su una riga che non c\'è o di un altro kit: 409 riga non trovata', async () => {
    const v = await creaVolantino();
    const altro = await creaKitRuntime();
    const rigaDiUnAltroKit = await creaRiga(altro, { codiceBox: 'X', pag: 1, x: 0, y: 0, w: 10, h: 10, wPage: 210, hPage: 297, percIngombro: 1 });
    const modifiche = { data_fields: { imposta: { prezzo: '0,89' } } };

    await expect(service.modificaCampi(v.kit, randomUUID(), { versione: AGGIORNATA_IL, modifiche }, registra))
      .rejects.toEqual(conflitto('CORREZIONE_RIGA_NON_TROVATA'));
    await expect(service.modificaCampi(v.kit, rigaDiUnAltroKit, { versione: AGGIORNATA_IL, modifiche }, registra))
      .rejects.toEqual(conflitto('CORREZIONE_RIGA_NON_TROVATA'));
    expect((await rigaDb(rigaDiUnAltroKit))?.aggiornata_il).toBe(AGGIORNATA_IL);
  });

  it('una modifica che non cambia niente non scrive la riga, non tocca l\'analisi e non lascia traccia', async () => {
    const v = await creaVolantino();

    const referenza = await service.modificaCampi(v.kit, v.pilota, {
      versione: AGGIORNATA_IL,
      modifiche: { data_fields: { imposta: { prezzo: '1,99' }, togli: ['non_esiste'] }, meccanica: 'SCONTO 30%', foto: ['guid-foto-1'] },
    }, registra);

    expect((await rigaDb(v.pilota))?.aggiornata_il).toBe(AGGIORNATA_IL);
    expect(referenza.versione).toBe(AGGIORNATA_IL);
    expect(registra).not.toHaveBeenCalled();
    expect(await analisiPresente(v.dati.idRuntime)).toBe(true);
  });

  // ─── Geometria del box ─────────────────────────────────────────────

  it('modificaGeometria sposta tutte le righe del box, nella convenzione dello storico; aspect_ratio solo dove era la proporzione del box', async () => {
    const v = await creaVolantino();
    const nuovo = { x: 0.3, y: 0.4, w: 0.25, h: 0.15 };

    const referenze = await service.modificaGeometria(v.kit, v.pilota, { versione: AGGIORNATA_IL, riquadro: nuovo }, registra);

    expect(referenze.map(referenza => referenza.id)).toEqual([v.pilota, v.variante]);
    for (const referenza of referenze) {
      expect(referenza.riquadro).toEqual(riquadroVicino(nuovo));
      expect(referenza.versione).not.toBe(AGGIORNATA_IL);
    }
    // x nella pagina (sotto w_page), perc_ingombro in percentuale, misure della pagina com'erano
    const attese = { pag: 1, x: vicino(63), y: vicino(118.8), w: vicino(52.5), h: vicino(44.55), w_page: 210, h_page: 297, perc_ingombro: vicino(3.75) };
    const pilota = await rigaDb(v.pilota);
    const variante = await rigaDb(v.variante);
    expect(geometria(pilota)).toEqual(attese);
    expect(geometria(variante)).toEqual(attese);
    expect(Number(pilota?.aspect_ratio)).toBeCloseTo(52.5 / 44.55, 5);
    expect(Number(variante?.aspect_ratio)).toBe(1.5);
    // I campi non si toccano
    expect(pilota).toMatchObject({ data_fields: DATI_PILOTA, compiled_fields: COMPILATI_PILOTA, meccanica: 'SCONTO 30%', codice_box: 'B1' });
    // Lo stesso codice in un'altra pagina è un altro box: non si sposta, come le altre righe
    for (const id of [v.b1Altrove, v.storico, v.istanta]) expect((await rigaDb(id))?.aggiornata_il).toBe(AGGIORNATA_IL);

    expect(ultimaTraccia()).toMatchObject({
      azione: 'geometria',
      oggetto: { type: 'Referenza', id: v.pilota },
      dettagli: {
        codiceBox: 'B1',
        pagina: 1,
        prima: { riquadro: riquadroVicino({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }) },
        dopo: { riquadro: riquadroVicino(nuovo) },
      },
    });
    expect(ultimaTraccia()?.dettagli.prima).toMatchObject({ righe: [expect.objectContaining({ id: v.pilota, x: 21 }), expect.objectContaining({ id: v.variante, x: 21 })] });
    expect(await analisiPresente(v.dati.idRuntime)).toBe(false);
  });

  it('modificaGeometria su una pagina destra di Istanta: la riga resta sulla doppia pagina (x da w_page in su), perc_ingombro come frazione', async () => {
    const v = await creaVolantino();
    const nuovo = { x: 0.1, y: 0.5, w: 0.4, h: 0.2 };

    const [referenza] = await service.modificaGeometria(v.kit, v.istanta, { versione: AGGIORNATA_IL, riquadro: nuovo }, registra);

    expect(geometria(await rigaDb(v.istanta))).toEqual({
      pag: 3, x: vicino(1100), y: vicino(700), w: vicino(400), h: vicino(280), w_page: 1000, h_page: 1400, perc_ingombro: vicino(0.08),
    });
    expect(referenza.riquadro).toEqual(riquadroVicino(nuovo));
    // Rilette, le righe danno il riquadro chiesto
    const riletta = (await service.volantino(v.kit)).referenze.find(riga => riga.id === v.istanta);
    expect(riletta?.riquadro).toEqual(riquadroVicino(nuovo));
  });

  it('modificaGeometria: 409 con una versione vecchia, 400 con un riquadro fuori dalla pagina; nessuna riga si sposta', async () => {
    const v = await creaVolantino();

    await expect(service.modificaGeometria(v.kit, v.pilota, { versione: VERSIONE_VECCHIA, riquadro: { x: 0.3, y: 0.4, w: 0.25, h: 0.15 } }, registra))
      .rejects.toEqual(conflitto('CORREZIONE_RIGA_CAMBIATA'));
    await expect(service.modificaGeometria(v.kit, v.pilota, { versione: AGGIORNATA_IL, riquadro: { x: 0.9, y: 0.1, w: 0.2, h: 0.1 } }, registra))
      .rejects.toEqual(richiestaNonValida());
    await expect(service.modificaGeometria(v.kit, v.pilota, { versione: AGGIORNATA_IL, riquadro: { x: -0.1, y: 0.1, w: 0.2, h: 0.1 } }, registra))
      .rejects.toEqual(richiestaNonValida());

    for (const id of [v.pilota, v.variante]) {
      expect(geometria(await rigaDb(id))).toMatchObject({ x: 21, y: 29.7, w: 42, h: 59.4 });
    }
    expect(registra).not.toHaveBeenCalled();
    expect(await analisiPresente(v.dati.idRuntime)).toBe(true);
  });

  // ─── Eliminazione e aggiunta di box ────────────────────────────────

  it('eliminaBox toglie tutte le righe del box e solo quelle; le righe intere restano nella traccia', async () => {
    const v = await creaVolantino();

    const esito = await service.eliminaBox(v.kit, v.variante, AGGIORNATA_IL, false, registra);

    expect(esito).toEqual({ eliminate: 2 });
    expect(await idDelleRighe(v.dati.idRuntime)).toEqual([v.b1Altrove, v.storico, v.istanta].sort());
    const traccia = ultimaTraccia();
    expect(traccia).toMatchObject({
      azione: 'box_eliminato',
      oggetto: { type: 'Referenza', id: v.variante },
      dettagli: { codiceBox: 'B1', pagina: 1, soloRiga: false },
    });
    const righe = (traccia?.dettagli.prima as { righe: Riga[] }).righe;
    expect(righe).toEqual([
      expect.objectContaining({
        id: v.pilota, codice_box: 'B1', pag: 1, x: 21, w_page: 210, perc_ingombro: 4, data_fields: DATI_PILOTA,
        compiled_fields: COMPILATI_PILOTA, meccanica: 'SCONTO 30%', foto: ['guid-foto-1'], id_runtime_kit: v.dati.idRuntime, id_promo: v.dati.idPromo,
      }),
      expect.objectContaining({ id: v.variante, codice_box: 'B1', data_fields: { descrizione: 'Mozzarella light' } }),
    ]);
    for (const riga of righe) expect(riga).not.toHaveProperty('versione');
    expect(await analisiPresente(v.dati.idRuntime)).toBe(false);
  });

  it('eliminaBox con soloRiga toglie la sola referenza indicata', async () => {
    const v = await creaVolantino();

    const esito = await service.eliminaBox(v.kit, v.variante, AGGIORNATA_IL, true, registra);

    expect(esito).toEqual({ eliminate: 1 });
    expect(await idDelleRighe(v.dati.idRuntime)).toEqual([v.pilota, v.b1Altrove, v.storico, v.istanta].sort());
    expect(ultimaTraccia()).toMatchObject({ azione: 'box_eliminato', dettagli: { soloRiga: true, prima: { righe: [expect.objectContaining({ id: v.variante })] } } });
  });

  it('eliminaBox con una versione vecchia: 409 e nessuna riga eliminata', async () => {
    const v = await creaVolantino();
    const prima = await idDelleRighe(v.dati.idRuntime);

    await expect(service.eliminaBox(v.kit, v.pilota, VERSIONE_VECCHIA, false, registra)).rejects.toEqual(conflitto('CORREZIONE_RIGA_CAMBIATA'));

    expect(await idDelleRighe(v.dati.idRuntime)).toEqual(prima);
    expect(registra).not.toHaveBeenCalled();
    expect(await analisiPresente(v.dati.idRuntime)).toBe(true);
  });

  it('aggiungiBox su una pagina dello storico: la riga nuova nella convenzione della pagina (x nella pagina, percentuale)', async () => {
    const v = await creaVolantino();
    const riquadro = { x: 0.6, y: 0.7, w: 0.2, h: 0.1 };

    const nuovo = await service.aggiungiBox(v.kit, {
      pagina: 1, riquadro, codiceBox: 'NUOVO', modifiche: { data_fields: { imposta: { descrizione: 'Ricotta' } } },
    }, registra);

    expect(nuovo).toMatchObject({ codiceBox: 'NUOVO', pagina: 1, campi: { data_fields: { descrizione: 'Ricotta' }, compiled_fields: [], meccanica: '', foto: [] } });
    expect(nuovo.riquadro).toEqual(riquadroVicino(riquadro));
    const riga = await rigaDb(nuovo.id);
    expect(riga).toMatchObject({ id_runtime_kit: v.dati.idRuntime, id_promo: v.dati.idPromo, codice_box: 'NUOVO' });
    expect(geometria(riga)).toEqual({
      pag: 1, x: vicino(126), y: vicino(207.9), w: vicino(42), h: vicino(29.7), w_page: 210, h_page: 297, perc_ingombro: vicino(2),
    });
    expect(ultimaTraccia()).toMatchObject({ azione: 'box_aggiunto', oggetto: { type: 'Referenza', id: nuovo.id }, dettagli: { codiceBox: 'NUOVO', pagina: 1 } });
    expect(await idDelleRighe(v.dati.idRuntime)).toHaveLength(6);
    expect(await analisiPresente(v.dati.idRuntime)).toBe(false);
  });

  it('aggiungiBox sulla pagina destra di Istanta: x dalla doppia pagina, con le misure della pagina; senza codice ne nasce uno', async () => {
    const v = await creaVolantino();
    const riquadro = { x: 0.5, y: 0.1, w: 0.2, h: 0.1 };

    const nuovo = await service.aggiungiBox(v.kit, { pagina: 3, riquadro }, registra);

    expect(nuovo.codiceBox).toMatch(/^correzione-[0-9a-f]{8}$/);
    expect(nuovo.riquadro).toEqual(riquadroVicino(riquadro));
    // perc_ingombro segue il kit, che qui mescola le due convenzioni: non si controlla
    expect(geometria(await rigaDb(nuovo.id))).toMatchObject({ pag: 3, x: vicino(1500), y: vicino(140), w: vicino(200), h: vicino(140), w_page: 1000, h_page: 1400 });
  });

  it('aggiungiBox con un codice già usato nella stessa pagina: 409 e niente di nuovo; nella pagina dove non c\'è va bene', async () => {
    const v = await creaVolantino();
    const riquadro = { x: 0.6, y: 0.7, w: 0.2, h: 0.1 };

    await expect(service.aggiungiBox(v.kit, { pagina: 1, riquadro, codiceBox: 'B1' }, registra)).rejects.toEqual(conflitto('CORREZIONE_CODICE_BOX_IN_USO'));
    expect(await idDelleRighe(v.dati.idRuntime)).toHaveLength(5);
    expect(registra).not.toHaveBeenCalled();
    expect(await analisiPresente(v.dati.idRuntime)).toBe(true);

    const altrove = await service.aggiungiBox(v.kit, { pagina: 2, riquadro, codiceBox: 'B1' }, registra);
    expect(altrove).toMatchObject({ codiceBox: 'B1', pagina: 2 });
  });

  // ─── Lista dei punti vendita ───────────────────────────────────────

  it('modificaRigaPv: cambiare l\'indirizzo toglie il collegamento al PV, ricalcola la chiave e riabbina le righe del kit', async () => {
    const v = await creaVolantino();

    const riga = await service.modificaRigaPv(v.kit, v.pv.prima, { prima: { indirizzo: 'Via Murtola 12' }, dopo: { indirizzo: 'Via Murtola 14' } }, registra);

    expect(riga).toMatchObject({ indirizzo: 'Via Murtola 14', localita: 'GENOVA', telefono: '010 6543210', idPuntoVendita: null, nomePuntoVendita: null, abbinamento: null });
    expect(await rigaPvDb(v.pv.prima)).toMatchObject({
      riga: 'GENOVA - Via Murtola 12',
      indirizzo: 'Via Murtola 14',
      chiave_indirizzo: chiaveIndirizzo('Via Murtola 14'),
      chiave_telefono: chiaveTelefono('010 6543210'),
      gruppo: 'CONAD',
      id_punto_vendita: null,
      abbinamento: null,
    });
    expect(chiaveIndirizzo('Via Murtola 14')).not.toBe(chiaveIndirizzo('Via Murtola 12'));
    expect(riabbina).toHaveBeenCalledTimes(1);
    expect(riabbina).toHaveBeenCalledWith(v.dati.idGdo, { soloKit: [v.kit.id] });
    expect(ultimaTraccia()).toEqual({
      azione: 'riga_pv',
      oggetto: { type: 'RigaPuntoVendita', id: v.pv.prima },
      dettagli: {
        prima: { valori: { indirizzo: 'Via Murtola 12' }, idPuntoVendita: v.idPuntoVendita, abbinamento: 'indirizzo' },
        dopo: { valori: { indirizzo: 'Via Murtola 14' } },
      },
    });
    // Le altre righe della lista non cambiano
    expect(await rigaPvDb(v.pv.seconda)).toMatchObject({ indirizzo: 'Via Roma 1', localita: 'SAVONA' });
  });

  it('modificaRigaPv: cambiare solo il gruppo tiene il collegamento al PV e non riabbina', async () => {
    const v = await creaVolantino();

    const riga = await service.modificaRigaPv(v.kit, v.pv.prima, { prima: { gruppo: 'CONAD' }, dopo: { gruppo: 'CONAD SUPERSTORE' } }, registra);

    expect(riga).toMatchObject({ gruppo: 'CONAD SUPERSTORE', idPuntoVendita: v.idPuntoVendita, nomePuntoVendita: 'PV Genova', abbinamento: 'indirizzo' });
    expect(await rigaPvDb(v.pv.prima)).toMatchObject({ gruppo: 'CONAD SUPERSTORE', id_punto_vendita: v.idPuntoVendita, abbinamento: 'indirizzo', indirizzo: 'Via Murtola 12' });
    expect(riabbina).not.toHaveBeenCalled();
    expect(ultimaTraccia()).toMatchObject({ azione: 'riga_pv', dettagli: { dopo: { valori: { gruppo: 'CONAD SUPERSTORE' } } } });
  });

  it('modificaRigaPv: 409 se la riga non è più quella che la pagina mostrava; valori uguali non scrivono niente', async () => {
    const v = await creaVolantino();
    const prima = await rigaPvDb(v.pv.prima);

    await expect(service.modificaRigaPv(v.kit, v.pv.prima, { prima: { localita: 'SAVONA' }, dopo: { localita: 'GENOVA PRA' } }, registra))
      .rejects.toEqual(conflitto('CORREZIONE_RIGA_PV_CAMBIATA'));
    await expect(service.modificaRigaPv(v.kit, randomUUID(), { prima: {}, dopo: { localita: 'GENOVA PRA' } }, registra))
      .rejects.toEqual(conflitto('CORREZIONE_RIGA_PV_NON_TROVATA'));
    // Spazi in più e lo stesso valore: nessun cambio
    const invariata = await service.modificaRigaPv(v.kit, v.pv.prima, { prima: { localita: ' GENOVA ' }, dopo: { localita: '  GENOVA ' } }, registra);

    expect(invariata).toMatchObject({ localita: 'GENOVA', idPuntoVendita: v.idPuntoVendita });
    expect(await rigaPvDb(v.pv.prima)).toEqual(prima);
    expect(riabbina).not.toHaveBeenCalled();
    expect(registra).not.toHaveBeenCalled();
  });

  it('eliminaRigaPv toglie la sola riga, intera nella traccia; una seconda volta 409', async () => {
    const v = await creaVolantino();

    const esito = await service.eliminaRigaPv(v.kit, v.pv.seconda, registra);

    expect(esito).toEqual({ eliminate: 1 });
    expect(await idDelleRighePv(v.dati.idRuntime)).toEqual([v.pv.prima, v.pv.quinta]);
    const traccia = ultimaTraccia();
    expect(traccia).toMatchObject({ azione: 'riga_pv_eliminata', oggetto: { type: 'RigaPuntoVendita', id: v.pv.seconda } });
    const riga = (traccia?.dettagli.prima as { riga: Riga }).riga;
    expect(riga).toMatchObject({
      id: v.pv.seconda, id_gdo: v.dati.idGdo, id_kit_runtime: v.dati.idRuntime, posizione: 2, riga: 'SAVONA - Via Roma 1',
      localita: 'SAVONA', indirizzo: 'Via Roma 1', provincia: 'SV', nome_file: 'VOL.pdf',
    });
    expect(riga).not.toHaveProperty('nome_punto_vendita');

    await expect(service.eliminaRigaPv(v.kit, v.pv.seconda, registra)).rejects.toEqual(conflitto('CORREZIONE_RIGA_PV_NON_TROVATA'));
    expect(registra).toHaveBeenCalledTimes(1);
  });

  it('aggiungiRigaPv: in fondo alla lista (posizione massima + 1), con GDO e nome file delle altre righe, poi riabbina', async () => {
    const v = await creaVolantino();

    const riga = await service.aggiungiRigaPv(v.kit, { riga: '  LIVORNO - Via Grande 3 ', localita: ' LIVORNO ', indirizzo: 'Via Grande 3', telefono: '' }, registra);

    expect(riga).toMatchObject({
      posizione: 6, riga: 'LIVORNO - Via Grande 3', localita: 'LIVORNO', indirizzo: 'Via Grande 3', telefono: null,
      idPuntoVendita: null, nomePuntoVendita: null, abbinamento: null,
    });
    expect(await rigaPvDb(riga.id)).toMatchObject({
      id_gdo: v.dati.idGdo, id_kit_runtime: v.dati.idRuntime, id_promo: v.dati.idPromo, id_canale: v.dati.idCanale, id_area: v.dati.idArea,
      nome_file: 'VOL.pdf', chiave_indirizzo: chiaveIndirizzo('Via Grande 3'), chiave_telefono: null,
    });
    expect(await idDelleRighePv(v.dati.idRuntime)).toEqual([v.pv.prima, v.pv.seconda, v.pv.quinta, riga.id]);
    expect(riabbina).toHaveBeenCalledWith(v.dati.idGdo, { soloKit: [v.kit.id] });
    expect(ultimaTraccia()).toMatchObject({ azione: 'riga_pv_aggiunta', oggetto: { type: 'RigaPuntoVendita', id: riga.id } });

    await expect(service.aggiungiRigaPv(v.kit, { riga: '   ' }, registra)).rejects.toEqual(richiestaNonValida());
    expect(await idDelleRighePv(v.dati.idRuntime)).toHaveLength(4);
  });

  it('aggiungiRigaPv in un volantino senza lista: la GDO dal kit, posizione 1, senza nome file', async () => {
    const v = await creaVolantino();
    const senzaLista = await creaKitRuntime({ stessaCombinazioneDi: v.dati });
    const kit = await service.kit(senzaLista.idRuntime, 'tutte');

    const riga = await service.aggiungiRigaPv(kit, { riga: 'GENOVA - Via Murtola 12' }, registra);

    expect(riga).toMatchObject({ posizione: 1, riga: 'GENOVA - Via Murtola 12' });
    expect(await rigaPvDb(riga.id)).toMatchObject({ id_gdo: v.dati.idGdo, nome_file: null });
    expect(riabbina).toHaveBeenCalledWith(v.dati.idGdo, { soloKit: [kit.id] });
  });

  // ─── PDF ───────────────────────────────────────────────────────────

  it('sostituisciPdf: stessa riga di files_runtime con il PDF nuovo; il log del file ha una versione nuova che ricorda il PDF di prima', async () => {
    const v = await creaVolantino();
    await creaLogFile({ idKitRuntime: v.dati.idRuntime, nomeFile: 'volantino.pdf', versione: 1 });
    const idLog = await creaLogFile({ idKitRuntime: v.dati.idRuntime, nomeFile: 'volantino.pdf', versione: 2, stato: 'PUBBLICATO' });
    const storia = [{ azione: 'Upload', messaggio: 'Caricato dal Plugin' }];
    await sequelize.query('UPDATE files_runtime_log SET logs = CAST(:logs AS jsonb) WHERE id = :id', { replacements: { id: idLog, logs: JSON.stringify(storia) } });
    const idCaricamento = randomUUID();

    const pdf = await service.sostituisciPdf(v.kit, { idCaricamento }, UTENTE, registra);

    expect(pdf).toEqual({ idFile: v.idFilePdf, nome: 'volantino.pdf', idOlimpo: 'olimpo-pdf-2', pagine: 20 });
    expect(caricamenti.pronto).toHaveBeenCalledWith(idCaricamento, UTENTE, v.kit.id);
    expect(caricamenti.segnaConfermato).toHaveBeenCalledWith(idCaricamento);
    expect(await fileDelKit(v.dati.idRuntime)).toEqual([{ id: v.idFilePdf, nome: 'volantino.pdf', id_olimpo_cloud: 'olimpo-pdf-2', pages: 20 }]);

    const log = await logDelFile(v.dati.idRuntime);
    // Una versione nuova con lo stato dell'ultima; le versioni di prima non cambiano
    expect(log.map(({ versione, stato }) => [versione, stato])).toEqual([[1, 'IN_ATTESA'], [2, 'PUBBLICATO'], [3, 'PUBBLICATO']]);
    expect(log[1].logs).toEqual(storia);
    expect(log[2].logs).toEqual([
      ...storia,
      expect.objectContaining({
        azione: 'Upload',
        utente_notifica: UTENTE,
        dettagli_aggiuntivi: {
          correzioneVolantino: {
            tipo: 'sostituzione', idOlimpoPrima: 'olimpo-pdf-1', paginePrima: 12, idOlimpoDopo: 'olimpo-pdf-2', pagineDopo: 20, nomeFile: 'volantino-corretto.pdf',
          },
        },
      }),
    ]);

    const letto = await service.volantino(v.kit);
    expect(letto.pdf).toMatchObject({ idOlimpo: 'olimpo-pdf-2', pagine: 20 });
    expect(letto.pdfPrecedente).toEqual({ idOlimpo: 'olimpo-pdf-1', pagine: 12, sostituitoIl: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) });
    expect(ultimaTraccia()).toMatchObject({
      azione: 'pdf_sostituito',
      oggetto: { type: 'FileKit', id: v.idFilePdf },
      dettagli: { tipo: 'sostituzione', idOlimpoPrima: 'olimpo-pdf-1', idOlimpoDopo: 'olimpo-pdf-2', idCaricamento },
    });
    expect(await analisiPresente(v.dati.idRuntime)).toBe(false);
  });

  it('sostituisciPdf senza log del file: nasce la versione 1, accettata, con la sola voce della correzione', async () => {
    const v = await creaVolantino();

    await service.sostituisciPdf(v.kit, { idCaricamento: randomUUID() }, UTENTE, registra);

    const log = await logDelFile(v.dati.idRuntime);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ versione: 1, stato: 'ACCETTATO' });
    expect(log[0].logs).toEqual([expect.objectContaining({ azione: 'Upload', dettagli_aggiuntivi: { correzioneVolantino: expect.objectContaining({ tipo: 'sostituzione' }) } })]);
  });

  it('sostituisciPdf con il PDF che il volantino ha già: 409, niente cambia e il caricamento non si conferma', async () => {
    const v = await creaVolantino();
    caricamenti.pronto.mockResolvedValueOnce({ nomeFile: 'volantino.pdf', idOlimpo: 'olimpo-pdf-1', pagine: 12 });

    await expect(service.sostituisciPdf(v.kit, { idCaricamento: randomUUID() }, UTENTE, registra)).rejects.toEqual(conflitto('CORREZIONE_STESSO_PDF'));

    expect(await fileDelKit(v.dati.idRuntime)).toEqual([expect.objectContaining({ id_olimpo_cloud: 'olimpo-pdf-1', pages: 12 })]);
    expect(await logDelFile(v.dati.idRuntime)).toEqual([]);
    expect(caricamenti.segnaConfermato).not.toHaveBeenCalled();
    expect(registra).not.toHaveBeenCalled();
    expect(await analisiPresente(v.dati.idRuntime)).toBe(true);
  });

  it('ripristinaPdf rimette il PDF di prima; dopo non c\'è più niente da rimettere: 409', async () => {
    const v = await creaVolantino();
    await service.sostituisciPdf(v.kit, { idCaricamento: randomUUID() }, UTENTE, registra);

    const pdf = await service.ripristinaPdf(v.kit, UTENTE, registra);

    expect(pdf).toEqual({ idFile: v.idFilePdf, nome: 'volantino.pdf', idOlimpo: 'olimpo-pdf-1', pagine: 12 });
    expect(await fileDelKit(v.dati.idRuntime)).toEqual([{ id: v.idFilePdf, nome: 'volantino.pdf', id_olimpo_cloud: 'olimpo-pdf-1', pages: 12 }]);
    const log = await logDelFile(v.dati.idRuntime);
    expect(log.map(({ versione }) => versione)).toEqual([1, 2]);
    expect(log[1].logs).toHaveLength(2);
    expect(log[1].logs[1]).toMatchObject({
      dettagli_aggiuntivi: { correzioneVolantino: { tipo: 'ripristino', idOlimpoPrima: 'olimpo-pdf-2', idOlimpoDopo: 'olimpo-pdf-1', pagineDopo: 12 } },
    });
    expect((await service.volantino(v.kit)).pdfPrecedente).toBeNull();
    expect(ultimaTraccia()).toMatchObject({ azione: 'pdf_ripristinato', oggetto: { type: 'FileKit', id: v.idFilePdf } });

    await expect(service.ripristinaPdf(v.kit, UTENTE, registra)).rejects.toEqual(conflitto('CORREZIONE_PDF_NON_RIPRISTINABILE'));
    expect(await fileDelKit(v.dati.idRuntime)).toEqual([expect.objectContaining({ id_olimpo_cloud: 'olimpo-pdf-1' })]);
  });

  it('ripristinaPdf dopo che una nuova sincronizzazione ha cambiato il PDF: 409, resta il PDF della sincronizzazione', async () => {
    const v = await creaVolantino();
    await service.sostituisciPdf(v.kit, { idCaricamento: randomUUID() }, UTENTE, registra);
    // Il Plugin (o Istanta) rimanda il volantino: il PDF cambia di nuovo, senza passare dalla correzione
    await sequelize.query(`UPDATE files_runtime SET id_olimpo_cloud = 'olimpo-pdf-3' WHERE id = :id`, { replacements: { id: v.idFilePdf } });

    expect((await service.volantino(v.kit)).pdfPrecedente).toBeNull();
    await expect(service.ripristinaPdf(v.kit, UTENTE, registra)).rejects.toEqual(conflitto('CORREZIONE_PDF_NON_RIPRISTINABILE'));

    expect(await fileDelKit(v.dati.idRuntime)).toEqual([expect.objectContaining({ id_olimpo_cloud: 'olimpo-pdf-3' })]);
    expect(await logDelFile(v.dati.idRuntime)).toHaveLength(1);
  });

  it('un volantino senza PDF: sostituzione e ripristino rispondono 409', async () => {
    const dati = await creaKitRuntime();
    const kit = await service.kit(dati.idRuntime, 'tutte');

    await expect(service.sostituisciPdf(kit, { idCaricamento: randomUUID() }, UTENTE, registra)).rejects.toEqual(conflitto('CORREZIONE_PDF_ASSENTE'));
    await expect(service.ripristinaPdf(kit, UTENTE, registra)).rejects.toEqual(conflitto('CORREZIONE_PDF_ASSENTE'));
    expect(caricamenti.segnaConfermato).not.toHaveBeenCalled();
  });

  // ─── Volantini non pubblicati ──────────────────────────────────────

  it('un volantino non pubblicato si legge ma non si corregge: 409 e nessun dato cambia', async () => {
    const v = await creaVolantino({ statoLavorazione: 'IN_LAVORAZIONE' });
    const riquadro = { x: 0.3, y: 0.4, w: 0.25, h: 0.15 };
    const righe = await idDelleRighe(v.dati.idRuntime);
    const righePv = await idDelleRighePv(v.dati.idRuntime);

    expect(v.kit.pubblicato).toBe(false);
    expect((await service.volantino(v.kit)).kit.pubblicato).toBe(false);

    // Una correzione alla volta: una promessa respinta e non ancora attesa sarebbe un rifiuto non gestito
    const tentativi: Array<() => Promise<unknown>> = [
      () => service.modificaCampi(v.kit, v.pilota, { versione: AGGIORNATA_IL, modifiche: { meccanica: 'SOTTOCOSTO' } }, registra),
      () => service.modificaGeometria(v.kit, v.pilota, { versione: AGGIORNATA_IL, riquadro }, registra),
      () => service.eliminaBox(v.kit, v.pilota, AGGIORNATA_IL, false, registra),
      () => service.aggiungiBox(v.kit, { pagina: 1, riquadro }, registra),
      () => service.modificaRigaPv(v.kit, v.pv.prima, { prima: {}, dopo: { indirizzo: 'Via Murtola 14' } }, registra),
      () => service.eliminaRigaPv(v.kit, v.pv.prima, registra),
      () => service.aggiungiRigaPv(v.kit, { riga: 'LIVORNO - Via Grande 3' }, registra),
      () => service.sostituisciPdf(v.kit, { idCaricamento: randomUUID() }, UTENTE, registra),
      () => service.ripristinaPdf(v.kit, UTENTE, registra),
      // Nemmeno il caricamento di un PDF nuovo parte (il gestore finto non ha avvia: non si arriva a chiamarlo)
      () => service.avviaCaricamento(v.kit, { idKit: v.kit.id, nomeFile: 'nuovo.pdf', dimensione: 10, ultimaModifica: 1 }, UTENTE),
    ];
    for (const tentativo of tentativi) await expect(tentativo()).rejects.toEqual(conflitto('CORREZIONE_KIT_NON_PUBBLICATO'));

    expect(await idDelleRighe(v.dati.idRuntime)).toEqual(righe);
    for (const id of righe) expect((await rigaDb(id))?.aggiornata_il).toBe(AGGIORNATA_IL);
    expect(await idDelleRighePv(v.dati.idRuntime)).toEqual(righePv);
    expect(await rigaPvDb(v.pv.prima)).toMatchObject({ indirizzo: 'Via Murtola 12', id_punto_vendita: v.idPuntoVendita });
    expect(await fileDelKit(v.dati.idRuntime)).toEqual([expect.objectContaining({ id_olimpo_cloud: 'olimpo-pdf-1' })]);
    expect(caricamenti.pronto).not.toHaveBeenCalled();
    expect(riabbina).not.toHaveBeenCalled();
    expect(registra).not.toHaveBeenCalled();
    expect(await analisiPresente(v.dati.idRuntime)).toBe(true);
  });
});
