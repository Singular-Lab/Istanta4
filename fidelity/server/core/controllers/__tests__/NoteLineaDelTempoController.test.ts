import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIPO_UTENTI } from '../../../../lib/enums';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../../../lib/errors';
import type { NotaLineaDelTempo } from '../../../../lib/note/note';
import type { INoteLineaDelTempoService } from '../../interfaces/INoteLineaDelTempoService';

// Le API delle note sulla linea del tempo (spec note-linea-del-tempo): uno fra "volantini.visualizza"
// e "kit_runtime.visualizza", l'utente e la GDO della sessione passati al servizio (Superadmin senza
// GDO: tutte), gli esiti HTTP, il Registro Audit e l'avviso alle pagine aperte della GDO della nota.

const permessi = vi.hoisted(() => ({ concessi: new Set<string>() }));
const anagrafica = vi.hoisted(() => ({ idGdo: null as string | null }));

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: (_req: Request, _res: Response, next: NextFunction) => next(),
}));

vi.mock('../../middleware/permissionGuard', () => ({
  permissionGuard: (codici: string | string[]) => (_req: Request, res: Response, next: NextFunction) => {
    const elenco = Array.isArray(codici) ? codici : [codici];
    if (elenco.some(codice => permessi.concessi.has(codice))) {
      next();
      return;
    }
    res.status(403).json({ codici: elenco });
  },
}));

vi.mock('../../logger', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../models', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  UtentiGDO: { findOne: vi.fn(async () => (anagrafica.idGdo ? { id_gdo_utentegdo: anagrafica.idGdo, id_ruolo_utente_gdo: null } : null)) },
}));

vi.mock('../../../ws-server', () => ({ emitToClients: vi.fn() }));

import { cambioDatiRealtime, type Emetti, EVENTO_DATI_CAMBIATI } from '../../middleware/cambioDatiRealtime';
import { AuditLogService } from '../../services/AuditLogService';
import { NoteLineaDelTempoController } from '../NoteLineaDelTempoController';

const GDO_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const GDO_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MARIO = '11111111-1111-4111-8111-111111111111';
const ID_NOTA = '00000000-0000-4000-8000-000000000001';
const PROMO = 'b0000000-0000-4000-8000-00000000000b';

const NOTA: NotaLineaDelTempo = {
  id: ID_NOTA,
  idGdo: GDO_A,
  nomeGdo: null,
  idPromo: null,
  giorno: '2027-03-15',
  testo: 'Inventario',
  autore: 'Mario Rossi',
  creataIl: '2027-03-01T09:00:00.000Z',
  modificataIl: null,
  modificabile: true,
  eliminabile: true,
};

function creaApp({ tipo = TIPO_UTENTI.GDO, idUtente = MARIO as string | null } = {}) {
  const servizio = {
    leggi: vi.fn(async () => ({ note: [NOTA] })),
    crea: vi.fn(async () => NOTA),
    modifica: vi.fn(async () => NOTA),
    elimina: vi.fn(async () => NOTA),
  } satisfies INoteLineaDelTempoService;
  const audit = { entityChanged: vi.fn(), configurationChanged: vi.fn() };
  vi.spyOn(AuditLogService, 'getInstance').mockReturnValue(audit as unknown as AuditLogService);
  const emetti = vi.fn<Emetti>();

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = (idUtente ? { id_utente: idUtente, tipo_utente: tipo } : {}) as Request['session'];
    next();
  });
  // Come in middlewares.ts: l'avviso dei cambi di dati vale per tutte le API
  app.use('/api/', cambioDatiRealtime(emetti));
  new NoteLineaDelTempoController(servizio).registerRoutes(app);
  return { app, servizio, audit, emetti };
}

beforeEach(() => {
  vi.clearAllMocks();
  permessi.concessi = new Set(['volantini.visualizza']);
  anagrafica.idGdo = GDO_A;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('permessi e sessione', () => {
  it('basta uno fra volantini.visualizza (Calendario promo) e kit_runtime.visualizza (Pianificazione promo)', async () => {
    const { app } = creaApp();

    expect((await request(app).get('/api/note-linea-del-tempo?dal=2027-03-01&al=2027-03-31')).status).toBe(200);

    permessi.concessi = new Set(['kit_runtime.visualizza']);
    expect((await request(app).post('/api/note-linea-del-tempo').send({ giorno: '2027-03-15', testo: 'x' })).status).toBe(201);
  });

  it('senza nessuno dei due permessi: 403 su tutte le rotte, il servizio non viene chiamato', async () => {
    permessi.concessi = new Set(['materiali.visualizza']);
    const { app, servizio } = creaApp();

    const risposte = await Promise.all([
      request(app).get('/api/note-linea-del-tempo?dal=2027-03-01&al=2027-03-31'),
      request(app).post('/api/note-linea-del-tempo').send({ giorno: '2027-03-15', testo: 'x' }),
      request(app).patch(`/api/note-linea-del-tempo/${ID_NOTA}`).send({ testo: 'x' }),
      request(app).delete(`/api/note-linea-del-tempo/${ID_NOTA}`),
    ]);

    expect(risposte.map(r => r.status)).toEqual([403, 403, 403, 403]);
    expect(risposte[0].body.codici).toEqual(['volantini.visualizza', 'kit_runtime.visualizza']);
    expect(servizio.leggi).not.toHaveBeenCalled();
    expect(servizio.crea).not.toHaveBeenCalled();
  });

  it('senza un utente nella sessione: 401', async () => {
    const { app, servizio } = creaApp({ idUtente: null });

    expect((await request(app).post('/api/note-linea-del-tempo').send({ giorno: '2027-03-15', testo: 'x' })).status).toBe(401);
    expect(servizio.crea).not.toHaveBeenCalled();
  });

  it('un utente della GDO: il servizio riceve l\'utente e la sua GDO, mai quella indicata nella richiesta', async () => {
    const { app, servizio } = creaApp();

    await request(app).get(`/api/note-linea-del-tempo?dal=2027-03-01&al=2027-03-31&gdo=${GDO_B}`);

    expect(servizio.leggi).toHaveBeenCalledWith(
      { dal: '2027-03-01', al: '2027-03-31', promo: undefined },
      { idUtente: MARIO, superadmin: false, ambito: { idGdo: GDO_A } }
    );
  });

  it('il Superadmin senza GDO: tutte le GDO', async () => {
    anagrafica.idGdo = null;
    const { app, servizio } = creaApp({ tipo: TIPO_UTENTI.SUPERADMIN });

    await request(app).get(`/api/note-linea-del-tempo?promo=${PROMO}`);

    expect(servizio.leggi).toHaveBeenCalledWith(
      { dal: undefined, al: undefined, promo: PROMO },
      { idUtente: MARIO, superadmin: true, ambito: 'tutte' }
    );
  });

  it('un utente senza GDO: nessuna', async () => {
    anagrafica.idGdo = null;
    const { app, servizio } = creaApp();

    await request(app).get('/api/note-linea-del-tempo?dal=2027-03-01&al=2027-03-31');

    expect(servizio.leggi).toHaveBeenCalledWith(
      { dal: '2027-03-01', al: '2027-03-31', promo: undefined },
      { idUtente: MARIO, superadmin: false, ambito: 'nessuna' }
    );
  });
});

describe('risposte', () => {
  it('GET risponde con { note }', async () => {
    const { app } = creaApp();

    const risposta = await request(app).get('/api/note-linea-del-tempo?dal=2027-03-01&al=2027-03-31');

    expect(risposta.status).toBe(200);
    expect(risposta.body).toEqual({ note: [NOTA] });
  });

  it('POST: 201 con la nota; il corpo arriva al servizio com\'e\'', async () => {
    const { app, servizio } = creaApp();

    const risposta = await request(app).post('/api/note-linea-del-tempo').send({ idPromo: PROMO, testo: 'Bozza in ritardo' });

    expect(risposta.status).toBe(201);
    expect(risposta.body).toEqual(NOTA);
    expect(servizio.crea).toHaveBeenCalledWith({ idPromo: PROMO, testo: 'Bozza in ritardo' }, expect.objectContaining({ idUtente: MARIO }));
  });

  it('PATCH: 200 con la nota modificata', async () => {
    const { app, servizio } = creaApp();
    servizio.modifica.mockResolvedValueOnce({ ...NOTA, testo: 'Nuovo', modificataIl: '2027-03-02T10:00:00.000Z' });

    const risposta = await request(app).patch(`/api/note-linea-del-tempo/${ID_NOTA}`).send({ testo: 'Nuovo' });

    expect(risposta.status).toBe(200);
    expect(risposta.body).toMatchObject({ testo: 'Nuovo', modificataIl: '2027-03-02T10:00:00.000Z' });
    expect(servizio.modifica).toHaveBeenCalledWith(ID_NOTA, { testo: 'Nuovo' }, expect.objectContaining({ idUtente: MARIO }));
  });

  it('DELETE: 204 senza corpo', async () => {
    const { app, servizio } = creaApp();

    const risposta = await request(app).delete(`/api/note-linea-del-tempo/${ID_NOTA}`);

    expect(risposta.status).toBe(204);
    expect(risposta.text).toBe('');
    expect(servizio.elimina).toHaveBeenCalledWith(ID_NOTA, expect.objectContaining({ idUtente: MARIO }));
  });

  it('gli errori del servizio diventano 400, 403 e 404 con il loro messaggio', async () => {
    const { app, servizio } = creaApp();
    servizio.crea.mockRejectedValueOnce(new BadRequestError({ message: 'Scrivi il testo della nota.' }));
    servizio.modifica.mockRejectedValueOnce(new ForbiddenError({ message: 'Solo chi ha scritto la nota può cambiarne il testo.' }));
    servizio.elimina.mockRejectedValueOnce(new NotFoundError({ message: 'Nota non trovata.', entityType: 'nota_linea_del_tempo' }));

    const scrittura = await request(app).post('/api/note-linea-del-tempo').send({ giorno: '2027-03-15', testo: ' ' });
    const modifica = await request(app).patch(`/api/note-linea-del-tempo/${ID_NOTA}`).send({ testo: 'x' });
    const eliminazione = await request(app).delete(`/api/note-linea-del-tempo/${ID_NOTA}`);

    expect([scrittura.status, scrittura.body.message]).toEqual([400, 'Scrivi il testo della nota.']);
    expect([modifica.status, modifica.body.message]).toEqual([403, 'Solo chi ha scritto la nota può cambiarne il testo.']);
    expect([eliminazione.status, eliminazione.body.message]).toEqual([404, 'Nota non trovata.']);
  });
});

describe('Registro Audit e avviso alle pagine aperte', () => {
  it('scrittura, modifica ed eliminazione finiscono nel Registro Audit con la nota', async () => {
    const { app, audit } = creaApp();

    await request(app).post('/api/note-linea-del-tempo').send({ giorno: '2027-03-15', testo: 'Inventario' });
    await request(app).patch(`/api/note-linea-del-tempo/${ID_NOTA}`).send({ testo: 'Inventario' });
    await request(app).delete(`/api/note-linea-del-tempo/${ID_NOTA}`);

    const destinazione = { type: 'NotaLineaDelTempo', id: ID_NOTA };
    const dettagli = { idGdo: GDO_A, idPromo: null, giorno: '2027-03-15' };
    expect(audit.entityChanged.mock.calls.map(c => c.slice(1))).toEqual([
      ['nota_linea_del_tempo', 'create', destinazione, dettagli],
      ['nota_linea_del_tempo', 'update', destinazione, dettagli],
      ['nota_linea_del_tempo', 'delete', destinazione, { ...dettagli, autore: 'Mario Rossi', testo: 'Inventario' }],
    ]);
  });

  it('una lettura o una scrittura rifiutata non lascia traccia e non avvisa nessuno', async () => {
    const { app, servizio, audit, emetti } = creaApp();
    servizio.modifica.mockRejectedValueOnce(new ForbiddenError({ message: 'no' }));

    await request(app).get('/api/note-linea-del-tempo?dal=2027-03-01&al=2027-03-31');
    await request(app).patch(`/api/note-linea-del-tempo/${ID_NOTA}`).send({ testo: 'x' });

    expect(audit.entityChanged).not.toHaveBeenCalled();
    expect(emetti).not.toHaveBeenCalled();
  });

  it('l\'avviso va alla GDO della nota con la risorsa "note-linea-del-tempo", anche per il Superadmin senza GDO', async () => {
    anagrafica.idGdo = null;
    const { app, servizio, emetti } = creaApp({ tipo: TIPO_UTENTI.SUPERADMIN });
    servizio.crea.mockResolvedValueOnce({ ...NOTA, idGdo: GDO_B, nomeGdo: 'Coop', giorno: null, idPromo: PROMO });

    expect((await request(app).post('/api/note-linea-del-tempo').send({ idPromo: PROMO, testo: 'x' })).status).toBe(201);

    expect(emetti).toHaveBeenCalledWith(
      EVENTO_DATI_CAMBIATI,
      { risorsa: 'note-linea-del-tempo', azione: 'creato', id: null, origine: null },
      `gdo:${GDO_B}`
    );
  });

  it('modifica ed eliminazione avvisano con l\'id della nota', async () => {
    const { app, emetti } = creaApp();

    await request(app).delete(`/api/note-linea-del-tempo/${ID_NOTA}`);

    expect(emetti).toHaveBeenCalledWith(
      EVENTO_DATI_CAMBIATI,
      { risorsa: 'note-linea-del-tempo', azione: 'eliminato', id: ID_NOTA, origine: null },
      `gdo:${GDO_A}`
    );
  });
});
