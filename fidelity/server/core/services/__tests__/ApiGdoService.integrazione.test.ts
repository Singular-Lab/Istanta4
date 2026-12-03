import { beforeEach, describe, expect, it, vi } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ApiGdoChiave } from '../../models/api_gdo';
import { StatisticheApi } from '../../models/statistiche_api';
import { GDO } from '../../models/gdo';
import { NotFoundError } from '../../../../lib/errors';
import type { SorgentiDati } from '../../utils/catalogoDatiApi';
import { ApiGdoService, impronta } from '../ApiGdoService';

// API per GDO su PostgreSQL vero (migrazione 0026), spec fidelity/api-per-gdo: la chiave apre la sua GDO,
// la richiesta decide parametri, campi, calcolati e ordine, e niente della chiamata è salvato.

const getVolantini = vi.fn(async (_filtri: Record<string, unknown>) => ({
  totale: 2,
  kit: [
    { id: 'k1', titolo: 'Volantino A', promo: { id: 'p1', nome: 'Promo 1', validitaDal: '2026-11-01' }, copertina: { id: 'f1', anteprima: '/olimpo/materiali/getThumbnailMaterialePdfs?id=d9d9' }, secret: 'x' },
    { id: 'k2', titolo: 'Volantino B', promo: { id: 'p2', nome: 'Promo 2', validitaDal: '2026-12-01' }, secret: 'x' },
  ],
}));

/** Il volantino k-altra-gdo è di un'altra GDO (o non pubblicato): la consultazione non lo trova. */
const getVolantino = vi.fn(async (id: string) => {
  if (id === 'k-altra-gdo') throw new NotFoundError({ message: 'Volantino non disponibile', entityType: 'KitRuntime', entityId: id });
  return { id, file: [{ id: `${id}-f1`, nome: 'volantino.pdf', tipoExport: 'VOL', anteprima: '/olimpo/materiali/getThumbnailMaterialePdfs?id=f1' }] };
});

/** Il file f-altra-gdo è di un'altra GDO (o non pubblicato): la consultazione non lo trova. */
const scaricaFile = vi.fn(async (idFile: string) => {
  if (idFile === 'f-altra-gdo') throw new NotFoundError({ message: 'File non disponibile', entityType: 'FileRuntime', entityId: idFile });
  return { nome: 'volantino.pdf', mime: 'application/pdf', contenuto: Buffer.from('%PDF-1.4') };
});

const getFlyerInsights = vi.fn(async (idKit: string) => ({
  guidIdKitRuntime: idKit, totaleReferenze: 2, totalePagine: 4,
  box: [
    { id: `${idKit}-r2`, pagina: 2, idReferenze: [`${idKit}-r2`] },
    { id: `${idKit}-r1`, pagina: 1, foto: ['/olimpo/foto/getThumbNailOnDemand?guidId=a'], idReferenze: [`${idKit}-r1`], segreto: 'x' },
  ],
}));

const datiInstallazione = vi.fn(async (idKit: string) => new Map<string, unknown>([[`${idKit}-r1`, { codice_scatto: '29' }]]));

const sorgenti: SorgentiDati = {
  consultazione: { getVolantini, getPromozioniVolantini: vi.fn(async () => ({ promozioni: [], totale: 0 })), getVolantino, scaricaFile },
  puntiVendita: { elenca: vi.fn(async () => []), volantiniNellIntervallo: vi.fn(async () => []) },
  insight: { getFlyerInsights, edizionePrecedente: vi.fn(async () => null), datiInstallazione },
  codiceIniziativa: () => null,
};

const ORIGINE = 'https://fidelity.test';
/** Volantini e promozioni si leggono solo per date: tutto il 2026, nell'indirizzo come le manda chi chiama. */
const DATE = { valida_dal: '2026-01-01', valida_al: '2026-12-31' };
const richiesta = {
  campi: ['id', { campo: 'codice', come: 'nome' }, { campo: 'promozione.valida_dal', come: 'dal' }],
  calcolati: [{ come: 'dal_it', funzione: 'data', argomenti: [{ campo: 'promozione.valida_dal' }] }],
  ordina_per: 'nome',
  ordine: 'desc',
};

describeConDatabase('API per GDO', () => {
  usaDatabase();
  let servizio: ApiGdoService;

  beforeEach(async () => {
    await svuotaTabelle('api_gdo_chiavi', 'statistiche_api');
    getVolantini.mockClear();
    getVolantino.mockClear();
    scaricaFile.mockClear();
    getFlyerInsights.mockClear();
    datiInstallazione.mockClear();
    servizio = new ApiGdoService(sorgenti);
  });

  const nuovaGdo = async (nome: string) => (await GDO.create({ nome_gdo: nome, createdat: new Date(), updatedat: new Date() } as never)).id_gdo;

  const gdoConChiave = async (nome: string) => {
    const idGdo = await nuovaGdo(nome);
    const { chiave } = await servizio.generaChiave(idGdo, 'Sito');
    return { idGdo, chiave };
  };

  it('la chiamata manda solo i campi chiesti, con nomi, calcolati e ordine; il resto non esce', async () => {
    const { idGdo, chiave } = await gdoConChiave('gdo-uno');

    const autenticato = await servizio.autenticaChiave(chiave);
    const esito = await servizio.eseguiDato(autenticato.idGdo, 'volantini', richiesta, DATE, ORIGINE);

    expect(autenticato.idGdo).toBe(idGdo);
    expect(esito.dati).toEqual([
      { id: 'k2', nome: 'Volantino B', dal: '2026-12-01', dal_it: '01/12/2026' },
      { id: 'k1', nome: 'Volantino A', dal: '2026-11-01', dal_it: '01/11/2026' },
    ]);
    expect(JSON.stringify(esito)).not.toContain('secret');
    expect(esito.aggiornato_il).toEqual(expect.any(String));
  });

  it('la copertina esce con l\'indirizzo completo, non relativo, anche rinominata', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const esito = await servizio.eseguiDato(idGdo, 'volantini', { campi: [{ campo: 'copertina.anteprima', come: 'copertina' }, 'id'] }, DATE, ORIGINE);

    // Prima la validità che comincia più tardi: k2 (dicembre), poi k1 (novembre)
    expect(esito.dati.map(r => r.id)).toEqual(['k2', 'k1']);
    expect(esito.dati[1].copertina).toBe(`${ORIGINE}/olimpo/materiali/getThumbnailMaterialePdfs?id=d9d9`);
    // Una riga senza copertina resta vuota
    expect(esito.dati[0].copertina).toBeNull();
  });

  it('le copertine dei volantini di una promozione escono con l\'indirizzo completo, una per volantino', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    const anteprima = (id: string) => `/olimpo/materiali/getThumbnailMaterialePdfs?id=${id}`;
    vi.mocked(sorgenti.consultazione.getPromozioniVolantini).mockResolvedValueOnce({
      promozioni: [{
        promo: { id: 'p1', nome: 'A2623_SC', validitaDal: '2026-11-01' }, numeroKit: 2,
        kit: [
          { id: 'k1', titolo: 'CY_EM', area: { id: 'a1', nome: 'Emilia' }, canale: { id: 'c1', nome: 'City' }, copertina: { id: 'f1', nome: 'CY_EM', anteprima: anteprima('em') } },
          { id: 'k2', titolo: 'CY_LI', area: { id: 'a2', nome: 'Liguria' }, canale: { id: 'c1', nome: 'City' }, copertina: { id: 'f2', nome: 'CY_LI', anteprima: anteprima('li') } },
        ],
      }],
      totale: 1,
    });

    const esito = await servizio.eseguiDato(idGdo, 'promozioni', { campi: ['id', 'copertine'] }, DATE, ORIGINE);

    expect(esito.dati).toHaveLength(1);
    expect((esito.dati[0].copertine as Record<string, unknown>[]).map(c => [c.id_volantino, c.anteprima])).toEqual([
      ['k1', `${ORIGINE}${anteprima('em')}`],
      ['k2', `${ORIGINE}${anteprima('li')}`],
    ]);
  });

  it('un oggetto chiesto intero esce annidato con tutti i suoi campi, anche dove la sorgente non lo ha', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const esito = await servizio.eseguiDato(idGdo, 'volantini', { campi: ['id', 'copertina'] }, DATE, ORIGINE);

    expect(esito.dati).toEqual([
      { id: 'k2', copertina: { id_file: null, nome: null, anteprima: null } },
      { id: 'k1', copertina: { id_file: 'f1', nome: null, anteprima: `${ORIGINE}/olimpo/materiali/getThumbnailMaterialePdfs?id=d9d9` } },
    ]);
  });

  it('senza campi escono quelli del catalogo; i parametri arrivano al dato da corpo e indirizzo', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const esito = await servizio.eseguiDato(idGdo, 'volantini', { parametri: { cerca: 'pasta' } }, DATE, ORIGINE);

    const k1 = esito.dati.find(r => r.id === 'k1');
    expect(k1?.promozione).toEqual({ id: 'p1', nome: 'Promo 1', codice_iniziativa: null, valida_dal: '2026-11-01', valida_al: null });
    expect(k1).not.toHaveProperty('promo_nome');
    expect(k1).not.toHaveProperty('secret');
    // Il periodo non è un parametro: si leggono tutti, con le date chieste
    for (const periodo of ['attivi', 'prossimi', 'storico']) {
      expect(getVolantini).toHaveBeenCalledWith(expect.objectContaining({ periodo, cerca: 'pasta', validaDal: '2026-01-01', validaAl: '2026-12-31' }), { idGdo });
    }
  });

  it('senza date volantini e promozioni rispondono 400 PARAMETRO_MANCANTE; periodo e anno sono sconosciuti', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    await expect(servizio.eseguiDato(idGdo, 'volantini', {}, {}, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } });
    await expect(servizio.eseguiDato(idGdo, 'promozioni', {}, { valida_al: 'oggi' }, ORIGINE)).resolves.toMatchObject({ dati: [] });
    await expect(servizio.eseguiDato(idGdo, 'volantini', {}, { ...DATE, periodo: 'attivi' }, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'periodo' } });
    await expect(servizio.eseguiDato(idGdo, 'promozioni', {}, { ...DATE, anno: '2026' }, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'anno' } });
    expect(getVolantini).not.toHaveBeenCalled();
  });

  it('una richiesta sbagliata dà 400 che dice cosa: parametro, campo, obbligatorio', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    await expect(servizio.eseguiDato(idGdo, 'volantini', { parametri: { boh: 1 } }, DATE, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining('boh') });
    await expect(servizio.eseguiDato(idGdo, 'volantini', { campi: ['segreto'] }, DATE, ORIGINE)).rejects.toMatchObject({ httpStatus: 400 });
    await expect(servizio.eseguiDato(idGdo, 'prodotti_volantino', {}, {}, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining('id_volantino') });
  });

  it('i prodotti di un volantino escono ordinati per pagina, foto con l\'indirizzo completo, niente fuori catalogo', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const esito = await servizio.eseguiDato(idGdo, 'prodotti_volantino', { parametri: { id_volantino: 'k1' }, campi: ['id', 'pagina', 'foto'] }, {}, ORIGINE);

    expect(esito.dati).toEqual([
      { id: 'k1-r1', pagina: 1, foto: [`${ORIGINE}/olimpo/foto/getThumbNailOnDemand?guidId=a`] },
      { id: 'k1-r2', pagina: 2, foto: [] },
    ]);
    expect(getVolantino).toHaveBeenCalledWith('k1', { idGdo });
    expect(JSON.stringify(esito)).not.toContain('segreto');
  });

  it('i campi dell\'installazione si leggono solo se chiesti', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const senza = await servizio.eseguiDato(idGdo, 'prodotti_volantino', { parametri: { id_volantino: 'k1' } }, {}, ORIGINE);
    expect(senza.dati[0]).not.toHaveProperty('dati_installazione');
    expect(datiInstallazione).not.toHaveBeenCalled();

    const con = await servizio.eseguiDato(idGdo, 'prodotti_volantino', { parametri: { id_volantino: 'k1' }, campi: ['id', 'dati_installazione'] }, {}, ORIGINE);
    expect(con.dati).toEqual([{ id: 'k1-r1', dati_installazione: [{ codice_scatto: '29' }] }, { id: 'k1-r2', dati_installazione: [{}] }]);
  });

  it('un volantino non pubblicato o di un\'altra GDO non si legge: 404, senza leggere gli insight', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    for (const dato of ['prodotti_volantino', 'sintesi_volantino', 'file_volantino', 'confronto_edizione']) {
      await expect(servizio.eseguiDato(idGdo, dato, { parametri: { id_volantino: 'k-altra-gdo' } }, {}, ORIGINE), dato).rejects.toMatchObject({ httpStatus: 404 });
    }
    expect(getFlyerInsights).not.toHaveBeenCalled();
    const file = await servizio.eseguiDato(idGdo, 'file_volantino', { parametri: { id_volantino: 'k1' } }, {}, ORIGINE);
    expect(file.dati).toEqual([{
      id: 'k1-f1', nome: 'volantino.pdf', tipo_export: 'VOL', mime: null, pagine: null,
      anteprima: `${ORIGINE}/olimpo/materiali/getThumbnailMaterialePdfs?id=f1`, download: `${ORIGINE}/api/v1/q/file_volantino/k1-f1/download`,
    }]);
  });

  it('il download legge il file per la GDO della chiave: di un\'altra GDO è un 404; una chiave di prova scarica il PDF d\'esempio', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    expect(await servizio.scaricaFile(idGdo, 'k1-f1')).toMatchObject({ nome: 'volantino.pdf', mime: 'application/pdf' });
    expect(scaricaFile).toHaveBeenCalledWith('k1-f1', { idGdo });
    await expect(servizio.scaricaFile(idGdo, 'f-altra-gdo')).rejects.toMatchObject({ httpStatus: 404 });

    scaricaFile.mockClear();
    const prova = await servizio.scaricaFile(idGdo, 'prova-file-1', { prova: true });
    expect(prova.contenuto.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(scaricaFile).not.toHaveBeenCalled();
  });

  describe('chiamata composita', () => {
    const composita = {
      campi: ['id', 'codice'],
      ordina_per: 'codice',
      incorpora: [{ dato: 'prodotti_volantino', come: 'prodotti', parametri: { id_volantino: '{id}' }, campi: ['id', { campo: 'pagina', come: 'pag' }] }],
    };

    it('ogni volantino porta i suoi prodotti in un solo passaggio, con i parametri presi dalla sua riga', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const esito = await servizio.eseguiDato(idGdo, 'volantini', composita, DATE, ORIGINE);

      expect(esito.dati).toEqual([
        { id: 'k1', codice: 'Volantino A', prodotti: [{ id: 'k1-r1', pag: 1 }, { id: 'k1-r2', pag: 2 }] },
        { id: 'k2', codice: 'Volantino B', prodotti: [{ id: 'k2-r1', pag: 1 }, { id: 'k2-r2', pag: 2 }] },
      ]);
      expect(getFlyerInsights).toHaveBeenCalledTimes(2);
      expect(getFlyerInsights).toHaveBeenCalledWith('k1', { idGdo });
    });

    it('legge i dati collegati solo per le righe della pagina chiesta', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const esito = await servizio.eseguiDato(idGdo, 'volantini', { ...composita, righe_per_pagina: 1, pagina: 2 }, DATE, ORIGINE);

      expect(esito.dati).toHaveLength(1);
      expect(esito.dati[0].id).toBe('k2');
      expect(getFlyerInsights).toHaveBeenCalledTimes(1);
      expect(getFlyerInsights).toHaveBeenCalledWith('k2', { idGdo });
    });

    it('il parametro si prende dal dato grezzo anche se il campo non esce; uno dà un oggetto', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const esito = await servizio.eseguiDato(idGdo, 'volantini', {
        campi: ['codice'],
        incorpora: [{ dato: 'confronto_edizione', come: 'confronto', uno: true, parametri: { id_volantino: '{id}' } }],
      }, DATE, ORIGINE);

      // Nessuna edizione precedente: niente da mostrare, ma la chiave c'è
      expect(esito.dati.map(r => r.confronto)).toEqual([null, null]);
      expect(Object.keys(esito.dati[0])).toEqual(['codice', 'confronto']);
    });

    it('un dato collegato con validità senza date, o con le date della riga vuote, si rifiuta o resta vuoto', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');
      const getPromozioniVolantini = sorgenti.consultazione.getPromozioniVolantini as ReturnType<typeof vi.fn>;
      getPromozioniVolantini.mockClear();

      await expect(servizio.eseguiDato(idGdo, 'volantini', { incorpora: [{ dato: 'promozioni', parametri: { id_promozione: '{promozione.id}' } }] }, DATE, ORIGINE))
        .rejects.toMatchObject({ httpStatus: 400, details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } });
      // valida_al della promozione è vuoto in tutte le righe: niente da leggere
      const esito = await servizio.eseguiDato(idGdo, 'volantini', {
        campi: ['id'], incorpora: [{ dato: 'promozioni', come: 'promo', parametri: { valida_al: '{promozione.valida_al}' } }],
      }, DATE, ORIGINE);

      expect(esito.dati.map(r => r.promo)).toEqual([[], []]);
      expect(getPromozioniVolantini).not.toHaveBeenCalled();
    });

    it('una riga senza il valore del parametro ha il dato collegato vuoto, senza leggerlo', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const esito = await servizio.eseguiDato(idGdo, 'volantini', {
        campi: ['id'],
        incorpora: [{ dato: 'prodotti_volantino', parametri: { id_volantino: '{promozione.codice_iniziativa}' } }],
      }, DATE, ORIGINE);

      expect(esito.dati.map(r => r.prodotti_volantino)).toEqual([[], []]);
      expect(getFlyerInsights).not.toHaveBeenCalled();
    });

    it('un errore nel dato collegato è un 400 di tutta la chiamata che dice quale', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      await expect(servizio.eseguiDato(idGdo, 'volantini', { incorpora: [{ dato: 'prodotti_volantino', parametri: { id_volantino: '{id}' }, campi: ['x;y'] }] }, DATE, ORIGINE))
        .rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining('incorpora[0]') });
      await expect(servizio.eseguiDato(idGdo, 'volantini', { incorpora: [{ dato: 'promozioni', parametri: { valida_dal: 'boh' } }] }, DATE, ORIGINE))
        .rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining('incorpora[0] (promozioni)') });
      expect(getFlyerInsights).not.toHaveBeenCalled();
    });

    it('con i dati collegati le righe per pagina sono al massimo 50', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');
      await expect(servizio.eseguiDato(idGdo, 'volantini', { ...composita, righe_per_pagina: 51 }, DATE, ORIGINE)).rejects.toMatchObject({ httpStatus: 400 });
    });
  });

  it('il dato è sempre quello di adesso: ogni chiamata legge', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    await servizio.eseguiDato(idGdo, 'volantini', {}, DATE, ORIGINE);
    await servizio.eseguiDato(idGdo, 'volantini', {}, DATE, ORIGINE);
    // Ogni chiamata legge i tre periodi (attivi, prossimi, storico)
    expect(getVolantini).toHaveBeenCalledTimes(6);
  });

  it('un dato fuori catalogo non si trova', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    await expect(servizio.eseguiDato(idGdo, 'non_esiste', {}, {}, ORIGINE)).rejects.toMatchObject({ httpStatus: 404 });
  });

  it('il catalogo ha i dati e non porta la lettura', () => {
    const dati = servizio.catalogo();
    expect(dati.map(d => d.codice)).toContain('punti_vendita');
    expect(dati[0]).not.toHaveProperty('leggi');
  });

  it('la chiave di una GDO apre la sua GDO e le chiavi dell\'altra non si vedono né si revocano', async () => {
    const uno = await gdoConChiave('gdo-uno');
    const due = await nuovaGdo('gdo-due');
    const [chiaveUno] = await servizio.elencaChiavi(uno.idGdo);

    expect((await servizio.autenticaChiave(uno.chiave)).idGdo).toBe(uno.idGdo);
    expect(await servizio.elencaChiavi(due)).toHaveLength(0);
    await expect(servizio.revocaChiave(due, chiaveUno.id_chiave)).rejects.toMatchObject({ httpStatus: 404 });
  });

  it('chiave sconosciuta, revocata o scaduta: non autenticata', async () => {
    const { idGdo, chiave } = await gdoConChiave('gdo-uno');
    await expect(servizio.autenticaChiave('fid_inventata')).rejects.toMatchObject({ httpStatus: 401 });

    const [riga] = await servizio.elencaChiavi(idGdo);
    await servizio.revocaChiave(idGdo, riga.id_chiave);
    await expect(servizio.autenticaChiave(chiave)).rejects.toMatchObject({ httpStatus: 401 });

    const vecchia = await servizio.generaChiave(idGdo, 'Vecchia');
    await ApiGdoChiave.update({ scade_il: new Date(Date.now() - 1000) }, { where: { impronta: impronta(vecchia.chiave) } });
    await expect(servizio.autenticaChiave(vecchia.chiave)).rejects.toMatchObject({ httpStatus: 401, codice: 'CHIAVE_SCADUTA' });
    await expect(servizio.autenticaChiave('fid_inventata')).rejects.toMatchObject({ codice: 'CHIAVE_NON_VALIDA' });
  });

  it('la chiave nasce con le sue opzioni: scadenza, dati e IP ammessi, limite, prova', async () => {
    const idGdo = await nuovaGdo('gdo-uno');
    const nuova = await servizio.generaChiave(idGdo, { etichetta: 'Sito', scadenza_giorni: 30, dati_ammessi: ['volantini'], ip_ammessi: ['203.0.113.10'], limite_minuto: 50, prova: true });

    const riconosciuta = await servizio.autenticaChiave(nuova.chiave);
    expect(riconosciuta).toMatchObject({ datiAmmessi: ['volantini'], ipAmmessi: ['203.0.113.10'], limiteMinuto: 50, prova: true, idGdo });
    const giorni = (new Date(nuova.scade_il).getTime() - Date.now()) / 86_400_000;
    expect(giorni).toBeGreaterThan(29);
    expect(giorni).toBeLessThan(31);
    expect(nuova.prefisso).toHaveLength(12);
    await expect(servizio.generaChiave(idGdo, { dati_ammessi: ['boh'] })).rejects.toMatchObject({ httpStatus: 400 });
  });

  it('nell\'elenco una chiave in scadenza o scaduta lo dice, una revocata no', async () => {
    const idGdo = await nuovaGdo('gdo-uno');
    const quasi = await servizio.generaChiave(idGdo, { etichetta: 'quasi', scadenza_giorni: 30 });
    const lunga = await servizio.generaChiave(idGdo, { etichetta: 'lunga', scadenza_giorni: 365 });
    const finita = await servizio.generaChiave(idGdo, { etichetta: 'finita' });
    await ApiGdoChiave.update({ scade_il: new Date(Date.now() - 1000) }, { where: { id_chiave: finita.id_chiave } });

    const elenco = await servizio.elencaChiavi(idGdo);
    const per = (nome: string) => elenco.find(c => c.etichetta === nome)!;
    expect([per('quasi').in_scadenza, per('lunga').in_scadenza, per('finita').scaduta, per('finita').in_scadenza]).toEqual([true, false, true, false]);
    expect(quasi.chiave).toBeTruthy();
    expect(lunga.chiave).toBeTruthy();
  });

  it('una chiave di prova legge dati d\'esempio, mai quelli veri', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    const esito = await servizio.eseguiDato(idGdo, 'volantini', { campi: ['id', 'codice'] }, DATE, ORIGINE, { prova: true });

    expect(esito.dati.length).toBeGreaterThan(0);
    expect(JSON.stringify(esito.dati)).toContain('(esempio)');
    expect(getVolantini).not.toHaveBeenCalled();
  });

  it('il cursore porta alla pagina dopo, vale solo per la stessa richiesta e finisce con null', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    const base = { campi: ['id'], righe_per_pagina: 1 };

    // Dalla promozione che comincia più tardi: k2 (1 dicembre) prima di k1 (1 novembre)
    const prima = await servizio.eseguiDato(idGdo, 'volantini', base, DATE, ORIGINE);
    expect(prima.dati.map(r => r.id)).toEqual(['k2']);
    expect(prima.prossimo_cursore).toEqual(expect.any(String));

    const seconda = await servizio.eseguiDato(idGdo, 'volantini', { ...base, cursore: prima.prossimo_cursore }, DATE, ORIGINE);
    expect(seconda.dati.map(r => r.id)).toEqual(['k1']);
    expect(seconda.prossimo_cursore).toBeNull();

    await expect(servizio.eseguiDato(idGdo, 'volantini', { campi: ['id', 'codice'], righe_per_pagina: 1, cursore: prima.prossimo_cursore }, DATE, ORIGINE))
      .rejects.toMatchObject({ httpStatus: 400, codice: 'CURSORE_NON_VALIDO' });
    await expect(servizio.eseguiDato(idGdo, 'volantini', { ...base, cursore: prima.prossimo_cursore, pagina: 2 }, DATE, ORIGINE)).rejects.toMatchObject({ httpStatus: 400 });
    // Un cursore di un'altra GDO non vale
    const altra = await nuovaGdo('gdo-due');
    await expect(servizio.eseguiDato(altra, 'volantini', { ...base, cursore: prima.prossimo_cursore }, DATE, ORIGINE)).rejects.toMatchObject({ codice: 'CURSORE_NON_VALIDO' });
  });

  it('una chiamata composita troppo costosa supera il budget: 422 che dice cosa ridurre', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    const tanti = Array.from({ length: 31 }, (_, i) => ({ id: `k${i}`, titolo: `V${i}`, promo: { id: 'p', nome: 'P', validitaDal: '2026-11-01' } }));
    getVolantini.mockResolvedValueOnce({ totale: 31, kit: tanti } as never);

    await expect(servizio.eseguiDato(idGdo, 'volantini', {
      righe_per_pagina: 31,
      incorpora: [{ dato: 'prodotti_volantino', parametri: { id_volantino: '{id}' } }, { dato: 'confronto_edizione', parametri: { id_volantino: '{id}' } }],
    }, DATE, ORIGINE)).rejects.toMatchObject({ httpStatus: 422, codice: 'BUDGET_SUPERATO', parametro: 'righe_per_pagina' });
    expect(getFlyerInsights).not.toHaveBeenCalled();
  });

  it('il quadro d\'uso di una chiave conta richieste, errori, limitate e tempi dalle statistiche', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    const [chiave] = await servizio.elencaChiavi(idGdo);
    const riga = (codice: number, ms: number, endpoint = '/api/v1/q/volantini', quando = new Date()) => ({
      endpoint, metodo: 'GET', codice_risposta: codice, tempo_risposta_ms: ms, dimensione_risposta_bytes: 10, ip_richiedente: '1.1.1.1',
      ruolo_utente: `gdo:${idGdo}`, api_key_utilizzata: `${chiave.prefisso}...`, parametri_richiesta: '{}', timestamp_richiesta: quando, timestamp_risposta: quando,
    });
    const vecchia = new Date(Date.now() - 3 * 86_400_000);
    const altraChiave = { ...riga(200, 5), api_key_utilizzata: 'fid_altra0000...' };
    await StatisticheApi.bulkCreate([riga(200, 100), riga(200, 200), riga(400, 50), riga(429, 1), riga(200, 300, '/api/v1/q/promozioni'), riga(200, 400, '/api/v1/q/volantini', vecchia), altraChiave] as never);

    const uso = await servizio.usoChiave(idGdo, chiave.id_chiave);

    expect(uso).toMatchObject({ ultime_24h: 5, ultimi_7g: 6, errori: 1, limitate: 1 });
    expect(uso.percentuale_errori).toBeCloseTo(16.7, 1);
    expect(uso.mediana_ms).toBeGreaterThan(0);
    expect(uso.p95_ms).toBeGreaterThanOrEqual(uso.mediana_ms!);
    expect(uso.dati_piu_chiamati[0]).toEqual({ dato: 'volantini', richieste: 5 });
    await expect(servizio.usoChiave(await nuovaGdo('gdo-due'), chiave.id_chiave)).rejects.toMatchObject({ httpStatus: 404 });
  });

  it('la chiave a riposo è solo l\'impronta e l\'elenco non la mostra', async () => {
    const { idGdo, chiave } = await gdoConChiave('gdo-uno');
    const elenco = await servizio.elencaChiavi(idGdo);
    expect(JSON.stringify(elenco)).not.toContain(chiave);
    expect(JSON.stringify(elenco)).not.toContain(impronta(chiave));
    expect((await ApiGdoChiave.findOne({ where: { id_gdo: idGdo }, raw: true }))?.impronta).toBe(impronta(chiave));
  });
});

describe('ApiGdoService senza database', () => {
  it('l\'impronta è sha256 esadecimale', () => {
    expect(impronta('a')).toMatch(/^[a-f0-9]{64}$/);
  });
});
