import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportStorico } from '../../../../lib/types';
import { ConadcnoAgenziaLib } from '../../agenzia_lib/conadcno/index.js';
import type { IConfigService } from '../../interfaces/IConfigService';
import type { IUserService } from '../../interfaces/IUserService';
import { TipiDiExport } from '../../models';
import { FilesRuntime } from '../../models/files_runtime';
import { ReferenzeGruppo } from '../../models/referenze_gruppo';
import { type KitInsight, kitNeiAmbito, kitNellAmbito, pdfDelKit, righeDeiBoxConEan, righeDelKit } from '../../repositories/InsightVolantinoRepository';
import type { RepartoSalvato } from '../../utils/repartiGdo';
import { VolantinoService } from '../VolantinoService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../repositories/InsightVolantinoRepository', () => ({
  kitNellAmbito: vi.fn(),
  kitNeiAmbito: vi.fn(),
  pdfDelKit: vi.fn(),
  righeDelKit: vi.fn(),
  righeDeiBoxConEan: vi.fn(),
  versioniRigheDeiKit: vi.fn(async () => new Map()),
}));

// La storia di una referenza delle API per GDO (spec api-per-gdo, "Storia di una referenza per EAN") legge solo i
// box con l'EAN, dalle loro righe: i box devono essere quelli che la pagina degli insight mostra per lo stesso kit.

type Riga = Record<string, unknown>;
const EAN = '8001234567890';
const ALTRO = '8000000000024';
const ID_KIT = '6f1c1d0e-1111-4111-8111-111111111111';

const CONFIG = {
  dataMapping: {
    referenzaFields: {
      codiceReferenza: ['data_fields.codice_referenza', 'data_fields.Referenza.Codice'],
      eanReferenza: ['data_fields.ean_referenza', 'data_fields.Referenza.Ean'],
      descrizione: ['data_fields.descrizione_uno', 'data_fields.Descrizioni.Descrizione1'],
      reparto: 'data_fields.reparto',
      descrizioneReparto: 'data_fields.descrizione_reparto',
      meccanica: ['meccanica', 'data_fields.meccanica'],
      prezzo: ['data_fields.prezzo', 'data_fields.prezzo_offerta'],
      prezzoAnziche: 'data_fields.prezzo_anziche',
      foto: 'foto',
    },
    reparti: [
      { codice: '01', descrizione: 'DROGHERIA ALIMENTARE' },
      { codice: '24', descrizione: 'DEPERIBILI LIBERO SERVIZIO' },
    ],
  },
  reparti: { groupBy: { field: 'reparto', descriptionField: 'descrizioneReparto' } },
  meccaniche: { groupBy: { field: 'meccanica' } },
};

const STORICO: ImportStorico = {
  importatoIl: '2026-11-06T10:00:00.000Z',
  nomeFile: 'volantino.json',
  nonImpaginate: [],
  lasciapassareNonImpaginate: false,
  fuoriListino: [{ codiceBox: 'B3' }],
  fuoriListinoIgnorati: 0,
};

const riga = (id: string, dati: Riga): Riga => ({
  id, compiled_fields: [], data_fields: {}, foto: [], foto_extra: [], meccanica: '', codice_box: id, group_elements: [],
  pag: 1, x: 10, y: 10, w: 50, h: 50, w_page: 210, h_page: 287, perc_ingombro: 4, ...dati,
});

/**
 * Le righe di un kit nell'ordine di righeDelKit: un box di due righe con l'EAN nel gruppo della seconda (variante
 * senza foto dietro un'altra pilota), un box con più EAN nello stesso campo e una linea Conad, un box fuori listino
 * per lo storico, e box senza l'EAN (anche uno con lo stesso codice in un'altra pagina).
 */
const RIGHE: Riga[] = [
  riga('r1', {
    codice_box: 'B1', meccanica: 'TP_MM', foto: ['11111111-1111-4111-8111-111111111111'],
    data_fields: { codice_referenza: 'A1', ean_referenza: ALTRO, descrizione_uno: 'Pasta di semola', descrizione_due: 'CONAD', prezzo: '0,89', prezzo_anziche: '1,19', reparto: '1', descrizione_reparto: 'DROGHERIA ALIMENTARE' },
    foto_extra: [{ sigla: 'conad_logo', attiva: true }],
  }),
  riga('r2', {
    codice_box: 'B1',
    data_fields: { codice_referenza: 'A2', ean_referenza: '8000000000017', descrizione_uno: 'Pasta integrale', prezzo: '0,99', reparto: '1' },
    group_elements: [{ codice_referenza: 'A3', ean_referenza: EAN, descrizione_uno: 'Pasta di farro', prezzo: '1,09' }],
  }),
  riga('r3', {
    codice_box: 'B2', x: 120, meccanica: 'PERCENTO_FID_ALL', foto: ['22222222-2222-4222-8222-222222222222'],
    data_fields: { codice_referenza: 'A4', 'Referenza.Ean': `${ALTRO}_${EAN}`, descrizione_uno: 'Yogurt greco', prezzo: '1,49', reparto: '24', sconto: '30' },
    foto_extra: [{ sigla: 'conad_saporidintorni', attiva: true }, { sigla: 'dop', attiva: true }],
  }),
  riga('r4', { pag: 2, codice_box: 'B3', data_fields: { codice_referenza: 'A5', ean_referenza: EAN, descrizione_uno: 'Olio', prezzo: '5,99', reparto: '01' } }),
  riga('r5', { pag: 2, codice_box: 'B4', y: 200, data_fields: { codice_referenza: 'A6', ean_referenza: '8009999999999', descrizione_uno: 'Riso', reparto: '1' } }),
  riga('r6', { pag: 3, codice_box: 'B1', data_fields: { codice_referenza: 'A7', ean_referenza: '8009999999998', descrizione_uno: 'Farina', reparto: '1' } }),
];

const kit = (importStorico: ImportStorico | null): KitInsight => ({
  id: ID_KIT, titolo: 'SS TO VOL', idPromo: 'promo-1', nomePromo: 'P2620_KIT', idArea: 'area-1', idCanale: 'canale-1', area: 'Toscana', canale: 'Superstore',
  validitaDal: '2026-11-01', validitaAl: '2026-11-14', data: '2026-11-01', storico: importStorico !== null, importStorico, gdo: 'gdo-1',
});

/** Come la query: le righe dei box (stesso codice e pagina) che hanno l'EAN nei campi EAN o nel gruppo, in ordine. */
const righeDeiBox = (righe: Riga[], ean: string): Riga[] => {
  const conEan = (r: Riga) => JSON.stringify([r.data_fields, r.group_elements]).match(new RegExp(`(^|[^0-9])${ean}([^0-9]|$)`)) !== null;
  const box = new Set(righe.filter(conEan).map(r => `${r.codice_box}|${r.pag}`));
  return righe.filter(r => box.has(`${r.codice_box}|${r.pag}`));
};

const haEan = (box: Riga, ean: string) => (box.dettaglioProdotti as Riga[]).some(p => (p.ean as string[]).includes(ean));

/** Il box com'è negli insight: senza i campi dell'installazione, che solo boxConEan aggiunge. */
const comeNegliInsight = ({ datiDellEan: _dati, ...box }: Riga): Riga => box;

/** I data_fields della riga con quell'id e l'elemento del gruppo con quell'indice, come stanno nelle righe. */
const datiDi = (id: string): Riga => RIGHE.find(r => r.id === id)!.data_fields as Riga;
const elementoDi = (id: string, indice: number): Riga => (RIGHE.find(r => r.id === id)!.group_elements as Riga[])[indice];

function creaServizio(importStorico: ImportStorico | null, reparti: RepartoSalvato[] = []) {
  vi.spyOn(TipiDiExport, 'findOne').mockResolvedValue({ id_tipiexport: 'tipo-vol' } as never);
  vi.spyOn(FilesRuntime, 'findAll').mockResolvedValue([]);
  vi.spyOn(ReferenzeGruppo, 'findAll').mockResolvedValue([] as never);
  vi.mocked(kitNellAmbito).mockResolvedValue(kit(importStorico));
  vi.mocked(kitNeiAmbito).mockResolvedValue(new Map([[ID_KIT, kit(importStorico)]]));
  vi.mocked(righeDelKit).mockResolvedValue(RIGHE as never);
  vi.mocked(righeDeiBoxConEan).mockImplementation(async (_ids, ean) => new Map([[ID_KIT, righeDeiBox(RIGHE, ean)]]) as never);
  vi.mocked(pdfDelKit).mockResolvedValue(null);
  const configService = { getFlyerInsightsConfig: vi.fn(async () => CONFIG) } as unknown as IConfigService;
  const fonteReparti = { repartiSalvati: vi.fn(async () => reparti) };
  const agenzia = new ConadcnoAgenziaLib({} as IUserService);
  return { servizio: new VolantinoService(configService, fonteReparti, agenzia, null, null), configService, fonteReparti };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('VolantinoService.boxConEan', () => {
  it.each([
    ['un volantino di Istanta', null, []],
    ['un volantino dello storico, con un box fuori listino', STORICO, []],
    ['reparti con il nome per il marketing della GDO', null, [{ codice: '01', nomeDati: 'DROGHERIA ALIMENTARE', nomeMarketing: 'Dispensa', colore: '#123456' }]],
  ] as const)('%s: i box con l\'EAN sono quelli della pagina degli insight, per ogni EAN', async (_caso, importStorico, reparti) => {
    const { servizio } = creaServizio(importStorico, reparti as unknown as RepartoSalvato[]);

    const pagina = (await servizio.getFlyerInsights(ID_KIT, { idGdo: 'gdo-1' })).box as unknown as Riga[];
    for (const ean of [EAN, ALTRO]) {
      const letti = (await servizio.boxConEan([ID_KIT], ean, { idGdo: 'gdo-1' })).get(ID_KIT)! as unknown as Riga[];
      const attesi = pagina.filter(box => haEan(box, ean));
      expect(attesi.length, ean).toBeGreaterThan(0);
      expect(letti.filter(box => haEan(box, ean)).map(comeNegliInsight), ean).toEqual(attesi);
    }
  });

  it('il box con l\'EAN nel gruppo ha tutte le sue righe: pilota, prezzo, foto, linea e il prodotto del gruppo', async () => {
    const { servizio } = creaServizio(null);

    const [primo] = ((await servizio.boxConEan([ID_KIT], EAN, { idGdo: 'gdo-1' })).get(ID_KIT)! as unknown as Riga[]);

    expect(primo).toMatchObject({ id: 'r1', codiceBox: 'B1', pagina: 1, idReferenze: ['r1', 'r2'], linea: { sigla: 'conad_logo' } });
    expect((primo.dettaglioProdotti as Riga[]).map(p => [p.codice, p.ean])).toEqual([['A1', [ALTRO]], ['A2', ['8000000000017']], ['A3', [EAN]]]);
  });

  it('ogni box porta tutti i campi dell\'installazione della referenza con l\'EAN: della pilota o del suo elemento del gruppo', async () => {
    const { servizio } = creaServizio(null);

    const perEan = async (ean: string) => ((await servizio.boxConEan([ID_KIT], ean, { idGdo: 'gdo-1' })).get(ID_KIT)! as unknown as Riga[])
      .map(box => [box.codiceBox, box.datiDellEan]);

    // B1: l'EAN e' nel gruppo della seconda riga, non della pilota; B2: piu' EAN nello stesso campo; B3: la pilota
    expect(await perEan(EAN)).toEqual([['B1', elementoDi('r2', 0)], ['B2', datiDi('r3')], ['B3', datiDi('r4')]]);
    // Lo stesso box B1 con l'EAN della pilota da' i campi della pilota, tutti
    expect(await perEan(ALTRO)).toEqual([['B1', datiDi('r1')], ['B2', datiDi('r3')]]);
  });

  it('la pilota che Istanta ripete nel suo gruppo da\' i data_fields della riga', async () => {
    const { servizio } = creaServizio(null);
    const pilota = { codice_referenza: 'Z1', ean_referenza: EAN, descrizione_uno: 'Latte', sezione: 'FRESCO', combinazioneAssegnata: 'TP_MM' };
    const righe = [riga('z1', { codice_box: 'BZ', data_fields: pilota, group_elements: [{ codice_referenza: 'Z1', ean_referenza: EAN, descrizione_uno: 'Latte (gruppo)' }] })];
    vi.mocked(righeDeiBoxConEan).mockResolvedValue(new Map([[ID_KIT, righe]]) as never);

    const [box] = (await servizio.boxConEan([ID_KIT], EAN, { idGdo: 'gdo-1' })).get(ID_KIT)! as unknown as Riga[];

    expect(box.datiDellEan).toEqual(pilota);
  });

  it('una lettura sola per tutti i kit, la config della GDO letta una volta; un kit senza righe con l\'EAN non compare', async () => {
    const { servizio, configService, fonteReparti } = creaServizio(null);
    const altro = { ...kit(null), id: '6f1c1d0e-2222-4222-8222-222222222222' };
    vi.mocked(kitNeiAmbito).mockResolvedValue(new Map([[ID_KIT, kit(null)], [altro.id, altro]]));

    const box = await servizio.boxConEan([ID_KIT, altro.id], EAN, { idGdo: 'gdo-1' });

    expect([...box.keys()]).toEqual([ID_KIT]);
    expect(kitNeiAmbito).toHaveBeenCalledTimes(1);
    expect(kitNeiAmbito).toHaveBeenCalledWith([ID_KIT, altro.id], { idGdo: 'gdo-1' });
    expect(righeDeiBoxConEan).toHaveBeenCalledTimes(1);
    expect(righeDeiBoxConEan).toHaveBeenCalledWith([ID_KIT, altro.id], EAN);
    expect(configService.getFlyerInsightsConfig).toHaveBeenCalledTimes(1);
    expect(fonteReparti.repartiSalvati).toHaveBeenCalledTimes(1);
    // Niente insight completi: non si leggono le righe intere del kit né il suo PDF
    expect(righeDelKit).not.toHaveBeenCalled();
    expect(pdfDelKit).not.toHaveBeenCalled();
  });

  it('un kit fuori dall\'ambito della richiesta non compare, anche se le sue righe hanno l\'EAN', async () => {
    const { servizio } = creaServizio(null);
    vi.mocked(kitNeiAmbito).mockResolvedValue(new Map());

    expect((await servizio.boxConEan([ID_KIT], EAN, { idGdo: 'altra-gdo' })).size).toBe(0);
  });
});
