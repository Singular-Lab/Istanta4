import express, { type NextFunction } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TIPO_UTENTI } from '../../../../lib/enums';
import { UnauthorizedError } from '../../../../lib/errors';

const audit = vi.hoisted(() => ({ loginSuccess: vi.fn() }));
const ambito = vi.hoisted(() => ({ leggi: vi.fn() }));

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: unknown, _res: unknown, next: NextFunction) => next(),
}));
vi.mock('../../middleware/rateLimiter', () => ({
  authRateLimiter: (_req: unknown, _res: unknown, next: NextFunction) => next(),
}));
vi.mock('../../services/AuditLogService', () => ({
  AuditLogService: { getInstance: () => audit },
}));
vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../accessi/contestoAccesso', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../accessi/contestoAccesso')>(),
  ambitoGdoDellaRichiesta: (...argomenti: unknown[]) => ambito.leggi(...argomenti),
}));

import { HubController } from '../HubController';

const INDIRIZZO = '/api/auth/conadcno/volantini?codicePromo=P2620&codiceCanale=SS&codiceArea=TO';
const CODICI = { codicePromo: 'P2620', codiceCanale: 'SS', codiceArea: 'TO' };
const PAGINA = '/volantini/promozioni/p1?canale=c1&area=a1';
const ENTRA = { codice: 'entra_id', tipo: 'oidc', attivo: true, config_server: {}, ruoli_ammessi: null };

function createApp(opzioni: { sessione?: Record<string, unknown>; provider?: unknown[]; altroCliente?: boolean } = {}) {
  const session: Record<string, unknown> = {
    ...opzioni.sessione,
    // Come express-session: i dati di prima non passano alla sessione nuova
    regenerate: (cb: (err?: unknown) => void) => {
      for (const nome of Object.keys(session)) {
        if (typeof session[nome] !== 'function') delete session[nome];
      }
      cb();
    },
    save: (cb: (err?: unknown) => void) => cb(),
  };
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { session });
    next();
  });

  const oidcService = {
    generateAuthorizeParams: vi.fn().mockResolvedValue({
      params: {
        authorize_url: 'https://login.microsoftonline.com/t1/oauth2/v2.0/authorize', client_id: 'cid',
        redirect_uri: 'https://fp.esempio.it/api/auth/oidc/callback', scope: 'openid', state: 'stato-1', nonce: 'nonce-1',
        code_challenge: 'sfida', code_challenge_method: 'S256',
      },
      state: 'stato-1', nonce: 'nonce-1', code_verifier: 'verifier-1',
    }),
    exchangeCodeForTokens: vi.fn().mockResolvedValue({ id_token: 'token' }),
    validateIdToken: vi.fn().mockResolvedValue({ sub: 's1', email: 'mario@esempio.it' }),
  };
  const repository = {
    findAllActive: vi.fn().mockResolvedValue(opzioni.provider ?? [{ codice: 'email_password', tipo: 'internal' }, ENTRA]),
    findByCode: vi.fn().mockResolvedValue(ENTRA),
  };
  const paginaCollegamentoVolantini = vi.fn().mockResolvedValue(PAGINA);
  const agenziaLib = {
    parseUtenteOIDC: vi.fn().mockResolvedValue({ id: 'u1', email: 'mario@esempio.it', tipo_utente: TIPO_UTENTI.MARKETING }),
    ...(opzioni.altroCliente ? {} : { paginaCollegamentoVolantini }),
  };
  const userService = { verificaAccountAttivo: vi.fn().mockResolvedValue(undefined) };

  new HubController(
    {} as never, {} as never, {} as never, undefined, userService as never, oidcService as never, repository as never, agenziaLib as never
  ).registerRoutes(app);

  return { app, session, agenziaLib, paginaCollegamentoVolantini };
}

const callback = (app: express.Express) => request(app).get('/api/auth/oidc/callback?code=c1&state=stato-1');

describe('HubController - collegamento esterno CONAD CNO', () => {
  beforeEach(() => {
    audit.loginSuccess.mockReset();
    ambito.leggi.mockReset().mockResolvedValue({ idGdo: 'gdo-1' });
  });

  it('senza sessione apre Entra ID con il redirect_uri registrato e, dopo l\'accesso, la pagina dei codici', async () => {
    const { app, session, paginaCollegamentoVolantini } = createApp();

    const avvio = await request(app).get(INDIRIZZO);
    const entra = new URL(avvio.headers.location);
    expect(avvio.status).toBe(302);
    expect(entra.origin).toBe('https://login.microsoftonline.com');
    expect(entra.searchParams.get('redirect_uri')).toBe('https://fp.esempio.it/api/auth/oidc/callback');
    expect(entra.searchParams.get('state')).toBe('stato-1');
    expect(paginaCollegamentoVolantini).not.toHaveBeenCalled();

    const ritorno = await callback(app);
    expect(ritorno.headers.location).toBe(PAGINA);
    expect(paginaCollegamentoVolantini).toHaveBeenCalledWith(CODICI, { idGdo: 'gdo-1' });
    expect(session.id_utente).toBe('u1');
    expect(session.oidc_collegamento_volantini).toBeUndefined();
    expect(audit.loginSuccess).toHaveBeenCalledWith(expect.anything(), 'u1', TIPO_UTENTI.MARKETING, 'login_collegamento_conadcno');
  });

  it('con una sessione valida va dritto alla pagina', async () => {
    const { app } = createApp({ sessione: { id_utente: 'u1', tipo_utente: TIPO_UTENTI.GDO, lastActivity: new Date() } });

    expect((await request(app).get(INDIRIZZO)).headers.location).toBe(PAGINA);
  });

  it('con una sessione scaduta per inattivita\' ripassa da Entra ID', async () => {
    const ieri = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const { app } = createApp({ sessione: { id_utente: 'u1', tipo_utente: TIPO_UTENTI.GDO, lastActivity: ieri } });

    expect((await request(app).get(INDIRIZZO)).headers.location).toMatch(/^https:\/\/login\.microsoftonline\.com\//);
  });

  it('scarta i codici vuoti, ripetuti o troppo lunghi', async () => {
    const { app, session } = createApp();

    await request(app).get(`/api/auth/conadcno/volantini?codicePromo=${'x'.repeat(101)}&codiceCanale=%20&codiceArea=TO&codiceArea=EM`);

    expect(session.oidc_collegamento_volantini).toEqual({});
  });

  it('per gli altri clienti la risorsa non esiste', async () => {
    const { app, session } = createApp({ altroCliente: true });

    expect((await request(app).get(INDIRIZZO)).status).toBe(404);
    expect(session.oidc_state).toBeUndefined();
  });

  it('senza un metodo OIDC attivo porta al login con il motivo', async () => {
    const { app } = createApp({ provider: [{ codice: 'email_password', tipo: 'internal' }] });

    expect((await request(app).get(INDIRIZZO)).headers.location).toMatch(/^\/login\?reason=oidc_error/);
  });

  it('un accesso rifiutato non apre la sessione', async () => {
    const { app, session, agenziaLib } = createApp();
    agenziaLib.parseUtenteOIDC.mockRejectedValue(new UnauthorizedError({ message: 'ruolo non riconosciuto' }));

    await request(app).get(INDIRIZZO);

    expect((await callback(app)).headers.location).toMatch(/^\/login\?reason=oidc_access_denied/);
    expect(session.id_utente).toBeUndefined();
  });

  it('se la pagina non si ricava dai codici l\'accesso resta e apre Volantini Attivi', async () => {
    const { app, session, paginaCollegamentoVolantini } = createApp();
    paginaCollegamentoVolantini.mockRejectedValue(new Error('database non raggiungibile'));

    await request(app).get(INDIRIZZO);

    expect((await callback(app)).headers.location).toBe('/volantini/attivi');
    expect(session.id_utente).toBe('u1');
  });

  it('un accesso dalla pagina di login non riusa un collegamento rimasto a meta\'', async () => {
    const { app } = createApp();
    await request(app).get(INDIRIZZO);

    const login = await request(app).get('/api/auth/oidc/authorize/entra_id');

    expect(JSON.stringify(login.body)).toContain('https://login.microsoftonline.com/');
    expect((await callback(app)).headers.location).toBe('/hub');
    expect(audit.loginSuccess).toHaveBeenCalledWith(expect.anything(), 'u1', TIPO_UTENTI.MARKETING, undefined);
  });
});
