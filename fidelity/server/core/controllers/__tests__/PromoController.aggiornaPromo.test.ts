import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import config from '../../config';
import { AuditLogService } from '../../services/AuditLogService';
import { ServerUtils } from '../../utils/ServerUtils';
import { PromoController } from '../PromoController';
import { BadRequestError, NotFoundError } from '../../../../lib/errors';

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: any, _res: any, next: any) => next(),
}));

vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: () => (_req: any, _res: any, next: any) => next(),
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Risposte nella forma di ServerUtils.sendToFICOApi, per servizio
type Risposta = { data: unknown; status: number; statusText?: string };

// La promo salvata, da cui il controller completa i dati che la richiesta non indica
const PROMO_SALVATA = {
  id: 'p1',
  nome: 'A2641',
  validita_dal: new Date('2026-11-01T00:00:00.000Z'),
  validita_al: new Date('2026-11-15T00:00:00.000Z'),
  data_scadenza: new Date('2026-10-21T00:00:00.000Z'),
  offset_visibilita: 2,
  context: [
    { label: 'Insegna', value: 'Conad' },
    { label: 'Area', value: 'Emilia' },
  ],
  gdo: 'g1',
};

function createApp(istanta: Risposta, correggo: Risposta, salvata: unknown = PROMO_SALVATA) {
  const promoService = {
    updatePromo: vi.fn(async (id: string) => ({ id, nome: 'A2641' })),
    getPromoById: vi.fn(async () => {
      if (!salvata) throw new NotFoundError({ message: 'Promozione non trovata', entityType: 'Promo', entityId: 'p1' });
      return salvata;
    }),
    verificaRinomina: vi.fn(async () => undefined),
  };
  vi.spyOn(AuditLogService, 'getInstance').mockReturnValue({ configurationChanged: vi.fn() } as any);
  vi.spyOn(ServerUtils, 'sendToFICOApi').mockImplementation(async (_req, url) =>
    (String(url).includes('/Promo/AggiornaDaFidelity') ? correggo : istanta) as any
  );

  const app = express();
  app.use(express.json());
  new PromoController(promoService as any, {} as any, {} as any).registerRoutes(app);
  return { app, promoService };
}

const correggoAttivo = (valore: string | undefined) => {
  const precedente = config.CORREGGO_IP_ADDRESS;
  (config as any).CORREGGO_IP_ADDRESS = valore;
  return () => ((config as any).CORREGGO_IP_ADDRESS = precedente);
};

const istantaOk: Risposta = { data: { esito: true, errorCode: 0, error: '' }, status: 200 };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PUT /api/promo/:id', () => {
  it('se Istanta rifiuta risponde 502 con il motivo e non aggiorna la promo', async () => {
    const ripristina = correggoAttivo('http://127.0.0.1:61991');
    const { app, promoService } = createApp(
      { data: { esito: false, errorCode: 0, error: 'promo_not_found' }, status: 200 },
      { data: { result: 'ok' }, status: 200 }
    );

    const res = await request(app).put('/api/promo/p1').send({ nome: 'A2641' });
    ripristina();

    expect(res.status).toBe(502);
    expect(res.body.message).toBe('Istanta: promo non trovata');
    expect(promoService.updatePromo).not.toHaveBeenCalled();
  });

  it('se Correggo non riceve l\'aggiornamento la promo si aggiorna con un avviso', async () => {
    const ripristina = correggoAttivo('http://127.0.0.1:61991');
    const { app, promoService } = createApp(istantaOk, { data: null, status: 404, statusText: '' });

    const res = await request(app).put('/api/promo/p1').send({ nome: 'A2641' });
    ripristina();

    expect(res.status).toBe(200);
    expect(promoService.updatePromo).toHaveBeenCalledOnce();
    expect(res.body.avvisi).toEqual([
      "Correggo non ha ricevuto l'aggiornamento: Correggo non espone la funzione richiesta (/Promo/AggiornaDaFidelity)",
    ]);
  });

  it('un volantino non ancora in Correggo non genera avvisi', async () => {
    const ripristina = correggoAttivo('http://127.0.0.1:61991');
    const { app } = createApp(istantaOk, {
      data: { esito: false, result: false, error_detail: 'volantino_non_trovato' },
      status: 200,
    });

    const res = await request(app).put('/api/promo/p1').send({ nome: 'A2641' });
    ripristina();

    expect(res.status).toBe(200);
    expect(res.body.avvisi).toBeUndefined();
  });

  it('manda a Correggo nome e date della promo su /Promo/AggiornaDaFidelity', async () => {
    const ripristina = correggoAttivo('http://127.0.0.1:61991');
    const { app } = createApp(istantaOk, { data: { esito: true, error_detail: '' }, status: 200 });

    const res = await request(app).put('/api/promo/p1').send({
      nome: 'A2641',
      validita_dal: '2026-11-01T00:00:00.000Z',
      validita_al: '2026-11-15T00:00:00.000Z',
      data_scadenza: '2026-10-21T00:00:00.000Z',
    });
    ripristina();

    expect(res.status).toBe(200);
    expect(res.body.avvisi).toBeUndefined();
    const chiamata = vi.mocked(ServerUtils.sendToFICOApi).mock.calls.find(([, url]) =>
      String(url).includes('/Promo/AggiornaDaFidelity')
    );
    expect(chiamata?.[1]).toBe('http://127.0.0.1:61991/Promo/AggiornaDaFidelity');
    expect(chiamata?.[2]).toBe('POST');
    const form = chiamata?.[3] as FormData;
    expect(form.get('guid_id')).toBe('p1');
    expect(form.get('nomePromo')).toBe('A2641');
    expect(form.get('validitaDal')).toBe('2026-11-01T00:00:00.000Z');
    expect(form.get('validitaAl')).toBe('2026-11-15T00:00:00.000Z');
    expect(form.get('dataScadenza')).toBe('2026-10-21T00:00:00.000Z');
    expect(vi.mocked(ServerUtils.sendToFICOApi).mock.calls.some(([, url]) => String(url).includes('UpdateVolData.ashx'))).toBe(false);
  });

  it('senza Correggo configurato non lo chiama', async () => {
    const ripristina = correggoAttivo(undefined);
    const { app } = createApp(istantaOk, { data: null, status: 404 });

    const res = await request(app).put('/api/promo/p1').send({ nome: 'A2641' });
    ripristina();

    expect(res.status).toBe(200);
    expect(res.body.avvisi).toBeUndefined();
    expect(ServerUtils.sendToFICOApi).toHaveBeenCalledTimes(1);
  });

  it('con le sole date manda a Istanta nome e contesto della promo salvata, non un contesto vuoto', async () => {
    const ripristina = correggoAttivo('http://127.0.0.1:61991');
    const { app, promoService } = createApp(istantaOk, { data: { esito: true, error_detail: '' }, status: 200 });

    const res = await request(app).put('/api/promo/p1').send({
      validita_dal: '2026-11-08T00:00:00.000Z',
      validita_al: '2026-11-22T00:00:00.000Z',
    });
    ripristina();

    expect(res.status).toBe(200);
    const istanta = vi.mocked(ServerUtils.sendToFICOApi).mock.calls.find(([, url]) => String(url).includes('/FicoProcess/aggiornaPromo'));
    const corpo = istanta?.[3] as Record<string, unknown>;
    expect(corpo.guid_id).toBe('p1');
    expect(corpo.nomePromo).toBe('A2641');
    expect(corpo.context).toEqual(PROMO_SALVATA.context);
    expect((corpo.validitaDal as Date).toISOString()).toBe('2026-11-08T00:00:00.000Z');
    expect((corpo.validitaAl as Date).toISOString()).toBe('2026-11-22T00:00:00.000Z');
    expect((corpo.dataScadenza as Date).toISOString()).toBe('2026-10-21T00:00:00.000Z');
    // Correggo riceve anche il nome e la scadenza non cambiati
    const correggo = vi.mocked(ServerUtils.sendToFICOApi).mock.calls.find(([, url]) => String(url).includes('/Promo/AggiornaDaFidelity'));
    const form = correggo?.[3] as FormData;
    expect(form.get('nomePromo')).toBe('A2641');
    expect(form.get('validitaDal')).toBe('2026-11-08T00:00:00.000Z');
    expect(form.get('dataScadenza')).toBe('2026-10-21T00:00:00.000Z');
    // Nel database si salvano solo i dati indicati: il resto lo conserva il servizio
    expect(promoService.updatePromo).toHaveBeenCalledWith('p1', expect.not.objectContaining({ context: expect.anything() }));
  });

  it('il contesto indicato nella richiesta vince su quello salvato', async () => {
    const ripristina = correggoAttivo(undefined);
    const { app } = createApp(istantaOk, { data: null, status: 404 });
    const nuovo = [{ label: 'Insegna', value: 'Spazio Conad' }];

    const res = await request(app).put('/api/promo/p1').send({ nome: 'A2641 bis', context: nuovo });
    ripristina();

    expect(res.status).toBe(200);
    const corpo = vi.mocked(ServerUtils.sendToFICOApi).mock.calls[0][3] as Record<string, unknown>;
    expect(corpo.nomePromo).toBe('A2641 bis');
    expect(corpo.context).toEqual(nuovo);
  });

  it('un nome già usato da un\'altra promo risponde 400 col motivo, senza chiamare Istanta né Correggo', async () => {
    const ripristina = correggoAttivo('http://127.0.0.1:61991');
    const { app, promoService } = createApp(istantaOk, { data: { esito: true, error_detail: '' }, status: 200 });
    promoService.verificaRinomina.mockRejectedValue(new BadRequestError({ message: 'Esiste già la promo "A2642"' }));

    const res = await request(app).put('/api/promo/p1').send({ nome: 'A2642' });
    ripristina();

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Esiste già la promo "A2642"');
    expect(promoService.verificaRinomina).toHaveBeenCalledWith(PROMO_SALVATA, 'A2642');
    expect(ServerUtils.sendToFICOApi).not.toHaveBeenCalled();
    expect(promoService.updatePromo).not.toHaveBeenCalled();
  });

  it('una promo che non esiste risponde 404 senza chiamare Istanta', async () => {
    const ripristina = correggoAttivo('http://127.0.0.1:61991');
    const { app, promoService } = createApp(istantaOk, { data: null, status: 404 }, null);

    const res = await request(app).put('/api/promo/p1').send({ validita_dal: '2026-11-08T00:00:00.000Z' });
    ripristina();

    expect(res.status).toBe(404);
    expect(ServerUtils.sendToFICOApi).not.toHaveBeenCalled();
    expect(promoService.updatePromo).not.toHaveBeenCalled();
  });
});
