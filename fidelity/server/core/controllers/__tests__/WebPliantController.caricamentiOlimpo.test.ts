import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Spec gestione-file-caricati: i file del WebPliant (video, foto) vanno su Olimpo con il passaporto
// dell'utente. Prima partivano con la chiave privata della sessione, che Olimpo non riconosce come
// passaporto: il video, su una rotta che vuole il passaporto, veniva rifiutato.

/** La sessione finta del test: utente e permessi. */
type RichiestaDiProva = Request & { session?: { id_utente?: string; permessi?: string[] } };

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (req: RichiestaDiProva, res: Response, next: NextFunction) => (req.session?.id_utente ? next() : res.status(401).end()),
}));

vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codice: string) => (req: RichiestaDiProva, _res: Response, next: NextFunction) =>
    (req.session?.permessi ?? []).includes(codice) ? next() : next(Object.assign(new Error('Permesso negato'), { httpStatus: 403 })),
}));

// Installazione senza cliente, qualunque sia il CLIENT_ID dell'ambiente
vi.mock('../../services/configPerGdo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/configPerGdo')>()),
  idGdoCliente: async () => null,
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../http/olimpo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../http/olimpo')>()),
  inviaFormDataAOlimpo: vi.fn(),
}));

import { ErroreRispostaOlimpo, inviaFormDataAOlimpo } from '../../http/olimpo';
import type { IGdoService } from '../../interfaces/IGdoService';
import type { IWebPliantService } from '../../interfaces/IWebPliantService';
import { ServerUtils } from '../../utils/ServerUtils';
import { WebPliantController } from '../WebPliantController';

const invia = vi.mocked(inviaFormDataAOlimpo);

const VIDEO = 'data:video/mp4;base64,AAAAIGZ0eXA=';
const IMMAGINE = 'data:image/png;base64,iVBORw0KGgo=';

/** Un workspace con un video e un'immagine da caricare. */
const workspaceConFile = () => ({
  idWorkspace: 'w1',
  nomeWorkspace: 'Volantino',
  webpliant: [{
    struttura: [
      { id: 's-video', type: 'video', content: { srcDesktop: VIDEO } },
      { id: 's-foto', type: 'image', content: { src: IMMAGINE } },
    ],
  }],
});

function createApp() {
  const webPliantService = { creaWebPliantWorkspace: vi.fn().mockResolvedValue({ ok: true }) };
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { session: { id_utente: 'u1', permessi: ['webpliant.configura'], private_key: 'chiave-privata' } });
    next();
  });
  new WebPliantController(webPliantService as unknown as IWebPliantService, {} as unknown as IGdoService).registerRoutes(app);
  return { app, webPliantService };
}

/** Olimpo accetta: risposta del video o della foto a seconda della rotta. */
function olimpoAccetta() {
  invia.mockImplementation(async (percorso: string) => (percorso === '/materiali/uploadVideoBase'
    ? { status: 200, data: { esito: true, content: { id: 's-video', file: 'video-guid', device: 'desktop', type: 'video' } } }
    : { status: 200, data: { esito: true, record: { guidId: 'foto-guid' } } }) as never);
}

let passaporto: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  passaporto = vi.spyOn(ServerUtils, 'getPassportFromOlympo').mockResolvedValue('chiave-pubblica');
  vi.spyOn(ServerUtils, 'CREA_ATTIVITA').mockResolvedValue(undefined as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  invia.mockReset();
});

describe('salvataggio del workspace WebPliant: file su Olimpo', () => {
  it('video e foto partono con il passaporto dell\'utente, chiesto una volta sola, e il workspace punta ai file caricati', async () => {
    olimpoAccetta();
    const { app, webPliantService } = createApp();

    const res = await request(app).post('/api/salva_workspace_webpliant').send(workspaceConFile());

    expect(res.status).toBe(200);
    expect(invia.mock.calls.map(([percorso, , autorizzazione]) => [percorso, autorizzazione]).sort()).toEqual([
      ['/foto/uploadFotoWebPliant', 'Bearer chiave-pubblica'],
      ['/materiali/uploadVideoBase', 'Bearer chiave-pubblica'],
    ]);
    expect(passaporto).toHaveBeenCalledOnce();
    const [salvato] = webPliantService.creaWebPliantWorkspace.mock.calls[0];
    const [video, foto] = salvato.webpliant[0].struttura;
    expect(video.content.srcDesktop).toContain('guidId=video-guid');
    expect(foto.content.src).toContain('guidId=foto-guid');
  });

  it('senza file nuovi il passaporto non si chiede', async () => {
    const { app, webPliantService } = createApp();

    const res = await request(app).post('/api/salva_workspace_webpliant').send({ idWorkspace: 'w1', webpliant: [{ struttura: [] }] });

    expect(res.status).toBe(200);
    expect(invia).not.toHaveBeenCalled();
    expect(passaporto).not.toHaveBeenCalled();
    expect(webPliantService.creaWebPliantWorkspace).toHaveBeenCalledOnce();
  });

  it('senza passaporto i file partono comunque, senza Authorization', async () => {
    passaporto.mockRejectedValue(new Error('Olimpo non raggiungibile'));
    olimpoAccetta();
    const { app, webPliantService } = createApp();

    const res = await request(app).post('/api/salva_workspace_webpliant').send(workspaceConFile());

    expect(res.status).toBe(200);
    expect(invia.mock.calls.map(([, , autorizzazione]) => autorizzazione)).toEqual([null, null]);
    expect(webPliantService.creaWebPliantWorkspace).toHaveBeenCalledOnce();
  });

  it('Olimpo rifiuta il video: errore chiaro e workspace non salvato', async () => {
    invia.mockImplementation(async (percorso: string) => {
      if (percorso === '/materiali/uploadVideoBase') throw new ErroreRispostaOlimpo(percorso, 401);
      return { status: 200, data: { esito: true, record: { guidId: 'foto-guid' } } } as never;
    });
    const { app, webPliantService } = createApp();

    const res = await request(app).post('/api/salva_workspace_webpliant').send(workspaceConFile());

    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).toContain('Olimpo non ha salvato un file della pagina');
    expect(webPliantService.creaWebPliantWorkspace).not.toHaveBeenCalled();
  });
});
