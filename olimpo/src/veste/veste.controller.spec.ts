import { UnprocessableEntityException } from '@nestjs/common';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import * as sharp from 'sharp';
import { TurnoPieno } from './turno';
import { VesteController } from './veste.controller';
import { VesteService } from './veste.service';

const ID = '3f2b8c1e-0a4d-4e57-9b61-2d7c5a9e8f10';

/** Le due rotte viste da chi le chiama, con un servizio finto: la lettura vera è in processo.spec.ts. */
describe('veste: le due rotte', () => {
  let app: NestFastifyApplication;
  const veste = { elementi: jest.fn(), estratto: jest.fn() };

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ controllers: [VesteController], providers: [{ provide: VesteService, useValue: veste }] }).compile();
    app = modulo.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(() => app.close());
  beforeEach(() => jest.resetAllMocks());

  const chiedi = (rotta: string, query: Record<string, string>) => app.inject({ method: 'GET', url: `/veste/${rotta}`, query });

  it('elementiPagina risponde con il JSON letto dal servizio', async () => {
    veste.elementi.mockResolvedValue(Buffer.from('{"proporzione":1.5,"elementi":[]}'));
    const risposta = await chiedi('elementiPagina', { id: ID, page: '2', proporzione: '1.5' });
    expect(risposta.statusCode).toBe(200);
    expect(risposta.headers).toMatchObject({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    expect(risposta.json()).toEqual({ proporzione: 1.5, elementi: [] });
    expect(veste.elementi).toHaveBeenCalledWith({ id: ID, pagina: 2, proporzione: 1.5 });
  });

  it('estrattoPagina risponde con il WebP e le sue misure', async () => {
    const webp = await sharp({ create: { width: 60, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).webp().toBuffer();
    veste.estratto.mockResolvedValue(webp);
    const risposta = await chiedi('estrattoPagina', { id: ID, page: '1', elementi: '3-5,9', larghezza: '600' });
    expect(risposta.statusCode).toBe(200);
    expect(risposta.headers).toMatchObject({ 'content-type': 'image/webp', 'x-larghezza': '60', 'x-altezza': '20' });
    expect(risposta.rawPayload.equals(webp)).toBe(true);
    expect(veste.estratto).toHaveBeenCalledWith({ id: ID, pagina: 1, proporzione: null }, { elementi: [3, 4, 5, 9], larghezza: 600 });
  });

  it.each([
    ['elementiPagina', { id: 'x', page: '1' }],
    ['elementiPagina', { id: ID, page: '0' }],
    ['elementiPagina', { id: ID, page: '1', proporzione: '9' }],
    ['estrattoPagina', { id: ID, page: '1', larghezza: '600' }],
    ['estrattoPagina', { id: ID, page: '1', elementi: '1', larghezza: '800' }],
  ])('parametri non validi, 400 senza leggere niente: %s %j', async (rotta, query) => {
    const risposta = await chiedi(rotta, query as Record<string, string>);
    expect(risposta.statusCode).toBe(400);
    expect(risposta.json()).toMatchObject({ esito: false, content: null, error: expect.stringContaining('non valid') });
    expect(veste.elementi).not.toHaveBeenCalled();
    expect(veste.estratto).not.toHaveBeenCalled();
  });

  it('una pagina non leggibile è un 422 con il motivo; la coda piena un 503 con Retry-After', async () => {
    veste.elementi.mockRejectedValueOnce(new UnprocessableEntityException('La pagina è troppo pesante'));
    const nonLeggibile = await chiedi('elementiPagina', { id: ID, page: '1' });
    expect([nonLeggibile.statusCode, nonLeggibile.json().error]).toEqual([422, 'La pagina è troppo pesante']);
    expect(nonLeggibile.headers['retry-after']).toBeUndefined();

    veste.elementi.mockRejectedValueOnce(new TurnoPieno());
    const piena = await chiedi('elementiPagina', { id: ID, page: '1' });
    expect([piena.statusCode, piena.headers['retry-after']]).toEqual([503, '10']);
  });

  it('un errore non previsto è un 500 che non racconta i percorsi del server', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    veste.elementi.mockRejectedValueOnce(new Error('ENOSPC: /percorso/segreto'));
    const risposta = await chiedi('elementiPagina', { id: ID, page: '1' });
    expect(risposta.statusCode).toBe(500);
    expect(risposta.body).not.toContain('segreto');
  });
});
