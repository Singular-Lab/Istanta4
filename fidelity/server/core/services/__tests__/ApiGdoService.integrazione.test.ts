import { beforeEach, describe, expect, it, vi } from 'vitest';
import { describeConDatabase, svuotaTabelle, usaDatabase } from '../../../__tests__/integrazione/database';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ApiGdoChiave } from '../../models/api_gdo';
import { StatisticheApi } from '../../models/statistiche_api';
import { GDO } from '../../models/gdo';
import { DATI_API_CONADCNO } from '../../agenzia_lib/conadcno/dati-api';
import { catalogoDi, type SorgentiDati, type VolantinoLetto } from '../../utils/catalogoDatiApi';
import { EAN_DI_PROVA } from '../../utils/datiProvaApi';
import type { RichiestaRitaglio } from '../../utils/ritaglioBox';
import { creaFonte, datiDiProva, type FonteDiProva } from '../../utils/__tests__/catalogoDiProva';
import { ApiGdoService, impronta } from '../ApiGdoService';

// API per GDO su PostgreSQL vero (migrazione 0026), spec fidelity/api-per-gdo: la chiave apre la sua GDO,
// il catalogo è quello dell'installazione, la richiesta decide parametri, campi, calcolati e ordine, e
// niente della chiamata è salvato. Il meccanismo comune si prova con il catalogo di prova dei test; la
// storia di una referenza con il catalogo di Conad CNO.

type Riga = Record<string, unknown>;
const EAN = '8001234567890';

const VOLANTINO: VolantinoLetto = {
  id: 'k1', titolo: 'VOL_TO', idPromo: 'p1', nomePromo: 'P2620_KIT', statoPromo: 'VALIDA', validitaDal: '2026-10-26', validitaAl: '2026-11-12',
  idArea: 'a1', area: 'Toscana', idCanale: 'c1', canale: 'Superstore',
};

/** Le foto Olimpo: quella della referenza nel suo box, quella di un altro prodotto, quella dello stesso EAN altrove. */
const FOTO_EAN = '11111111-1111-4111-8111-111111111111';
const FOTO_ALTRO = '22222222-2222-4222-8222-222222222222';
const FOTO_ALTROVE = '33333333-3333-4333-8333-333333333333';
const fotoInsight = (guid: string) => `/olimpo/foto/getThumbNailOnDemand?guidId=${guid}&performante=true`;
/** Il PDF del volantino in Olimpo, e l'indirizzo completo del ritaglio di un box di quel PDF. */
const PDF = '44444444-4444-4444-8444-444444444444';
const ritaglioUrl = (pagina: number, riquadro: string) =>
  `https://fidelity.test/olimpo/materiali/getThumbnailMaterialePdfs?id=${PDF}&page=${pagina}&ritaglio=${riquadro.replaceAll(',', '%2C')}&lato=1200`;

/**
 * I campi dell'installazione della referenza con l'EAN, come li dà la lettura dei box: della pilota nel primo box,
 * della variante (un elemento del gruppo) nel secondo. Nomi e valori come li scrive l'installazione.
 */
const DATI_PILOTA = {
  codice_referenza: 'R1', ean_referenza: EAN, descrizione_uno: 'Pasta di semola', sezione: 'DISPENSA', mastro: 'Og-OFFERTE generiche',
  combinazioneAssegnata: 'TP_MM_KgL', M_MM: 0, punti2: '', range2: null, data_da: '2026-10-26T00:00:00', allEtichette: ['FOOD', 'TP_MM'],
};
const DATI_VARIANTE = { codice_referenza: 'R2', ean_referenza: EAN, descrizione_uno: 'Pasta integrale', sezione: 'DISPENSA', combinazioneAssegnata: 'TP_MM' };
/** Come escono al primo livello: in snake_case, senza codice_referenza, che è un campo del dato. */
const LIBERI_PILOTA = {
  ean_referenza: EAN, descrizione_uno: 'Pasta di semola', sezione: 'DISPENSA', mastro: 'Og-OFFERTE generiche',
  combinazione_assegnata: 'TP_MM_KgL', m_mm: 0, punti2: '', range2: null, data_da: '2026-10-26T00:00:00', all_etichette: ['FOOD', 'TP_MM'],
};
const LIBERI_VARIANTE = { ean_referenza: EAN, descrizione_uno: 'Pasta integrale', sezione: 'DISPENSA', combinazione_assegnata: 'TP_MM' };

/**
 * Le sorgenti vere, finte: un volantino con l'EAN in due box. Nel primo ha la sua foto; nel secondo è una
 * variante senza foto dietro un altro prodotto, e la foto dello stesso EAN si trova in un altro volantino.
 */
const conEan = vi.fn(async (): Promise<VolantinoLetto[]> => [VOLANTINO]);
const fotoDellEan = vi.fn(async (): Promise<string | null> => FOTO_ALTROVE);
const boxConEan = vi.fn(async (idKit: readonly string[]) => new Map(idKit.map(id => [id.toLowerCase(), [
  {
    id: `${id}-b2`, pagina: 2, geometria: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 },
    dettaglioProdotti: [{ ean: ['1111111111116'], foto: fotoInsight(FOTO_ALTRO) }, { ean: [EAN], nome: 'Pasta', foto: null }],
    datiDellEan: DATI_VARIANTE,
  },
  {
    id: `${id}-b1`, pagina: 1, geometria: { x: 0.1, y: 0.1, w: 0.3, h: 0.2 }, dettaglioProdotti: [{ ean: [EAN], nome: 'Pasta', foto: fotoInsight(FOTO_EAN) }],
    datiDellEan: DATI_PILOTA,
  },
]] as const)));
const pdf = vi.fn(async (ids: readonly string[]) => new Map(ids.map(id => [id.toLowerCase(), { idOlimpo: PDF, pagine: 4 }] as const)));
const miniatura = vi.fn(async (guid: string) => `data:image/webp;base64,${Buffer.from(`foto-${guid.slice(0, 1)}`).toString('base64')}`);
const ritaglio = vi.fn(async (r: RichiestaRitaglio) => `data:image/jpeg;base64,${Buffer.from(`box-${r.pagina}`).toString('base64')}`);
const sorgenti: SorgentiDati = {
  volantini: { conEan, fotoDellEan, pdf },
  insight: { boxConEan },
  immagini: { miniatura, ritaglio },
  codiceIniziativa: nome => nome.split('_')[0],
};

const ORIGINE = 'https://fidelity.test';
/** Gli elementi si leggono solo per date: tutto il 2026, nell'indirizzo come le manda chi chiama. */
const DATE = { valida_dal: '2026-01-01', valida_al: '2026-12-31' };
const richiesta = {
  campi: ['id', { campo: 'codice', come: 'nome' }, { campo: 'periodo.dal', come: 'dal' }],
  calcolati: [{ come: 'dal_it', funzione: 'data', argomenti: [{ campo: 'periodo.dal' }] }],
  ordina_per: 'nome',
  ordine: 'desc',
};

describeConDatabase('API per GDO', () => {
  usaDatabase();
  let fonte: FonteDiProva;
  let servizio: ApiGdoService;
  let conad: ApiGdoService;

  beforeEach(async () => {
    await svuotaTabelle('api_gdo_chiavi', 'statistiche_api');
    conEan.mockClear();
    boxConEan.mockClear();
    fotoDellEan.mockClear();
    pdf.mockClear();
    miniatura.mockClear();
    ritaglio.mockClear();
    fonte = creaFonte();
    const catalogo = catalogoDi(datiDiProva(fonte));
    servizio = new ApiGdoService(sorgenti, () => catalogo);
    conad = new ApiGdoService(sorgenti, () => catalogoDi(DATI_API_CONADCNO));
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
    const esito = await servizio.eseguiDato(autenticato.idGdo, 'elementi', richiesta, DATE, ORIGINE);

    expect(autenticato.idGdo).toBe(idGdo);
    expect(esito.dati).toEqual([
      { id: 'e2', nome: 'Secondo', dal: '2026-12-01', dal_it: '01/12/2026' },
      { id: 'e1', nome: 'Primo', dal: '2026-11-01', dal_it: '01/11/2026' },
    ]);
    expect(JSON.stringify(esito)).not.toContain('non esce');
    expect(esito.aggiornato_il).toEqual(expect.any(String));
    expect(esito.validita).toMatchObject({ dal: '2026-01-01', al: '2026-12-31' });
  });

  it('gli indirizzi escono completi, non relativi: campi url, elenchi di url, voci e oggetti, anche rinominati', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const esito = await servizio.eseguiDato(idGdo, 'elementi', { campi: [{ campo: 'anteprima', come: 'copertina' }, 'id', 'foto', 'allegati', 'riepilogo'] }, DATE, ORIGINE);

    // Prima la validità che comincia più tardi: e2 (dicembre), poi e1 (novembre)
    expect(esito.dati.map(r => r.id)).toEqual(['e2', 'e1']);
    const [e2, e1] = esito.dati;
    expect(e1.copertina).toBe(`${ORIGINE}/olimpo/materiali/getThumbnailMaterialePdfs?id=d9d9`);
    expect(e1.foto).toEqual([`${ORIGINE}/olimpo/foto/a`, 'https://altro.test/b.jpg']);
    expect(e1.allegati).toEqual([{ nome: 'a', indirizzo: `${ORIGINE}/olimpo/a` }]);
    expect((e1.riepilogo as Riga).voci).toEqual([{ codice: 'x', logo: `${ORIGINE}/olimpo/logo` }]);
    // Una riga senza anteprima resta vuota
    expect(e2.copertina).toBeNull();
    expect(e2.riepilogo).toBeNull();
  });

  it('un oggetto chiesto intero esce annidato con tutti i suoi campi, anche dove la sorgente non lo ha', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const esito = await servizio.eseguiDato(idGdo, 'elementi', { campi: ['id', 'gruppo'] }, DATE, ORIGINE);

    expect(esito.dati).toEqual([
      { id: 'e2', gruppo: { id: null, nome: null } },
      { id: 'e1', gruppo: { id: 'g1', nome: 'Gruppo uno' } },
    ]);
  });

  it('senza campi escono quelli del catalogo tranne quelli a richiesta; i parametri arrivano al dato da corpo e indirizzo', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const esito = await servizio.eseguiDato(idGdo, 'elementi', { parametri: { cerca: 'pri' } }, DATE, ORIGINE);

    expect(esito.dati.map(r => r.id)).toEqual(['e1']);
    expect(esito.dati[0].gruppo).toEqual({ id: 'g1', nome: 'Gruppo uno' });
    expect(esito.dati[0]).not.toHaveProperty('segreto');
    // Dopo i campi del catalogo, quelli dell'installazione in snake_case; codice resta quello del dato
    expect(esito.dati[0].codice).toBe('Primo');
    expect(Object.keys(esito.dati[0]).at(-1)).toBe('codice_pdv');
    expect(esito.dati[0].codice_pdv).toBe('29');
    expect(esito.dati[0]).not.toHaveProperty('installazione');
    expect(fonte.elementi).toHaveBeenCalledWith(idGdo, 'pri');
  });

  it('un nome non elencato si chiede come campo dell\'installazione: esce solo se la riga lo dichiara, mai un\'altra chiave della sorgente', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const esito = await servizio.eseguiDato(idGdo, 'elementi', { campi: ['id', 'codice_pdv', 'segreto', 'installazione'] }, DATE, ORIGINE);

    expect(esito.dati).toEqual([
      { id: 'e2', codice_pdv: null, segreto: null, installazione: null },
      { id: 'e1', codice_pdv: '29', segreto: null, installazione: null },
    ]);
    expect(JSON.stringify(esito)).not.toContain('non esce');
  });

  it('senza date un dato con validità risponde 400 PARAMETRO_MANCANTE; periodo e anno sono sconosciuti', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    await expect(servizio.eseguiDato(idGdo, 'elementi', {}, {}, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } });
    await expect(servizio.eseguiDato(idGdo, 'elementi', {}, { valida_al: 'oggi' }, ORIGINE)).resolves.toMatchObject({ dati: expect.any(Array) });
    await expect(servizio.eseguiDato(idGdo, 'elementi', {}, { ...DATE, periodo: 'attivi' }, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'periodo' } });
    await expect(servizio.eseguiDato(idGdo, 'elementi', {}, { ...DATE, anno: '2026' }, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: { codice: 'PARAMETRO_SCONOSCIUTO', parametro: 'anno' } });
    expect(fonte.elementi).toHaveBeenCalledTimes(1);
  });

  it('una richiesta sbagliata dà 400 che dice cosa: parametro, campo, obbligatorio', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    await expect(servizio.eseguiDato(idGdo, 'elementi', { parametri: { boh: 1 } }, DATE, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining('boh') });
    // Su un dato senza campi dell'installazione: su elementi un nome non elencato è uno di loro, e vale null
    await expect(servizio.eseguiDato(idGdo, 'dettagli', { parametri: { id_elemento: 'e1' }, campi: ['segreto'] }, {}, ORIGINE)).rejects.toMatchObject({ httpStatus: 400 });
    await expect(servizio.eseguiDato(idGdo, 'dettagli', {}, {}, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining('id_elemento') });
  });

  it('le righe di un elemento si leggono per la GDO della chiave; un elemento che non c\'è è un 404', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');

    const esito = await servizio.eseguiDato(idGdo, 'dettagli', { parametri: { id_elemento: 'e1' }, campi: ['id', 'pagina'] }, {}, ORIGINE);

    expect(esito.dati).toEqual([{ id: 'e1-d1', pagina: 1 }, { id: 'e1-d2', pagina: 2 }]);
    expect(fonte.dettagli).toHaveBeenCalledWith(idGdo, 'e1');
    await expect(servizio.eseguiDato(idGdo, 'dettagli', { parametri: { id_elemento: 'altro' } }, {}, ORIGINE)).rejects.toMatchObject({ httpStatus: 404 });
  });

  describe('campi calcolati dopo la pagina', () => {
    it('si calcolano solo per le righe della pagina restituita, e solo se chiesti', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const prima = await servizio.eseguiDato(idGdo, 'costosi', { campi: ['id', 'immagine'], righe_per_pagina: 2 }, {}, ORIGINE);
      expect(prima.dati.map(r => r.id)).toEqual(['c1', 'c2']);
      expect(prima.dati[0].immagine).toBe(`data:image/jpeg;base64,${Buffer.from('c1').toString('base64')}`);
      expect(fonte.immagine.mock.calls.map(([id]) => id)).toEqual(['c1', 'c2']);

      fonte.immagine.mockClear();
      const seconda = await servizio.eseguiDato(idGdo, 'costosi', { campi: ['id', 'immagine'], righe_per_pagina: 2, pagina: 2 }, {}, ORIGINE);
      expect(seconda.dati.map(r => r.id)).toEqual(['c3']);
      expect(fonte.immagine.mock.calls.map(([id]) => id)).toEqual(['c3']);

      fonte.immagine.mockClear();
      expect((await servizio.eseguiDato(idGdo, 'costosi', { campi: ['id'] }, {}, ORIGINE)).dati).toEqual([{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }]);
      expect(fonte.immagine).not.toHaveBeenCalled();
    });

    it('i calcolati vedono il valore aggiunto; non si ordina per un campo dopo la pagina', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const esito = await servizio.eseguiDato(idGdo, 'costosi', {
        campi: ['id'], calcolati: [{ come: 'immagine_maiuscola', funzione: 'maiuscolo', argomenti: [{ campo: 'immagine' }] }], righe_per_pagina: 1,
      }, {}, ORIGINE);
      expect(esito.dati).toEqual([{ id: 'c1', immagine_maiuscola: `data:image/jpeg;base64,${Buffer.from('c1').toString('base64')}`.toUpperCase() }]);

      await expect(servizio.eseguiDato(idGdo, 'costosi', { campi: ['id', 'immagine'], ordina_per: 'immagine' }, {}, ORIGINE))
        .rejects.toMatchObject({ httpStatus: 400, details: expect.objectContaining({ codice: 'CAMPO_NON_VALIDO', parametro: 'ordina_per' }) });
    });

    it('valgono anche in un dato collegato', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const esito = await servizio.eseguiDato(idGdo, 'elementi', { campi: ['id'], incorpora: [{ dato: 'costosi', campi: ['id', 'immagine'] }] }, DATE, ORIGINE);

      expect((esito.dati[0].costosi as Riga[]).map(r => r.immagine)).toEqual(['c1', 'c2', 'c3'].map(id => `data:image/jpeg;base64,${Buffer.from(id).toString('base64')}`));
      expect(fonte.immagine).toHaveBeenCalledTimes(6);
    });
  });

  describe('chiamata composita', () => {
    const composita = {
      campi: ['id', 'codice'],
      ordina_per: 'codice',
      incorpora: [{ dato: 'dettagli', come: 'righe', parametri: { id_elemento: '{id}' }, campi: ['id', { campo: 'pagina', come: 'pag' }] }],
    };

    it('ogni elemento porta le sue righe in un solo passaggio, con i parametri presi dalla sua riga', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const esito = await servizio.eseguiDato(idGdo, 'elementi', composita, DATE, ORIGINE);

      expect(esito.dati).toEqual([
        { id: 'e1', codice: 'Primo', righe: [{ id: 'e1-d1', pag: 1 }, { id: 'e1-d2', pag: 2 }] },
        { id: 'e2', codice: 'Secondo', righe: [{ id: 'e2-d1', pag: 1 }, { id: 'e2-d2', pag: 2 }] },
      ]);
      expect(fonte.dettagli).toHaveBeenCalledTimes(2);
      expect(fonte.dettagli).toHaveBeenCalledWith(idGdo, 'e1');
    });

    it('legge i dati collegati solo per le righe della pagina chiesta', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const esito = await servizio.eseguiDato(idGdo, 'elementi', { ...composita, righe_per_pagina: 1, pagina: 2 }, DATE, ORIGINE);

      expect(esito.dati.map(r => r.id)).toEqual(['e2']);
      expect(fonte.dettagli).toHaveBeenCalledTimes(1);
      expect(fonte.dettagli).toHaveBeenCalledWith(idGdo, 'e2');
    });

    it('il parametro si prende dal dato grezzo anche se il campo non esce; uno dà un oggetto, o null senza il valore', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      const esito = await servizio.eseguiDato(idGdo, 'elementi', {
        campi: ['codice'],
        incorpora: [
          { dato: 'scheda', come: 'scheda', uno: true, parametri: { id_elemento: '{id}' } },
          { dato: 'scheda', come: 'del_gruppo', uno: true, parametri: { id_elemento: '{gruppo.id}' } },
        ],
      }, DATE, ORIGINE);

      expect(esito.dati).toEqual([
        { codice: 'Secondo', scheda: { id: 'e2', righe: 2 }, del_gruppo: null },
        { codice: 'Primo', scheda: { id: 'e1', righe: 2 }, del_gruppo: null },
      ]);
      // Il gruppo g1 non è un elemento: la sua scheda non c'è; e2 non ha il gruppo e la scheda non si legge nemmeno
      expect(fonte.dettagli.mock.calls.map(([, id]) => id).sort()).toEqual(['e1', 'e2', 'g1']);
    });

    it('un dato collegato con validità senza date si rifiuta; con le date della riga vuote resta vuoto senza leggerlo', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      await expect(servizio.eseguiDato(idGdo, 'elementi', { incorpora: [{ dato: 'eventi', parametri: { luogo: 'l1' } }] }, DATE, ORIGINE))
        .rejects.toMatchObject({ httpStatus: 400, details: { codice: 'PARAMETRO_MANCANTE', parametro: 'valida_dal' } });

      // e1 non ha la fine del periodo: niente da leggere; e2 sì
      const esito = await servizio.eseguiDato(idGdo, 'elementi', {
        campi: ['id'], incorpora: [{ dato: 'eventi', come: 'eventi', campi: ['id'], parametri: { luogo: 'l1', valida_al: '{periodo.al}' } }],
      }, DATE, ORIGINE);

      expect(esito.dati).toEqual([{ id: 'e2', eventi: [{ id: 'v2' }, { id: 'v1' }] }, { id: 'e1', eventi: [] }]);
      expect(fonte.eventi).toHaveBeenCalledTimes(1);
    });

    it('un errore nel dato collegato è un 400 di tutta la chiamata che dice quale', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');

      await expect(servizio.eseguiDato(idGdo, 'elementi', { incorpora: [{ dato: 'dettagli', parametri: { id_elemento: '{id}' }, campi: ['x;y'] }] }, DATE, ORIGINE))
        .rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining('incorpora[0]') });
      await expect(servizio.eseguiDato(idGdo, 'elementi', { incorpora: [{ dato: 'eventi', parametri: { luogo: 'l1', valida_dal: 'boh' } }] }, DATE, ORIGINE))
        .rejects.toMatchObject({ httpStatus: 400, message: expect.stringContaining('incorpora[0] (eventi)') });
      expect(fonte.dettagli).not.toHaveBeenCalled();
    });

    it('con i dati collegati le righe per pagina sono al massimo 50', async () => {
      const { idGdo } = await gdoConChiave('gdo-uno');
      await expect(servizio.eseguiDato(idGdo, 'elementi', { ...composita, righe_per_pagina: 51 }, DATE, ORIGINE)).rejects.toMatchObject({ httpStatus: 400 });
    });
  });

  it('il dato è sempre quello di adesso: ogni chiamata legge', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    await servizio.eseguiDato(idGdo, 'elementi', {}, DATE, ORIGINE);
    await servizio.eseguiDato(idGdo, 'elementi', {}, DATE, ORIGINE);
    expect(fonte.elementi).toHaveBeenCalledTimes(2);
  });

  it('un dato fuori catalogo non si trova', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    await expect(servizio.eseguiDato(idGdo, 'non_esiste', {}, {}, ORIGINE)).rejects.toMatchObject({ httpStatus: 404 });
  });

  it('il catalogo ha i dati dell\'installazione e non porta la lettura', () => {
    const dati = servizio.catalogo();
    expect(dati.map(d => d.codice)).toEqual(['elementi', 'dettagli', 'scheda', 'eventi', 'costosi']);
    expect(dati[0]).not.toHaveProperty('leggi');
    expect(dati.find(d => d.codice === 'costosi')).not.toHaveProperty('completaPagina');
    expect(servizio.datiDelCatalogo().map(d => d.codice)).toEqual(dati.map(d => d.codice));
  });

  it('un\'installazione che non dichiara dati ha il catalogo vuoto: nessun dato si chiama né si ammette in una chiave', async () => {
    const vuoto = new ApiGdoService(sorgenti, () => catalogoDi(undefined));
    const idGdo = await nuovaGdo('gdo-senza-dati');

    expect(vuoto.catalogo()).toEqual([]);
    await expect(vuoto.eseguiDato(idGdo, 'storia_referenza', {}, { ean: EAN }, ORIGINE)).rejects.toMatchObject({ httpStatus: 404 });
    await expect(vuoto.generaChiave(idGdo, { dati_ammessi: ['storia_referenza'] })).rejects.toMatchObject({ httpStatus: 400 });
    await expect(vuoto.generaChiave(idGdo, 'Sito')).resolves.toMatchObject({ chiave: expect.any(String) });
    expect(conEan).not.toHaveBeenCalled();
  });

  describe('storia di una referenza (Conad CNO)', () => {
    it('ogni box con l\'EAN, il ritaglio del box e la foto della referenza con l\'indirizzo completo e piccoli della sola pagina restituita', async () => {
      const { idGdo } = await gdoConChiave('gdo-conad');
      const campi = ['id', 'pilota', 'pagina', 'immagine', 'immagine_base64', 'foto_referenza', 'foto_referenza_base64'];

      const esito = await conad.eseguiDato(idGdo, 'storia_referenza', { campi, righe_per_pagina: 1 }, { ean: EAN }, ORIGINE);

      expect(esito).toMatchObject({ totale: 2, totale_pagine: 2 });
      expect(esito.dati).toEqual([{
        id: 'k1-b1', pilota: true, pagina: 1,
        immagine: ritaglioUrl(1, '0.1,0.1,0.3,0.2'),
        immagine_base64: `data:image/jpeg;base64,${Buffer.from('box-1').toString('base64')}`,
        foto_referenza: `${ORIGINE}${fotoInsight(FOTO_EAN)}`,
        foto_referenza_base64: `data:image/webp;base64,${Buffer.from('foto-1').toString('base64')}`,
      }]);
      expect(conEan).toHaveBeenCalledWith(idGdo, EAN, { dal: null, al: null });
      expect(pdf).toHaveBeenCalledWith(['k1']);
      expect(miniatura).toHaveBeenCalledTimes(1);
      expect(miniatura).toHaveBeenCalledWith(FOTO_EAN);
      expect(ritaglio).toHaveBeenCalledTimes(1);
      expect(ritaglio).toHaveBeenCalledWith({ idPdf: PDF, pagina: 1, riquadro: { x: 0.1, y: 0.1, w: 0.3, h: 0.2 }, proporzione: null });

      // Il secondo box: il ritaglio è quello del suo box, con il prodotto davanti; la variante senza foto sua prende
      // quella dello stesso EAN da un altro volantino, mai quella del prodotto davanti
      const seconda = await conad.eseguiDato(idGdo, 'storia_referenza', { campi, righe_per_pagina: 1, cursore: esito.prossimo_cursore }, { ean: EAN }, ORIGINE);
      expect(seconda.dati).toEqual([{
        id: 'k1-b2', pilota: false, pagina: 2,
        immagine: ritaglioUrl(2, '0.5,0.5,0.2,0.2'),
        immagine_base64: `data:image/jpeg;base64,${Buffer.from('box-2').toString('base64')}`,
        foto_referenza: `${ORIGINE}${fotoInsight(FOTO_ALTROVE)}`,
        foto_referenza_base64: `data:image/webp;base64,${Buffer.from('foto-3').toString('base64')}`,
      }]);
      expect(seconda.prossimo_cursore).toBeNull();
      expect(fotoDellEan).toHaveBeenCalledWith(idGdo, EAN);
      expect(miniatura).not.toHaveBeenCalledWith(FOTO_ALTRO);
    });

    it('senza nessuna foto dell\'EAN foto_referenza e foto_referenza_base64 sono null; il ritaglio del box resta', async () => {
      const { idGdo } = await gdoConChiave('gdo-conad');
      fotoDellEan.mockResolvedValueOnce(null);

      const esito = await conad.eseguiDato(idGdo, 'storia_referenza', { campi: ['id', 'immagine', 'foto_referenza', 'foto_referenza_base64'] }, { ean: EAN }, ORIGINE);

      expect(esito.dati).toEqual([
        { id: 'k1-b1', immagine: ritaglioUrl(1, '0.1,0.1,0.3,0.2'), foto_referenza: `${ORIGINE}${fotoInsight(FOTO_EAN)}`, foto_referenza_base64: `data:image/webp;base64,${Buffer.from('foto-1').toString('base64')}` },
        { id: 'k1-b2', immagine: ritaglioUrl(2, '0.5,0.5,0.2,0.2'), foto_referenza: null, foto_referenza_base64: null },
      ]);
      expect(miniatura).toHaveBeenCalledTimes(1);
      // Il ritaglio piccolo non è chiesto: Olimpo non si chiama
      expect(ritaglio).not.toHaveBeenCalled();
    });

    it('senza il PDF del volantino immagine e immagine_base64 sono null e Olimpo non si chiama per il ritaglio', async () => {
      const { idGdo } = await gdoConChiave('gdo-conad');
      pdf.mockResolvedValueOnce(new Map());

      const esito = await conad.eseguiDato(idGdo, 'storia_referenza', { campi: ['id', 'immagine', 'immagine_base64', 'foto_referenza'] }, { ean: EAN }, ORIGINE);

      expect(esito.dati).toEqual([
        { id: 'k1-b1', immagine: null, immagine_base64: null, foto_referenza: `${ORIGINE}${fotoInsight(FOTO_EAN)}` },
        { id: 'k1-b2', immagine: null, immagine_base64: null, foto_referenza: `${ORIGINE}${fotoInsight(FOTO_ALTROVE)}` },
      ]);
      expect(ritaglio).not.toHaveBeenCalled();
    });

    it('senza la miniatura fra i campi non si chiede niente a Olimpo; le date arrivano alla lettura', async () => {
      const { idGdo } = await gdoConChiave('gdo-conad');

      const esito = await conad.eseguiDato(idGdo, 'storia_referenza', { campi: ['id', 'promozione.codice_iniziativa', 'volantino.nome'] }, { ean: EAN, dal: '2026-01-01', al: '2026-12-31' }, ORIGINE);

      expect(esito.dati).toEqual([
        { id: 'k1-b1', promozione: { codice_iniziativa: 'P2620' }, volantino: { nome: 'Superstore Toscana' } },
        { id: 'k1-b2', promozione: { codice_iniziativa: 'P2620' }, volantino: { nome: 'Superstore Toscana' } },
      ]);
      expect(conEan).toHaveBeenCalledWith(idGdo, EAN, { dal: '2026-01-01', al: '2026-12-31' });
      expect(miniatura).not.toHaveBeenCalled();
      expect(ritaglio).not.toHaveBeenCalled();
    });

    it('senza il parametro campi ogni riga ha al primo livello, dopo i suoi campi, quelli dell\'installazione della referenza con l\'EAN, in snake_case', async () => {
      const { idGdo } = await gdoConChiave('gdo-conad');

      const esito = await conad.eseguiDato(idGdo, 'storia_referenza', {}, { ean: EAN }, ORIGINE);

      expect(esito.dati.map(r => [r.id, r.pilota])).toEqual([['k1-b1', true], ['k1-b2', false]]);
      expect(esito.dati[0]).toMatchObject(LIBERI_PILOTA);
      expect(esito.dati[1]).toMatchObject(LIBERI_VARIANTE);
      expect(Object.keys(esito.dati[0]).slice(-Object.keys(LIBERI_PILOTA).length)).toEqual(Object.keys(LIBERI_PILOTA));
      // codice_referenza resta il campo del dato (qui i prodotti non hanno codice), non quello dell'installazione;
      // niente oggetto dati_installazione né nomi originali
      expect(esito.dati.map(r => r.codice_referenza)).toEqual([null, null]);
      expect(esito.dati[0]).not.toHaveProperty('dati_installazione');
      expect(esito.dati[0]).not.toHaveProperty('combinazioneAssegnata');
      // In JSON escono tutti, anche quelli vuoti o null
      expect(JSON.parse(JSON.stringify(esito.dati[0]))).toMatchObject(LIBERI_PILOTA);
    });

    it('un campo dell\'installazione si chiede con il suo nome ed esce al primo livello; uno che la referenza non ha vale null', async () => {
      const { idGdo } = await gdoConChiave('gdo-conad');

      const esito = await conad.eseguiDato(idGdo, 'storia_referenza', { campi: ['id', 'ean_referenza', 'combinazione_assegnata', 'mastro'] }, { ean: EAN }, ORIGINE);

      expect(esito.dati).toEqual([
        { id: 'k1-b1', ean_referenza: EAN, combinazione_assegnata: 'TP_MM_KgL', mastro: 'Og-OFFERTE generiche' },
        { id: 'k1-b2', ean_referenza: EAN, combinazione_assegnata: 'TP_MM', mastro: null },
      ]);
    });

    it('senza campi si ordina per un campo dell\'installazione; un calcolato lo usa, e con lo stesso nome prende il suo posto', async () => {
      const { idGdo } = await gdoConChiave('gdo-conad');

      const esito = await conad.eseguiDato(idGdo, 'storia_referenza', {
        ordina_per: 'descrizione_uno', ordine: 'desc',
        calcolati: [{ come: 'sezione', funzione: 'maiuscolo', argomenti: [{ campo: 'descrizione_uno' }] }],
      }, { ean: EAN }, ORIGINE);

      expect(esito.dati.map(r => [r.id, r.sezione])).toEqual([['k1-b2', 'PASTA INTEGRALE'], ['k1-b1', 'PASTA DI SEMOLA']]);
    });

    it('l\'EAN manca o non è valido: 400 sul parametro ean; la miniatura non serve a ordinare', async () => {
      const { idGdo } = await gdoConChiave('gdo-conad');

      await expect(conad.eseguiDato(idGdo, 'storia_referenza', {}, {}, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: expect.objectContaining({ parametro: 'ean' }) });
      await expect(conad.eseguiDato(idGdo, 'storia_referenza', {}, { ean: 'abc' }, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: { codice: 'PARAMETRO_NON_VALIDO', parametro: 'ean' } });
      await expect(conad.eseguiDato(idGdo, 'storia_referenza', { ordina_per: 'immagine_base64' }, { ean: EAN }, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: expect.objectContaining({ parametro: 'ordina_per' }) });
      await expect(conad.eseguiDato(idGdo, 'storia_referenza', { ordina_per: 'foto_referenza_base64' }, { ean: EAN }, ORIGINE)).rejects.toMatchObject({ httpStatus: 400, details: expect.objectContaining({ parametro: 'ordina_per' }) });
      expect(conEan).not.toHaveBeenCalled();
    });

    it('una chiave di prova legge dati d\'esempio, mai quelli veri, anche il ritaglio, la foto e le loro immagini piccole', async () => {
      const { idGdo } = await gdoConChiave('gdo-conad');

      const esito = await conad.eseguiDato(idGdo, 'storia_referenza', {
        campi: ['volantino.nome', 'prezzo', 'immagine', 'immagine_base64', 'foto_referenza', 'foto_referenza_base64'],
      }, { ean: EAN_DI_PROVA }, ORIGINE, { prova: true });

      expect(esito.dati).toHaveLength(3);
      expect(JSON.stringify(esito.dati)).toContain('(esempio)');
      expect(esito.dati.every(r => typeof r.immagine === 'string' && r.immagine.startsWith(`${ORIGINE}/olimpo/materiali/getThumbnailMaterialePdfs?id=prova-pdf-`))).toBe(true);
      expect(esito.dati.every(r => typeof r.immagine_base64 === 'string' && r.immagine_base64.startsWith('data:image/jpeg;base64,'))).toBe(true);
      expect(esito.dati.every(r => r.foto_referenza === `${ORIGINE}/olimpo/foto/getThumbNailOnDemand?guidId=prova-foto-1&performante=true`)).toBe(true);
      expect(esito.dati.every(r => typeof r.foto_referenza_base64 === 'string' && r.foto_referenza_base64.startsWith('data:image/webp;base64,'))).toBe(true);
      // Anche i campi dell'installazione sono d'esempio
      const completa = await conad.eseguiDato(idGdo, 'storia_referenza', { campi: ['ean_referenza', 'combinazione_assegnata'] }, { ean: EAN_DI_PROVA }, ORIGINE, { prova: true });
      expect(completa.dati.every(r => r.ean_referenza === EAN_DI_PROVA && typeof r.combinazione_assegnata === 'string')).toBe(true);
      expect(conEan).not.toHaveBeenCalled();
      expect(boxConEan).not.toHaveBeenCalled();
      expect(fotoDellEan).not.toHaveBeenCalled();
      expect(pdf).not.toHaveBeenCalled();
      expect(miniatura).not.toHaveBeenCalled();
      expect(ritaglio).not.toHaveBeenCalled();
      expect((await conad.eseguiDato(idGdo, 'storia_referenza', {}, { ean: EAN }, ORIGINE, { prova: true })).dati).toEqual([]);
    });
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
    const nuova = await servizio.generaChiave(idGdo, { etichetta: 'Sito', scadenza_giorni: 30, dati_ammessi: ['elementi'], ip_ammessi: ['203.0.113.10'], limite_minuto: 50, prova: true });

    const riconosciuta = await servizio.autenticaChiave(nuova.chiave);
    expect(riconosciuta).toMatchObject({ datiAmmessi: ['elementi'], ipAmmessi: ['203.0.113.10'], limiteMinuto: 50, prova: true, idGdo });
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

  it('il cursore porta alla pagina dopo, vale solo per la stessa richiesta e finisce con null', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    const base = { campi: ['id'], righe_per_pagina: 1 };

    // Dalla validità che comincia più tardi: e2 (1 dicembre) prima di e1 (1 novembre)
    const prima = await servizio.eseguiDato(idGdo, 'elementi', base, DATE, ORIGINE);
    expect(prima.dati.map(r => r.id)).toEqual(['e2']);
    expect(prima.prossimo_cursore).toEqual(expect.any(String));

    const seconda = await servizio.eseguiDato(idGdo, 'elementi', { ...base, cursore: prima.prossimo_cursore }, DATE, ORIGINE);
    expect(seconda.dati.map(r => r.id)).toEqual(['e1']);
    expect(seconda.prossimo_cursore).toBeNull();

    await expect(servizio.eseguiDato(idGdo, 'elementi', { campi: ['id', 'codice'], righe_per_pagina: 1, cursore: prima.prossimo_cursore }, DATE, ORIGINE))
      .rejects.toMatchObject({ httpStatus: 400, codice: 'CURSORE_NON_VALIDO' });
    await expect(servizio.eseguiDato(idGdo, 'elementi', { ...base, cursore: prima.prossimo_cursore, pagina: 2 }, DATE, ORIGINE)).rejects.toMatchObject({ httpStatus: 400 });
    // Un cursore di un'altra GDO non vale
    const altra = await nuovaGdo('gdo-due');
    await expect(servizio.eseguiDato(altra, 'elementi', { ...base, cursore: prima.prossimo_cursore }, DATE, ORIGINE)).rejects.toMatchObject({ codice: 'CURSORE_NON_VALIDO' });
  });

  it('una chiamata composita troppo costosa supera il budget: 422 che dice cosa ridurre', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    const tanti = Array.from({ length: 31 }, (_, i) => ({ id: `e${i}`, codice: `E${i}`, periodo: { dal: '2026-11-01', al: null } }));
    fonte.elementi.mockResolvedValueOnce(tanti);

    await expect(servizio.eseguiDato(idGdo, 'elementi', {
      righe_per_pagina: 31,
      incorpora: [{ dato: 'dettagli', parametri: { id_elemento: '{id}' } }, { dato: 'scheda', parametri: { id_elemento: '{id}' } }],
    }, DATE, ORIGINE)).rejects.toMatchObject({ httpStatus: 422, codice: 'BUDGET_SUPERATO', parametro: 'righe_per_pagina' });
    expect(fonte.dettagli).not.toHaveBeenCalled();
  });

  it('il quadro d\'uso di una chiave conta richieste, errori, limitate e tempi dalle statistiche', async () => {
    const { idGdo } = await gdoConChiave('gdo-uno');
    const [chiave] = await servizio.elencaChiavi(idGdo);
    const riga = (codice: number, ms: number, endpoint = '/api/v1/q/storia_referenza', quando = new Date()) => ({
      endpoint, metodo: 'GET', codice_risposta: codice, tempo_risposta_ms: ms, dimensione_risposta_bytes: 10, ip_richiedente: '1.1.1.1',
      ruolo_utente: `gdo:${idGdo}`, api_key_utilizzata: `${chiave.prefisso}...`, parametri_richiesta: '{}', timestamp_richiesta: quando, timestamp_risposta: quando,
    });
    const vecchia = new Date(Date.now() - 3 * 86_400_000);
    const altraChiave = { ...riga(200, 5), api_key_utilizzata: 'fid_altra0000...' };
    await StatisticheApi.bulkCreate([riga(200, 100), riga(200, 200), riga(400, 50), riga(429, 1), riga(200, 300, '/api/v1/q/altro_dato'), riga(200, 400, '/api/v1/q/storia_referenza', vecchia), altraChiave] as never);

    const uso = await servizio.usoChiave(idGdo, chiave.id_chiave);

    expect(uso).toMatchObject({ ultime_24h: 5, ultimi_7g: 6, errori: 1, limitate: 1 });
    expect(uso.percentuale_errori).toBeCloseTo(16.7, 1);
    expect(uso.mediana_ms).toBeGreaterThan(0);
    expect(uso.p95_ms).toBeGreaterThanOrEqual(uso.mediana_ms!);
    expect(uso.dati_piu_chiamati[0]).toEqual({ dato: 'storia_referenza', richieste: 5 });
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
