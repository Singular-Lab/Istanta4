import { Op } from 'sequelize';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError, NotFoundError } from '../../../../lib/errors';
import type { PageLayoutItem } from '../../../../lib/types';
import type { IAreaService } from '../../interfaces/IAreaService';
import type { ICanaleService } from '../../interfaces/ICanaleService';
import type { IGdoService } from '../../interfaces/IGdoService';
import type { ITipoExportService } from '../../interfaces/ITipoExportService';
import type { IWebPliantService } from '../../interfaces/IWebPliantService';
import { Area } from '../../models/aree';
import { Canale } from '../../models/canali';
import { Referenze } from '../../models/referenze';
import { RuntimeKit } from '../../models/runtime_kit';
import { WorkspaceWebpliant } from '../../models/workspace_webpliant';
import type { IPromoRepository } from '../../repositories/PromoRepository';
import { ReferenzeService } from '../ReferenzeService';
import { WebPliantService } from '../WebPliantService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));

/*
 * Spec referenze-webpliant, "Referenze pubbliche per area e canale": area e canale devono essere della
 * GDO del workspace, altrimenti non esistono (404, nessuna referenza); il carosello e la griglia
 * pubblici li indicano sempre (400); nell'editor, senza area, solo i kit della GDO del workspace.
 * Prima nessuna rotta guardava la GDO: con l'area di un'altra GDO uscivano i suoi kit.
 */

const GDO = '6d1f2c4a-0b3e-4f5a-9c8d-1e2f3a4b5c6d';
const AREA = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const AREA_2 = '1b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e';
const CANALE = '2c3d4e5f-6a7b-4c8d-8e9f-1a2b3c4d5e6f';
const ALTRA = '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a';
const OGGI = '2026-10-28';
const PROMO = [{ id_promo: 'p1', validita_dal: new Date('2026-10-19T22:00:00Z'), validita_al: new Date('2026-11-05T23:00:00Z'), offset_visibilita: 0 }];
const ELEMENTO = { content: {} } as unknown as PageLayoutItem;

type Risultato<T extends (...args: never[]) => unknown> = Awaited<ReturnType<T>>;

/** Database finto: il workspace della GDO, le sue aree e i suoi canali, un kit con una referenza. */
function database() {
  vi.spyOn(WorkspaceWebpliant, 'findOne').mockResolvedValue({ id: 'w1', id_gdo: GDO } as unknown as Risultato<typeof WorkspaceWebpliant.findOne>);
  const area = vi.spyOn(Area, 'findOne').mockImplementation((async (opzioni: { where: { id_aree: string; id_gdo_aree: string } }) =>
    ([AREA, AREA_2].includes(opzioni.where.id_aree) && opzioni.where.id_gdo_aree === GDO ? { id_aree: opzioni.where.id_aree } : null)) as never);
  const aree = vi.spyOn(Area, 'findAll').mockResolvedValue([{ id_aree: AREA }, { id_aree: AREA_2 }] as unknown as Risultato<typeof Area.findAll>);
  const canale = vi.spyOn(Canale, 'findOne').mockImplementation((async (opzioni: { where: { id_canali: string; id_gdo_canali: string } }) =>
    (opzioni.where.id_canali === CANALE && opzioni.where.id_gdo_canali === GDO ? { id_canali: CANALE } : null)) as never);
  const kit = vi.spyOn(RuntimeKit, 'findAll').mockResolvedValue([{ id: 'k1', id_promo: 'p1', id_area: AREA, id_canale: CANALE }] as unknown as Risultato<typeof RuntimeKit.findAll>);
  vi.spyOn(Referenze, 'findAll').mockResolvedValue([
    { id: 'r1', id_promo: 'p1', id_runtime_kit: 'k1', data_fields: { codice_referenza: '8001234' } },
  ] as unknown as Risultato<typeof Referenze.findAll>);
  return { area, aree, canale, kit };
}

/** Le aree fra cui si sono cercati i kit (filtro id_area con Op.in). */
const areeCercate = (kit: ReturnType<typeof database>['kit']) =>
  ((kit.mock.calls[0][0]?.where as Record<string, Record<symbol, string[]>>).id_area)[Op.in];

const referenzeService = () =>
  new ReferenzeService({ findAllWithOptions: vi.fn().mockResolvedValue(PROMO) } as unknown as IPromoRepository, {} as unknown as IWebPliantService);

const webPliantService = () => new WebPliantService(
  { findById: vi.fn().mockResolvedValue(PROMO[0]) } as unknown as IPromoRepository,
  {} as unknown as IAreaService,
  {} as unknown as ICanaleService,
  {} as unknown as IGdoService,
  {} as unknown as ITipoExportService,
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('get_filtered_referenze (carosello e griglia): area, canale e GDO del workspace', () => {
  it('con area e canale della GDO del workspace restituisce le referenze', async () => {
    const { area, canale } = database();

    const referenze = await referenzeService().getFilteredReferenze('w1', OGGI, AREA, CANALE, undefined, ELEMENTO, false);

    expect(referenze.map((r) => r.id)).toEqual(['r1']);
    expect(area).toHaveBeenCalledWith(expect.objectContaining({ where: { id_aree: AREA, id_gdo_aree: GDO } }));
    expect(canale).toHaveBeenCalledWith(expect.objectContaining({ where: { id_canali: CANALE, id_gdo_canali: GDO } }));
  });

  it.each([
    ['senza area', undefined, CANALE],
    ['senza canale (carosello con la sola area)', AREA, undefined],
    ['con area vuota', '  ', CANALE],
  ])('una richiesta pubblica %s e\' non valida (400), senza leggere il database', async (_caso, idArea, idCanale) => {
    database();

    const errore = await referenzeService().getFilteredReferenze('w1', OGGI, idArea, idCanale, undefined, ELEMENTO, false).catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(BadRequestError);
    expect((errore as BadRequestError).httpStatus).toBe(400);
    expect(WorkspaceWebpliant.findOne).not.toHaveBeenCalled();
  });

  it.each([
    ['un\'area di un\'altra GDO', ALTRA, CANALE, 'Area non trovata'],
    ['un canale di un\'altra GDO', AREA, ALTRA, 'Canale non trovato'],
    ['un\'area che non e\' un identificativo', 'toscana', CANALE, 'Area non trovata'],
  ])('con %s risponde che non esiste (404) e non cerca kit ne\' referenze', async (_caso, idArea, idCanale, messaggio) => {
    const { kit } = database();

    const errore = await referenzeService().getFilteredReferenze('w1', OGGI, idArea, idCanale, undefined, ELEMENTO, false).catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(NotFoundError);
    expect((errore as NotFoundError).httpStatus).toBe(404);
    expect((errore as NotFoundError).message).toBe(messaggio);
    expect(kit).not.toHaveBeenCalled();
  });

  it('nell\'editor senza area cerca i kit solo fra le aree della GDO del workspace', async () => {
    const { aree, kit } = database();

    await referenzeService().getFilteredReferenze('w1', OGGI, undefined, undefined, undefined, ELEMENTO, true);

    expect(aree).toHaveBeenCalledWith(expect.objectContaining({ where: { id_gdo_aree: GDO } }));
    expect(areeCercate(kit)).toEqual([AREA, AREA_2]);
  });
});

describe('getReferenzeWebPliant (volantino e ricerca): GDO del workspace', () => {
  it('con un\'area di un\'altra GDO risponde che non esiste (404) e non cerca kit', async () => {
    const { kit } = database();

    const errore = await webPliantService().getReferenzeWebPliant('w1', new Date(OGGI), ALTRA, CANALE).catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(NotFoundError);
    expect((errore as NotFoundError).message).toBe('Area non trovata');
    expect(kit).not.toHaveBeenCalled();
  });

  it('con un canale di un\'altra GDO risponde che non esiste (404)', async () => {
    database();

    const errore = await webPliantService().getReferenzeWebPliant('w1', new Date(OGGI), AREA, ALTRA).catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(NotFoundError);
    expect((errore as NotFoundError).message).toBe('Canale non trovato');
  });

  it('con area e canale della GDO cerca i kit di quell\'area e di quel canale', async () => {
    const { kit } = database();

    await webPliantService().getReferenzeWebPliant('w1', new Date(OGGI), AREA, CANALE);

    expect(kit.mock.calls[0][0]?.where).toEqual(expect.objectContaining({ id_area: AREA, id_canale: CANALE, stato_lavorazione: 'PUBBLICATO' }));
  });

  it('nell\'editor senza area cerca i kit solo fra le aree della GDO del workspace', async () => {
    const { kit } = database();

    await webPliantService().getReferenzeWebPliant('w1', new Date(OGGI), undefined, undefined, true);

    expect(areeCercate(kit)).toEqual([AREA, AREA_2]);
    expect(kit.mock.calls[0][0]?.where).not.toHaveProperty('id_canale');
  });
});
