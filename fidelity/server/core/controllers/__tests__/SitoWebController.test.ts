import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIPO_UTENTI } from '../../../../lib/enums';
import { NotFoundError } from '../../../../lib/errors';
import { apiSito, CAMPO_IMMAGINE } from '../../../../lib/sitoWeb/percorsi';
import type { IAgenziaLib } from '../../agenzia_lib/types';
import type { IEdizioneWebService } from '../../interfaces/IEdizioneWebService';
import type { ISitoWebService } from '../../interfaces/ISitoWebService';

// Le API della pagina Sito web (rotte e permessi in lib/sitoWeb/percorsi.ts): il permesso di ogni rotta, la
// GDO del cliente, i 404, il Registro Audit, l'avviso alle altre pagine e il caricamento delle immagini.

const finti = vi.hoisted(() => ({ concessi: new Set<string>(), cliente: null as string | null, invia: vi.fn() }));

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: Request, _res: Response, next: NextFunction) => next(),
}));

vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codici: string | string[]) => (_req: Request, res: Response, next: NextFunction) => {
    const elenco = Array.isArray(codici) ? codici : [codici];
    if (elenco.some(codice => finti.concessi.has(codice))) return next();
    res.status(403).json({ codici: elenco });
  },
}));

vi.mock('../../logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../../../ws-server', () => ({ emitToClients: vi.fn() }));
vi.mock('../../services/configPerGdo', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  idGdoCliente: async () => finti.cliente,
}));
vi.mock('../../http/olimpo', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  inviaFormDataAOlimpo: (...argomenti: unknown[]) => finti.invia(...argomenti),
}));

import { cambioDatiRealtime, type Emetti, EVENTO_DATI_CAMBIATI } from '../../middleware/cambioDatiRealtime';
import { AuditLogService } from '../../services/AuditLogService';
import { SitoWebService } from '../../services/sitoWeb/SitoWebService';
import { ServerUtils } from '../../utils/ServerUtils';
import { SitoWebController } from '../SitoWebController';

const GDO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ALTRA_GDO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MARIO = '11111111-1111-4111-8111-111111111111';
const KIT = 'eeeeeeee-0000-4000-8000-000000000001';
const INDIRIZZO = 'ffffffff-0000-4000-8000-000000000001';

const CURA = 'webpliant.cura_sito';
const IMPOSTA = 'impostazioni.modifica_generali';
const VISUALIZZA = 'webpliant.visualizza';
const CONFIGURA = 'webpliant.configura';

const RISPOSTA = { ok: true };

type Metodo = 'get' | 'put' | 'patch' | 'post';
/** Rotta, metodo del servizio con i suoi argomenti e permessi: ne basta uno. */
const ROTTE: ReadonlyArray<[Metodo, string, keyof ISitoWebService, unknown[], string[]]> = [
  ['get', apiSito.impostazioni, 'impostazioni', [GDO], [CURA, IMPOSTA]],
  ['put', apiSito.impostazioni, 'salvaImpostazioni', [GDO, { versione: 1 }, MARIO], [IMPOSTA]],
  ['put', apiSito.stile, 'salvaStile', [GDO, { versione: 1 }, MARIO], [IMPOSTA]],
  ['get', apiSito.indirizzi, 'indirizzi', [GDO], [VISUALIZZA, CONFIGURA, CURA, IMPOSTA]],
  ['put', apiSito.indirizzo(INDIRIZZO), 'salvaPercorso', [GDO, INDIRIZZO, { versione: 1 }], [IMPOSTA]],
  ['get', apiSito.volantini, 'volantini', [GDO], [CURA]],
  ['patch', apiSito.volantino(KIT), 'modificaVolantino', [GDO, KIT, { versione: 1 }, MARIO], [CURA]],
  ['get', apiSito.ritocchi(KIT), 'ritocchi', [GDO, KIT], [CURA]],
  ['put', apiSito.ritocchi(KIT), 'salvaRitocchi', [GDO, KIT, { versione: 1 }, MARIO], [CURA]],
  ['get', apiSito.negozi, 'negozi', [GDO], [CURA, IMPOSTA]],
];
const SCRITTURE = ROTTE.filter(([metodo]) => metodo !== 'get');

const servizioFinto = (altro: Partial<ISitoWebService> = {}) =>
  ({ ...Object.fromEntries(ROTTE.map(([, , nome]) => [nome, vi.fn(async () => RISPOSTA)])), ...altro }) as unknown as ISitoWebService;

function creaApp(sito = servizioFinto()) {
  const audit = { entityChanged: vi.fn() };
  vi.spyOn(AuditLogService, 'getInstance').mockReturnValue(audit as unknown as AuditLogService);
  const emetti = vi.fn<Emetti>();

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    // Il Superadmin non ha una GDO in sessione: vale quella del cliente
    req.session = { id_utente: MARIO, tipo_utente: TIPO_UTENTI.SUPERADMIN } as unknown as Request['session'];
    next();
  });
  // Come in middlewares.ts: l'avviso dei cambi di dati vale per tutte le API
  app.use('/api/', cambioDatiRealtime(emetti));
  new SitoWebController(sito).registerRoutes(app);
  // Gli errori del filtro dei file arrivano al gestore comune
  app.use((errore: { httpStatus?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
    res.status(errore.httpStatus ?? 500).json({ message: errore.message });
  });
  return { app, sito, audit, emetti };
}

const chiama = (app: express.Express, metodo: Metodo, percorso: string, query = '') => {
  const richiesta = request(app)[metodo](`/api${percorso}${query}`);
  return metodo === 'get' ? richiesta : richiesta.send({ versione: 1 });
};

beforeEach(() => {
  finti.concessi = new Set([CURA, IMPOSTA]);
  finti.cliente = GDO;
});

afterEach(() => {
  vi.restoreAllMocks();
  finti.invia.mockReset();
});

describe('rotte', () => {
  it.each(ROTTE)('%s %s chiama %s con la GDO del cliente e chiede il permesso', async (metodo, percorso, nome, argomenti, permessi) => {
    const { app, sito } = creaApp();

    finti.concessi = new Set([CURA, IMPOSTA, VISUALIZZA, CONFIGURA].filter(codice => !permessi.includes(codice)));
    expect((await chiama(app, metodo, percorso)).status).toBe(403);
    expect(sito[nome]).not.toHaveBeenCalled();

    for (const permesso of permessi) {
      finti.concessi = new Set([permesso]);
      const risposta = await chiama(app, metodo, percorso);
      expect([risposta.status, risposta.body]).toEqual([200, RISPOSTA]);
    }
    expect(sito[nome]).toHaveBeenCalledTimes(permessi.length);
    expect(sito[nome]).toHaveBeenLastCalledWith(...argomenti);
  });

  it.each(ROTTE)('%s %s: un\'altra GDO e\' un 404', async (metodo, percorso, nome) => {
    const { app, sito, audit, emetti } = creaApp();

    expect((await chiama(app, metodo, percorso, `?gdo=${ALTRA_GDO}`)).status).toBe(404);
    expect(sito[nome]).not.toHaveBeenCalled();
    expect(audit.entityChanged).not.toHaveBeenCalled();
    expect(emetti).not.toHaveBeenCalled();
  });

  it.each(SCRITTURE)('%s %s: ogni scrittura riuscita va nel Registro Audit e avvisa la GDO del sito', async (metodo, percorso) => {
    const { app, audit, emetti } = creaApp();

    await chiama(app, metodo, percorso);

    expect(audit.entityChanged).toHaveBeenCalledOnce();
    expect(audit.entityChanged.mock.calls[0].slice(1)).toEqual([
      'sito_web', 'update', { type: 'SitoWeb', id: percorso.match(/[0-9a-f-]{36}/)?.[0] ?? GDO }, { idGdo: GDO, sezione: expect.any(String) },
    ]);
    expect(emetti).toHaveBeenCalledExactlyOnceWith(EVENTO_DATI_CAMBIATI, expect.anything(), expect.stringContaining(GDO));
  });

  it('una scrittura rifiutata dal servizio non lascia tracce, e un id che non e\' un UUID e\' un 404', async () => {
    const salvaRitocchi = vi.fn(async () => { throw new NotFoundError({ message: 'Volantino non trovato.', entityType: 'sito_web' }); });
    const { app, sito, audit, emetti } = creaApp(servizioFinto({ salvaRitocchi }));

    expect((await chiama(app, 'put', apiSito.ritocchi(KIT))).status).toBe(404);
    expect((await chiama(app, 'patch', apiSito.volantino('1 OR 1=1'))).status).toBe(404);
    expect((await chiama(app, 'put', apiSito.indirizzo('non-un-id'))).status).toBe(404);

    expect(sito.modificaVolantino).not.toHaveBeenCalled();
    expect(sito.salvaPercorso).not.toHaveBeenCalled();
    expect(audit.entityChanged).not.toHaveBeenCalled();
    expect(emetti).not.toHaveBeenCalled();
  });
});

it('la composizione della pagina non c\'e\' piu\': le sue rotte sono un 404', async () => {
  const { app, emetti } = creaApp();
  const stati = [
    (await chiama(app, 'get', '/sito-web/pagina')).status,
    (await chiama(app, 'put', '/sito-web/pagina/bozza')).status,
    (await chiama(app, 'post', '/sito-web/pagina/pubblica')).status,
    (await chiama(app, 'post', '/sito-web/pagina/ripristina')).status,
  ];
  expect(stati).toEqual([404, 404, 404, 404]);
  expect(emetti).not.toHaveBeenCalled();
});

describe('immagini', () => {
  const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('resto')]);
  const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
  const carica = (app: express.Express, contenuto: Buffer, filename: string, contentType: string) =>
    request(app).post(`/api${apiSito.immagini}`).attach(CAMPO_IMMAGINE, contenuto, { filename, contentType });

  /** Il servizio vero: e' lui che guarda il contenuto del file. */
  const appConServizio = () => creaApp(new SitoWebService({} as IEdizioneWebService, {} as IAgenziaLib));

  beforeEach(() => {
    finti.invia.mockResolvedValue({ data: { record: { guidId: 'guid-foto' } }, status: 200 });
    vi.spyOn(ServerUtils, 'autorizzazioneOlimpo').mockResolvedValue('Bearer passaporto');
  });

  it('un\'immagine valida va su Olimpo con il passaporto dell\'utente e torna con il suo id', async () => {
    const { app } = appConServizio();

    const risposta = await carica(app, PNG, 'logo.png', 'image/png');

    expect(risposta.status).toBe(200);
    expect(risposta.body).toEqual({ id: expect.any(String), guid: 'guid-foto' });
    expect(finti.invia).toHaveBeenCalledExactlyOnceWith('/foto/uploadFotoWebPliant', expect.any(FormData), 'Bearer passaporto');
  });

  it('basta uno dei due permessi, senza nessuno e\' un 403', async () => {
    const { app } = appConServizio();
    const stato = async (permesso: string) => {
      finti.concessi = new Set([permesso]);
      return (await carica(app, PNG, 'logo.png', 'image/png')).status;
    };
    expect([await stato(CURA), await stato(IMPOSTA), await stato(VISUALIZZA)]).toEqual([200, 200, 403]);
  });

  it('rifiuta SVG dichiarati e travestiti, file troppo grandi e richieste senza file, senza chiamare Olimpo', async () => {
    const { app, audit } = appConServizio();

    const risposte = [
      await carica(app, SVG, 'logo.svg', 'image/svg+xml'),
      await carica(app, SVG, 'logo.png', 'image/png'),
      await carica(app, Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]), 'logo.png', 'image/png'),
      await request(app).post(`/api${apiSito.immagini}`),
    ];

    expect(risposte.map(({ status }) => status)).toEqual([400, 400, 400, 400]);
    expect(finti.invia).not.toHaveBeenCalled();
    expect(audit.entityChanged).not.toHaveBeenCalled();
  });
});
