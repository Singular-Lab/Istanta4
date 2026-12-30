import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MESSAGGIO_ISTANTA_NON_CONFERMA_TIPI, MESSAGGIO_TIPI_DEL_KIT_MASCHERA, MESSAGGIO_TIPI_NON_VALIDI, MESSAGGIO_TIPI_SCONOSCIUTI,
  type TipoDiExportDisponibile, type TipoDiExportSalvato,
} from '../../../../lib/tipiDiExportKit';
import { ExternalApiError } from '../../../../lib/errors';
import type { IDesignKitService } from '../../interfaces/IDesignKitService';
import type { IKitRuntimeService } from '../../interfaces/IKitRuntimeService';
import { Promo } from '../../models/promo';
import type { KitMascheraConFigli } from '../../services/kitMaschera';
import type { RuntimeConTipi } from '../../services/tipiDiExportRuntime';
import { KitRuntimeController } from '../KitRuntimeController';

// TASK-4a7463f3: i tipi di export di un kit avviato, normale o maschera. Prima Istanta, poi FP: qualunque
// rifiuto, di FP o di Istanta, lascia i tipi di prima.

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
  integrationAuthMiddleware: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

// Il database e' finto; le regole (lib/tipiDiExportKit.ts) e tipiDiExportPerColonna sono quelle vere
const tipiDb = vi.hoisted(() => ({
  runtimeConTipi: vi.fn(async (_id: string): Promise<RuntimeConTipi | null> => null),
  tipiDiExportDisponibili: vi.fn(async (): Promise<TipoDiExportDisponibile[]> => []),
  tipiConMateriale: vi.fn(async (_idRuntime: readonly string[]): Promise<string[]> => []),
  salvaTipiDiExportRuntime: vi.fn(async (_id: string, _tipi: readonly TipoDiExportSalvato[]): Promise<void> => undefined),
}));
vi.mock('../../services/tipiDiExportRuntime', () => tipiDb);

const mascheraDb = vi.hoisted(() => ({
  kitMascheraPerId: vi.fn(async (_id: string): Promise<KitMascheraConFigli | null> => null),
  kitMascheraDelFiglio: vi.fn(async (_id: string): Promise<KitMascheraConFigli | null> => null),
  vociAnagrafica: vi.fn(async () => ({ canali: new Map(), aree: new Map() })),
  salvaTipiDiExport: vi.fn(async (_id: string, _tipi: readonly TipoDiExportSalvato[]): Promise<void> => undefined),
}));
vi.mock('../../services/kitMaschera', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/kitMaschera')>()),
  ...mascheraDb,
}));

const istanta = vi.hoisted(() => ({ scriviSuIstanta: vi.fn(async (..._args: unknown[]) => ({ sincronizzato: true })) }));
vi.mock('../../utils/istanta', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/istanta')>()),
  ...istanta,
}));

const VOL = '11111111-1111-4111-8111-111111111111';
const WEB = '22222222-2222-4222-8222-222222222222';
const POP = '33333333-3333-4333-8333-333333333333';
const SCONOSCIUTO = '99999999-9999-4999-8999-999999999999';

const FILTRO = [{ titolo_filtro: 'Solo food', condizioni: [] }];
const TIPO_VOL: TipoDiExportSalvato = { tipo_di_export_guid_id: VOL, filtro: FILTRO, use_webhook: true, webhook_events: 'pubblicato' };
const TIPO_WEB: TipoDiExportSalvato = { tipo_di_export_guid_id: WEB, filtro: [] };
const RUNTIME: RuntimeConTipi = { id: 'rt-1', idPromo: 'p1', stato: 'IN_LAVORAZIONE', tipi: [TIPO_VOL, TIPO_WEB] };

const KIT_MASCHERA = {
  id: 'km-1', idPromo: 'p1', idDesign: 'd-1', idCanale: 'c', idArea: 'a', idRaccoglitore: 'r1', idFormato: 'f1',
  titolo: 'RIL SSCNCY LA', canaliScelti: ['ss', 'cn', 'cy'], areeScelte: ['la'], idPilota: 'rt-cn', tipiDiExportInKit: [TIPO_VOL, TIPO_WEB],
  figli: [
    { guidIdRuntime: 'rt-ss', guidCanale: 'ss', guidArea: 'la', stato: 'IN_LAVORAZIONE' },
    { guidIdRuntime: 'rt-cn', guidCanale: 'cn', guidArea: 'la', stato: 'IN_REVISIONE' },
    { guidIdRuntime: 'rt-cy', guidCanale: 'cy', guidArea: 'la', stato: 'ELIMINATO' },
  ],
} as KitMascheraConFigli;

function createApp(tipoUtente = 'Agenzia') {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { session: { tipo_utente: tipoUtente, id_utente: 'u1' } });
    next();
  });
  new KitRuntimeController({} as IKitRuntimeService, {} as IDesignKitService).registerRoutes(app);
  return app;
}

const statoPromo = (stato: string) => vi.spyOn(Promo, 'findOne').mockResolvedValue({ stato } as never);
const corpo = (...tipi: string[]) => ({ tipiDiExportInKit: tipi.map(tipoDiExportGuidID => ({ tipoDiExportGuidID })) });
const cambia = (id: string, tipi: string[], tipoUtente?: string) => request(createApp(tipoUtente)).put(`/api/kitRuntime/${id}/tipiDiExport`).send(corpo(...tipi));
const cambiaMaschera = (tipi: string[]) => request(createApp()).put('/api/kitMaschera/km-1/tipiDiExport').send(corpo(...tipi));

const nienteCambiato = () => {
  expect(istanta.scriviSuIstanta).not.toHaveBeenCalled();
  expect(tipiDb.salvaTipiDiExportRuntime).not.toHaveBeenCalled();
  expect(mascheraDb.salvaTipiDiExport).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  tipiDb.runtimeConTipi.mockImplementation(async (id) => (id === 'rt-1' ? RUNTIME : null));
  tipiDb.tipiDiExportDisponibili.mockResolvedValue([
    { id: POP, nome: 'Locandine', codice: 'POP' }, { id: VOL, nome: 'Volantino', codice: 'VOL' }, { id: WEB, nome: 'Web', codice: 'WEB' },
  ]);
  tipiDb.tipiConMateriale.mockResolvedValue([]);
  tipiDb.salvaTipiDiExportRuntime.mockResolvedValue(undefined);
  mascheraDb.kitMascheraDelFiglio.mockResolvedValue(null);
  mascheraDb.kitMascheraPerId.mockImplementation(async (id) => (id === 'km-1' ? KIT_MASCHERA : null));
  mascheraDb.vociAnagrafica.mockResolvedValue({ canali: new Map(), aree: new Map() });
  mascheraDb.salvaTipiDiExport.mockResolvedValue(undefined);
  istanta.scriviSuIstanta.mockResolvedValue({ sincronizzato: true });
  statoPromo('IN_LAVORAZIONE');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/kitRuntime/:id/tipiDiExport', () => {
  it('i tipi dell\'installazione, quelli del kit e quelli con del materiale', async () => {
    tipiDb.tipiConMateriale.mockResolvedValue([VOL]);

    const res = await request(createApp()).get('/api/kitRuntime/rt-1/tipiDiExport');

    expect(res.status).toBe(200);
    expect(res.body.content).toEqual({
      disponibili: [{ id: POP, nome: 'Locandine', codice: 'POP' }, { id: VOL, nome: 'Volantino', codice: 'VOL' }, { id: WEB, nome: 'Web', codice: 'WEB' }],
      scelti: [VOL, WEB],
      conMateriale: [VOL],
      blocco: null,
    });
    expect(tipiDb.tipiConMateriale).toHaveBeenCalledWith(['rt-1']);
  });

  it('dice perche\' non si cambiano: kit pubblicato, figlio di un kit maschera', async () => {
    tipiDb.runtimeConTipi.mockResolvedValue({ ...RUNTIME, stato: 'PUBBLICATO' });
    const pubblicato = await request(createApp()).get('/api/kitRuntime/rt-1/tipiDiExport');
    mascheraDb.kitMascheraDelFiglio.mockResolvedValue(KIT_MASCHERA);
    const figlio = await request(createApp()).get('/api/kitRuntime/rt-1/tipiDiExport');

    expect(pubblicato.body.content.blocco).toMatch(/^Il kit è pubblicato/);
    expect(figlio.body.content.blocco).toBe(MESSAGGIO_TIPI_DEL_KIT_MASCHERA);
  });

  it('un kit che non c\'e\': 404', async () => {
    expect((await request(createApp()).get('/api/kitRuntime/rt-9/tipiDiExport')).status).toBe(404);
  });
});

describe('PUT /api/kitRuntime/:id/tipiDiExport', () => {
  it('toglie un tipo e ne aggiunge uno: chi resta tiene filtro e webhook, prima Istanta e poi FP', async () => {
    const res = await cambia('rt-1', [POP, VOL]);

    const attesi = [TIPO_VOL, { tipo_di_export_guid_id: POP, filtro: [], use_webhook: undefined, webhook_events: undefined }];
    expect(res.status).toBe(200);
    expect(res.body.content.scelti).toEqual([VOL, POP]);
    expect(istanta.scriviSuIstanta).toHaveBeenCalledTimes(1);
    expect(istanta.scriviSuIstanta).toHaveBeenCalledWith(expect.anything(), '/FicoProcess/aggiornaTipiDiExport', 'POST', {
      guidIdLavorazione: 'rt-1',
      tipiDiExportInKit: [expect.objectContaining({ tipoDiExportGuidID: VOL, filtro: FILTRO }), expect.objectContaining({ tipoDiExportGuidID: POP, filtro: [] })],
    });
    expect(tipiDb.salvaTipiDiExportRuntime).toHaveBeenCalledWith('rt-1', attesi);
    expect(istanta.scriviSuIstanta.mock.invocationCallOrder[0]).toBeLessThan(tipiDb.salvaTipiDiExportRuntime.mock.invocationCallOrder[0]);
  });

  it('Istanta non conferma: 502 e i tipi restano quelli di prima', async () => {
    istanta.scriviSuIstanta.mockResolvedValue({ sincronizzato: false });

    const res = await cambia('rt-1', [VOL, POP]);

    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ esito: false, error: MESSAGGIO_ISTANTA_NON_CONFERMA_TIPI });
    expect(tipiDb.salvaTipiDiExportRuntime).not.toHaveBeenCalled();
  });

  it('Istanta risponde con un errore (per esempio una versione senza la chiamata): niente salvato', async () => {
    istanta.scriviSuIstanta.mockRejectedValue(new ExternalApiError({ message: 'Istanta ha risposto 404', service: 'ISTANTA', statusCode: 404 }));

    const res = await cambia('rt-1', [VOL, POP]);

    expect(res.status).toBe(502);
    expect(tipiDb.salvaTipiDiExportRuntime).not.toHaveBeenCalled();
  });

  it('un tipo con del materiale non si toglie: 409 con il suo nome', async () => {
    tipiDb.tipiConMateriale.mockResolvedValue([VOL]);

    const res = await cambia('rt-1', [WEB, POP]);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Il tipo di export Volantino ha già del materiale in questo kit: non si può togliere.');
    nienteCambiato();
  });

  it('il materiale di un tipo che resta non impedisce di aggiungerne un altro', async () => {
    tipiDb.tipiConMateriale.mockResolvedValue([VOL]);

    expect((await cambia('rt-1', [VOL, WEB, POP])).status).toBe(200);
  });

  it('kit pubblicato: 409 anche per il Superadmin', async () => {
    tipiDb.runtimeConTipi.mockResolvedValue({ ...RUNTIME, stato: 'PUBBLICATO' });

    const res = await cambia('rt-1', [VOL, POP], 'Superadmin');

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/^Il kit è pubblicato/);
    nienteCambiato();
  });

  it('promo chiusa: 409 per l\'agenzia, il Superadmin li cambia', async () => {
    statoPromo('ARCHIVIATA');

    const agenzia = await cambia('rt-1', [VOL, POP]);
    expect(agenzia.status).toBe(409);
    expect(agenzia.body.error).toMatch(/solo un Superadmin/);
    nienteCambiato();

    expect((await cambia('rt-1', [VOL, POP], 'Superadmin')).status).toBe(200);
    expect(tipiDb.salvaTipiDiExportRuntime).toHaveBeenCalledTimes(1);
  });

  it('il figlio di un kit maschera non si cambia da solo: 409', async () => {
    mascheraDb.kitMascheraDelFiglio.mockResolvedValue(KIT_MASCHERA);

    const res = await cambia('rt-1', [VOL, POP]);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe(MESSAGGIO_TIPI_DEL_KIT_MASCHERA);
    nienteCambiato();
  });

  it('nessun tipo, un identificativo non valido o un tipo che non esiste: 400', async () => {
    const vuoto = await cambia('rt-1', []);
    const senzaCorpo = await request(createApp()).put('/api/kitRuntime/rt-1/tipiDiExport').send({});
    const nonGuid = await cambia('rt-1', ['stampa']);
    const sconosciuto = await cambia('rt-1', [VOL, SCONOSCIUTO]);

    expect([vuoto.status, senzaCorpo.status, nonGuid.status, sconosciuto.status]).toEqual([400, 400, 400, 400]);
    expect(vuoto.body.error).toBe(MESSAGGIO_TIPI_NON_VALIDI);
    expect(sconosciuto.body.error).toBe(MESSAGGIO_TIPI_SCONOSCIUTI);
    nienteCambiato();
  });

  it('un tipo gia\' del kit ma tolto dall\'installazione resta, se la richiesta lo tiene', async () => {
    tipiDb.runtimeConTipi.mockResolvedValue({ ...RUNTIME, tipi: [TIPO_VOL, { tipo_di_export_guid_id: SCONOSCIUTO }] });

    const res = await cambia('rt-1', [VOL, SCONOSCIUTO, POP]);

    expect(res.status).toBe(200);
    expect(res.body.content.scelti).toEqual([VOL, SCONOSCIUTO, POP]);
  });

  it('un kit che non c\'e\': 404', async () => {
    expect((await cambia('rt-9', [VOL])).status).toBe(404);
    nienteCambiato();
  });
});

describe('PUT /api/kitMaschera/:id/tipiDiExport', () => {
  it('stessa strada dei kit normali: Istanta con l\'id del kit maschera, poi FP, filtri compresi', async () => {
    const res = await cambiaMaschera([VOL, POP]);

    expect(res.status).toBe(200);
    expect(res.body.content.tipiDiExport.scelti).toEqual([VOL, POP]);
    expect(istanta.scriviSuIstanta).toHaveBeenCalledWith(
      expect.anything(), '/FicoProcess/aggiornaTipiDiExport', 'POST', expect.objectContaining({ guidIdLavorazione: 'km-1' }),
    );
    expect(mascheraDb.salvaTipiDiExport).toHaveBeenCalledWith('km-1', [TIPO_VOL, expect.objectContaining({ tipo_di_export_guid_id: POP })]);
    expect(istanta.scriviSuIstanta.mock.invocationCallOrder[0]).toBeLessThan(mascheraDb.salvaTipiDiExport.mock.invocationCallOrder[0]);
  });

  it('Istanta non conferma: 502 e il kit maschera resta com\'e\'', async () => {
    istanta.scriviSuIstanta.mockResolvedValue({ sincronizzato: false });

    expect((await cambiaMaschera([VOL, POP])).status).toBe(502);
    expect(mascheraDb.salvaTipiDiExport).not.toHaveBeenCalled();
  });

  it('conta il materiale dei figli vivi, non di quelli eliminati', async () => {
    tipiDb.tipiConMateriale.mockResolvedValue([WEB]);

    const res = await cambiaMaschera([VOL]);

    expect(res.status).toBe(409);
    expect(tipiDb.tipiConMateriale).toHaveBeenCalledWith(['rt-ss', 'rt-cn']);
    nienteCambiato();
  });

  it('un figlio pubblicato ferma tutto il kit maschera', async () => {
    mascheraDb.kitMascheraPerId.mockResolvedValue({
      ...KIT_MASCHERA, figli: KIT_MASCHERA.figli.map((f, i) => (i === 0 ? { ...f, stato: 'PUBBLICATO' } : f)),
    } as KitMascheraConFigli);

    const res = await cambiaMaschera([VOL, POP]);

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/^Uno dei kit del kit maschera è pubblicato/);
    nienteCambiato();
  });
});
