import type { Request } from 'express';
import { Op } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGGIO_AVVIO_PROXY, type ProxyNoti } from '../../../../lib/areeCanali/proxy';
import type { FiglioRiservato } from '../../../../lib/areeCanali/maschera';
import { BusinessError } from '../../../../lib/errors';
import { sequelize } from '../../db';
import { Area } from '../../models/aree';
import { Canale } from '../../models/canali';
import { DesignKit } from '../../models/design_kit';
import { Formati } from '../../models/formati';
import { Promo } from '../../models/promo';
import { RaccoglitoreKit } from '../../models/raccoglitore_kit';
import { RuntimeKit } from '../../models/runtime_kit';
import { TipiDiExport } from '../../models/tipi_di_export';
import type { KitMascheraConFigli } from '../kitMaschera';
import { KitRuntimeService } from '../KitRuntimeService';

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Proxy noti, letti dal database: qui finti
const proxyDb = vi.hoisted(() => ({
  caricaProxy: vi.fn(async (): Promise<ProxyNoti> => ({ canali: new Map(), aree: new Map() })),
}));
vi.mock('../areeCanaliProxy', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../areeCanaliProxy')>()),
  ...proxyDb,
}));

// TASK-2a519749: i kit maschera letti dal database, qui finti
const mascheraDb = vi.hoisted(() => ({
  promoHaKitMaschera: vi.fn(async (_idPromo: string): Promise<boolean> => false),
  figliRiservati: vi.fn(async (_idPromo: string): Promise<FiglioRiservato[]> => []),
  kitMascheraDelFiglio: vi.fn(async (_id: string): Promise<KitMascheraConFigli | null> => null),
  ruoliNeiKitMaschera: vi.fn(async (_ids: readonly string[]) => new Map<string, { idKitMaschera: string; pilota: boolean }>()),
}));
vi.mock('../kitMaschera', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../kitMaschera')>()),
  ...mascheraDb,
}));

// Un design su un canale maschera (RIL su SSCNCY = Superstore, Conad, City) non si divide piu' in
// pezzi: avviato dal plugin, ha un kit maschera e un runtime figlio per ogni combinazione scelta

const PROXY = { canali: new Map([['sscncy', ['ss', 'cn', 'cy']]]), aree: new Map() };
const service = (istantaService: Record<string, unknown> = {}) => new KitRuntimeService(istantaService as never, {} as never);
const KIT = {
  id: 'km-1', idPromo: 'p1', idDesign: 'd-ril', idCanale: 'sscncy', idArea: 'la', idRaccoglitore: 'r1', idFormato: 'f1',
  titolo: 'RIL', canaliScelti: ['ss', 'cn'], areeScelte: ['la'], idPilota: 'rt-cn', tipiDiExportInKit: [],
  figli: [
    { guidIdRuntime: 'rt-ss', guidCanale: 'ss', guidArea: 'la', stato: 'IN_LAVORAZIONE' },
    { guidIdRuntime: 'rt-cn', guidCanale: 'cn', guidArea: 'la', stato: 'IN_LAVORAZIONE' },
  ],
} as KitMascheraConFigli;

beforeEach(() => {
  proxyDb.caricaProxy.mockResolvedValue(PROXY);
  mascheraDb.promoHaKitMaschera.mockResolvedValue(false);
  mascheraDb.figliRiservati.mockResolvedValue([]);
  mascheraDb.kitMascheraDelFiglio.mockResolvedValue(null);
  mascheraDb.ruoliNeiKitMaschera.mockResolvedValue(new Map());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('avvio dei runtime senza pezzi', () => {
  it('bulkCreateRuntime cerca il runtime esistente per design e promo, come prima dei proxy', async () => {
    const findAll = vi.spyOn(RuntimeKit, 'findAll').mockResolvedValue([{ id: 'rt', stato_lavorazione: 'IN_LAVORAZIONE' }] as never);

    await service().bulkCreateRuntime([
      { guidId: 'd-vol', guidCanale: 'ss', guidArea: 'la', idPromo: 'p1' },
    ] as never);

    const filtri = findAll.mock.calls.map(([opzioni]) => (opzioni as { where: unknown }).where);
    expect(filtri).toContainEqual({ id_design: 'd-vol', id_promo: 'p1' });
  });

  it('createKitRunTime restituisce il runtime gia esistente per design e promo', async () => {
    const findOne = vi.spyOn(RuntimeKit, 'findOne').mockResolvedValue({ id: 'rt-vol', id_design: 'd-vol', id_canale: 'ss' } as never);

    const runtime = await service().createKitRunTime({ guidIdDesign: 'd-vol', idPromo: 'p1', guidCanale: 'ss', guidArea: 'la' } as never);

    expect((findOne.mock.calls[0][0] as { where: unknown }).where).toEqual({ id_design: 'd-vol', id_promo: 'p1' });
    expect(runtime).toMatchObject({ guidId: 'rt-vol', guidCanale: 'ss' });
  });

  it('un design maschera non si avvia a mano da FP: errore con il motivo, nessun runtime', async () => {
    const create = vi.spyOn(RuntimeKit, 'create');
    vi.spyOn(RaccoglitoreKit, 'findOne').mockResolvedValue(null);

    const errore = await service().creaKitRuntimeManuale('p1', { guidId: 'd-ril', guidCanale: 'sscncy', guidArea: 'la' } as never).catch(e => e);

    expect(errore).toBeInstanceOf(BusinessError);
    expect(errore.message).toBe(MESSAGGIO_AVVIO_PROXY);
    expect(create).not.toHaveBeenCalled();
  });

  it('un kit normale sulla combinazione di un figlio di un kit maschera: errore, nessun runtime (contratto §5)', async () => {
    mascheraDb.promoHaKitMaschera.mockResolvedValue(true);
    mascheraDb.figliRiservati.mockResolvedValue([
      { guidIdRuntime: 'rt-ss', titolo: 'RIL', guidIdRaccoglitore: 'r1', guidFormato: 'f1', guidCanale: 'ss', guidArea: 'la' },
    ]);
    const create = vi.spyOn(RuntimeKit, 'create');
    vi.spyOn(RaccoglitoreKit, 'findOne').mockResolvedValue(null);

    const errore = await service().creaKitRuntimeManuale('p1', {
      guidId: 'd-vol', titolo: 'VOL SS LA', guidIdRaccoglitore: 'r1', guidFormato: 'f1', guidCanale: 'ss', guidArea: 'la',
    } as never).catch(e => e);

    expect(errore).toBeInstanceOf(BusinessError);
    expect(errore.message).toContain('"VOL SS LA" e "RIL"');
    expect(create).not.toHaveBeenCalled();
  });

  it('una promo senza kit maschera non legge i figli', async () => {
    vi.spyOn(RaccoglitoreKit, 'findOne').mockResolvedValue(null);
    vi.spyOn(RuntimeKit, 'create').mockRejectedValue(new Error('fermato dal test'));

    await service().creaKitRuntimeManuale('p1', { guidId: 'd-vol', guidCanale: 'ss', guidArea: 'la' } as never).catch(() => undefined);

    expect(mascheraDb.promoHaKitMaschera).toHaveBeenCalledWith('p1');
    expect(mascheraDb.figliRiservati).not.toHaveBeenCalled();
  });
});

describe('gestione lavorazione con un design maschera', () => {
  const prepara = (runtime: Array<Record<string, unknown>>) => {
    const istanta = {
      getCombinazioniDaIstanta: vi.fn(async () => ({
        lista: [{ guidIdCanale: 'ss', guidIdArea: 'la' }, { guidIdCanale: 'cn', guidIdArea: 'la' }],
      })),
    };
    const designFindAll = vi.spyOn(DesignKit, 'findAll').mockResolvedValue([
      { id: 'd-ril', titolo: 'RIL', id_canale: 'sscncy', id_area: 'la', id_formato: 'f1', tipi_di_export_in_kit: [] },
    ] as never);
    vi.spyOn(RuntimeKit, 'findAll').mockResolvedValue(runtime as never);
    vi.spyOn(TipiDiExport, 'findAll').mockResolvedValue([]);
    vi.spyOn(Canale, 'findAll').mockResolvedValue([
      { id_canali: 'ss', nome_canali: 'Superstore' }, { id_canali: 'cn', nome_canali: 'Conad' }, { id_canali: 'sscncy', nome_canali: 'SSCNCY' },
    ] as never);
    vi.spyOn(Area, 'findAll').mockResolvedValue([{ id_aree: 'la', nome_aree: 'Lazio' }] as never);
    vi.spyOn(Formati, 'findAll').mockResolvedValue([]);
    vi.spyOn(Promo, 'findAll').mockResolvedValue([]);
    return { istanta, designFindAll };
  };
  const spiaFile = async () => {
    const { FilesRuntime } = await import('../../models/files_runtime');
    const { Referenze } = await import('../../models/referenze');
    vi.spyOn(FilesRuntime, 'findAll').mockResolvedValue([]);
    vi.spyOn(Referenze, 'findAll').mockResolvedValue([]);
  };

  it('avviato: compare una volta per ogni runtime figlio, sul suo canale, col ruolo nel kit maschera', async () => {
    const { istanta, designFindAll } = prepara([
      { id: 'rt-ss', id_design: 'd-ril', id_canale: 'ss', id_area: 'la', id_formato: 'f1', id_promo: 'p1', titolo: 'RIL', tipi_di_export_in_kit: [] },
      { id: 'rt-cn', id_design: 'd-ril', id_canale: 'cn', id_area: 'la', id_formato: 'f1', id_promo: 'p1', titolo: 'RIL', tipi_di_export_in_kit: [] },
    ]);
    await spiaFile();
    mascheraDb.ruoliNeiKitMaschera.mockResolvedValue(new Map([
      ['rt-ss', { idKitMaschera: 'km-1', pilota: false }],
      ['rt-cn', { idKitMaschera: 'km-1', pilota: true }],
    ]));

    const { lavorazioni } = await service(istanta).getAllKitPerGestioneLavorazione('p1', {} as Request);

    // Il design maschera entra nella ricerca perche' ha un membro fra le combinazioni della promo
    expect((designFindAll.mock.calls[0][0] as { where: { id_canale: Record<symbol, unknown> } }).where.id_canale[Op.in]).toEqual(['ss', 'cn', 'sscncy']);
    expect(mascheraDb.ruoliNeiKitMaschera).toHaveBeenCalledWith(['rt-ss', 'rt-cn']);
    const perCanale = Object.fromEntries(lavorazioni.map((k: Record<string, unknown>) => [k.nomeCanale, k]));
    expect(Object.keys(perCanale).sort()).toEqual(['Conad', 'Superstore']);
    expect(perCanale.Superstore).toMatchObject({ guidId: 'rt-ss', lavorazioneStarted: true, nomeArea: 'Lazio', kitMaschera: { id: 'km-1', pilota: false } });
    expect(perCanale.Conad).toMatchObject({ guidId: 'rt-cn', lavorazioneStarted: true, kitMaschera: { id: 'km-1', pilota: true } });
  });

  it('non avviato: compare una volta sola, come design, senza ruoli e senza leggere i kit maschera', async () => {
    const { istanta } = prepara([]);
    await spiaFile();

    const { lavorazioni } = await service(istanta).getAllKitPerGestioneLavorazione('p1', {} as Request);

    expect(lavorazioni).toHaveLength(1);
    expect(lavorazioni[0]).toMatchObject({ guidId: 'd-ril', lavorazioneStarted: false, nomeCanale: 'SSCNCY' });
    expect(lavorazioni[0]).not.toHaveProperty('runtimeFiglio');
    expect(lavorazioni[0]).not.toHaveProperty('kitMaschera');
    expect(mascheraDb.ruoliNeiKitMaschera).not.toHaveBeenCalled();
  });
});

describe('eliminazione dei figli di un kit maschera', () => {
  const runtime = (id: string) => ({
    id, stato_lavorazione: 'IN_LAVORAZIONE', save: vi.fn(async () => undefined), get: () => ({ id }),
  });

  it('il pilota non va in stato di eliminazione: prima si sceglie un altro pilota', async () => {
    const rt = runtime('rt-cn');
    vi.spyOn(RuntimeKit, 'findOne').mockResolvedValue(rt as never);
    mascheraDb.kitMascheraDelFiglio.mockResolvedValue(KIT);

    const errore = await service().mettiInStatoDiEliminazione('rt-cn').catch(e => e);

    expect(errore).toBeInstanceOf(BusinessError);
    expect(errore.message).toContain('pilota di un kit maschera');
    expect(rt.save).not.toHaveBeenCalled();
  });

  it('un figlio che non e\' il pilota va in stato di eliminazione come un runtime normale', async () => {
    const rt = runtime('rt-ss');
    vi.spyOn(RuntimeKit, 'findOne').mockResolvedValue(rt as never);
    mascheraDb.kitMascheraDelFiglio.mockResolvedValue(KIT);

    await service().mettiInStatoDiEliminazione('rt-ss');

    expect(rt.stato_lavorazione).toBe('ELIMINATO');
    expect(rt.save).toHaveBeenCalled();
  });

  it('un figlio non si cancella: errore chiaro, nulla distrutto', async () => {
    vi.spyOn(sequelize, 'transaction').mockImplementation((async (fn: (t: unknown) => unknown) => fn({})) as never);
    vi.spyOn(RuntimeKit, 'findOne').mockResolvedValue(runtime('rt-ss') as never);
    const destroy = vi.spyOn(RuntimeKit, 'destroy');
    mascheraDb.kitMascheraDelFiglio.mockResolvedValue(KIT);

    const errore = await service().eliminaKitRuntime('rt-ss').catch(e => e);

    expect(errore).toBeInstanceOf(BusinessError);
    expect(errore.message).toBe('Questo kit fa parte di un kit maschera: non si può cancellare né rilavorare da qui.');
    expect(destroy).not.toHaveBeenCalled();
  });
});
