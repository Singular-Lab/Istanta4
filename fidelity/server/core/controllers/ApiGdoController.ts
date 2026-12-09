import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { PERMESSI } from '../../../lib/accessi/catalogo';
import { BadRequestError } from '../../../lib/errors';
import { gdoOperativaPerRichiesta } from '../accessi/contestoAccesso';
import { BaseController } from '../base/BaseController';
import { log } from '../logger';
import { authMiddleware } from '../middleware/authMiddleware';
import { permissionGuard } from '../middleware/permissionGuard';
import { creaLimitiApiGdo, type ChiaveNelleLocals } from '../middleware/limiteApiGdo';
import type { ApiGdoService, ChiaveRiconosciuta } from '../services/ApiGdoService';
import type { StatisticheApiService } from '../services/StatisticheApiService';
import { FUNZIONI_CALCOLATE } from '../utils/campiCalcolatiApi';
import { ErroreApi, rispostaErrore } from '../utils/erroriApi';
import { corrisponde, etagDi } from '../utils/etagApi';
import { PREFISSO_API, VERSIONE_API } from '../utils/limitiApi';
import { CSP_INTERFACCIA } from '../utils/paginaInterfacciaApi';
import { interfacciaChiesta, leggiRichiesta } from '../utils/richiestaDatiApi';
import { costruisciSchemaOpenApi } from '../utils/schemaOpenApi';

const GESTIONE = permissionGuard(PERMESSI.API.GESTISCI_QUERY);

/** Elenchi da cui l'editor fa scegliere: template kit, tipi di export, campi disponibili. */
export interface OpzioniSorgenti {
  templates(): Promise<unknown[]>;
  tipiExport(): Promise<unknown[]>;
  campiReferenze(): Promise<unknown>;
  campiFile(): Promise<string[]>;
}

const origineDi = (req: Request): string => `${req.protocol}://${req.get('host')}`;

/**
 * La richiesta chiede la pagina dimostrativa al posto del JSON (interfaccia=true nell'indirizzo o nel corpo)?
 * Si guarda dopo eseguiDato, che ha già controllato il valore e che il dato abbia un'interfaccia.
 */
const vuoleInterfaccia = (req: Request): boolean => interfacciaChiesta(leggiRichiesta(req.body, req.query).interfaccia);

/** I parametri della chiamata come li ha mandati chi chiama, per la pagina dimostrativa. */
const parametriMandati = (req: Request): Record<string, unknown> => leggiRichiesta(req.body, req.query).parametri;

/** La pagina dimostrativa: HTML autonomo, senza script né risorse esterne (CSP_INTERFACCIA). */
const inviaPagina = (res: Response, html: string): void => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', CSP_INTERFACCIA);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(html);
};

/**
 * Chiavi della GDO e prova dei dati (spec fidelity/api-per-gdo). Chi ha il permesso lavora sempre e solo
 * sulla GDO della sua sessione; Superadmin e Agenzia possono indicarne un'altra con ?idGdo=.
 */
export class ApiGdoController extends BaseController {
  constructor(private readonly service: ApiGdoService, private readonly opzioni: OpzioniSorgenti) {
    super('/api/api-gdo');
  }

  protected setupRoutes(): void {
    const r = this.router;
    r.get('/catalogo', authMiddleware, GESTIONE, this.gestisci(async () => ({
      dati: this.service.catalogo(),
      funzioni: FUNZIONI_CALCOLATE,
    })));
    r.get('/opzioni-sorgenti', authMiddleware, GESTIONE, this.gestisci(async () => {
      const [templates, tipiExport, campiReferenze, campiFile] = await Promise.all([
        this.opzioni.templates(), this.opzioni.tipiExport(), this.opzioni.campiReferenze(), this.opzioni.campiFile(),
      ]);
      return { templates, tipiExport, campiReferenze, campiFile };
    }));

    r.get('/chiavi', authMiddleware, GESTIONE, this.gestisci(async (idGdo) => this.service.elencaChiavi(idGdo)));
    r.post('/chiavi', authMiddleware, GESTIONE, this.gestisci(async (idGdo, req) => this.service.generaChiave(idGdo, req.body), 201));
    r.get('/chiavi/:idChiave/uso', authMiddleware, GESTIONE, this.gestisci(async (idGdo, req) => this.service.usoChiave(idGdo, req.params.idChiave as string)));
    // Lo schema per chi genera un SDK: dalla pagina si scarica con la sessione, dall'esterno c'e' /api/v1/openapi.json
    r.get('/openapi', authMiddleware, GESTIONE, this.gestisci(async (_idGdo, req) => costruisciSchemaOpenApi(origineDi(req), this.service.datiDelCatalogo())));
    r.delete('/chiavi/:idChiave', authMiddleware, GESTIONE, this.gestisci(async (idGdo, req) => {
      await this.service.revocaChiave(idGdo, req.params.idChiave as string);
      return { revocata: true };
    }));

    // Prova con la sessione: la stessa richiesta di chi chiama con la chiave (stesso corpo, stessi controlli).
    // Con interfaccia=true la risposta porta anche la pagina dimostrativa, che la pagina Dati API mostra.
    r.post('/dati/:dato/prova', authMiddleware, GESTIONE, async (req: Request, res: Response): Promise<void> => {
      try {
        const idGdo = await gdoOperativaPerRichiesta(req, res, req.query.idGdo);
        if (!idGdo) throw new BadRequestError({ message: 'Scegli la GDO su cui lavorare' });
        const codice = req.params.dato as string;
        const esito = await this.service.eseguiDato(idGdo, codice, req.body, req.query, origineDi(req));
        const interfaccia = vuoleInterfaccia(req)
          ? this.service.paginaDimostrativa(codice, { dato: codice, ...esito, parametri: parametriMandati(req), prova: false })
          : undefined;
        res.json({ success: true, data: esito, ...(interfaccia !== undefined ? { interfaccia } : {}), timestamp: new Date().toISOString() });
      } catch (errore) {
        this.handleError(res, errore);
      }
    });
  }

  private gestisci(azione: (idGdo: string, req: Request) => Promise<unknown>, stato = 200) {
    return async (req: Request, res: Response): Promise<void> => {
      try {
        const idGdo = await gdoOperativaPerRichiesta(req, res, req.query.idGdo);
        if (!idGdo) throw new BadRequestError({ message: 'Scegli la GDO su cui lavorare' });
        const dati = await azione(idGdo, req);
        res.status(stato).json({ success: true, data: dati, timestamp: new Date().toISOString() });
      } catch (errore) {
        this.handleError(res, errore);
      }
    };
  }
}

/**
 * Le chiamate ai dati: GET o POST /api/v1/q/<dato>, con la chiave della GDO nell'intestazione x-api-key.
 * La chiave dice di quale GDO è la chiamata e con quali limiti; parametri del dato, campi, calcolati, ordine,
 * pagina o cursore, righe_per_pagina e dati collegati si mandano nell'indirizzo o, con POST, nel corpo
 * (utils/richiestaDatiApi.ts). Ogni risposta ha X-Request-Id e X-Fidelity-Api-Version; un errore ha il formato
 * stabile di utils/erroriApi.ts. Con interfaccia=true, per un dato che ne ha una, la risposta riuscita è la
 * pagina HTML dimostrativa delle stesse righe (utils/paginaInterfacciaApi.ts); senza, è il JSON di sempre.
 */
export class ApiGdoRuntimeController extends BaseController {
  constructor(
    private readonly service: ApiGdoService,
    private readonly statistiche: StatisticheApiService
  ) {
    super(PREFISSO_API);
  }

  protected setupRoutes(): void {
    const limiti = creaLimitiApiGdo((req, res, errore) => this.inviaErrore(req, res, errore));
    this.router.use(this.inizia.bind(this));
    this.router.use(this.riconosci.bind(this));
    this.router.use(...limiti);
    this.router.get('/:dato', this.rispondi.bind(this));
    this.router.post('/:dato', this.rispondi.bind(this));
  }

  /** Identificativo della richiesta, versione, e registrazione della statistica quando la risposta parte. */
  private inizia(req: Request, res: Response, next: NextFunction): void {
    const mandato = req.get('x-request-id');
    const richiestaId = mandato && /^[A-Za-z0-9_.-]{8,64}$/.test(mandato) ? mandato : randomUUID();
    const inizio = new Date();
    const dato = req.path.split('/').filter(Boolean)[0] ?? '';
    res.locals.richiestaId = richiestaId;
    res.locals.inizioChiamata = inizio;
    res.setHeader('X-Request-Id', richiestaId);
    res.setHeader('X-Fidelity-Api-Version', VERSIONE_API);
    res.on('finish', () => {
      const fine = new Date();
      const chiave = res.locals.chiaveApi as (ChiaveNelleLocals & { prefisso: string }) | undefined;
      const errore = res.locals.erroreApi as { codice: string; messaggio: string } | undefined;
      setImmediate(() => {
        this.statistiche.registraStatistica({
          endpoint: `${PREFISSO_API}/${dato}`,
          metodo: req.method,
          codice_risposta: res.statusCode,
          tempo_risposta_ms: fine.getTime() - inizio.getTime(),
          dimensione_risposta_bytes: Number(res.getHeader('content-length') ?? 0) || 0,
          ip_richiedente: req.ip || 'unknown',
          user_agent: req.get('User-Agent') || undefined,
          ruolo_utente: chiave ? `gdo:${chiave.idGdo}` : 'gdo:sconosciuta',
          api_key_utilizzata: chiave ? `${chiave.prefisso}...` : undefined,
          parametri_richiesta: JSON.stringify({ ...req.query, richiesta_id: richiestaId }),
          timestamp_richiesta: inizio,
          timestamp_risposta: fine,
          errore: errore ? `${errore.codice}: ${errore.messaggio}` : undefined,
        }).catch(err => log.error('Statistica della chiamata al dato non registrata', { errore: String(err) }));
      });
    });
    next();
  }

  /** Riconosce la chiave e controlla indirizzo IP e dato ammessi; mette la chiave in res.locals per i limiti. */
  private async riconosci(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const chiave = req.get('x-api-key') || req.get('api-key');
      if (!chiave) throw new ErroreApi(401, 'CHIAVE_MANCANTE', 'API Key richiesta: manda l\'intestazione x-api-key');
      const riconosciuta = await this.service.autenticaChiave(chiave);
      res.locals.chiaveApi = riconosciuta;
      const ip = (req.ip ?? '').replace(/^::ffff:/, '');
      if (riconosciuta.ipAmmessi.length > 0 && !riconosciuta.ipAmmessi.includes(ip)) {
        throw new ErroreApi(403, 'IP_NON_AMMESSO', 'Questa chiave non è abilitata per questo indirizzo IP');
      }
      const dato = String(req.path.split('/').filter(Boolean)[0] ?? '');
      if (riconosciuta.datiAmmessi.length > 0 && !riconosciuta.datiAmmessi.includes(dato)) {
        throw new ErroreApi(403, 'DATO_NON_PERMESSO', `Questa chiave non è abilitata per il dato ${dato}`, 'dato');
      }
      next();
    } catch (errore) {
      this.inviaErrore(req, res, errore);
    }
  }

  private inviaErrore(req: Request, res: Response, errore: unknown): void {
    const richiestaId = String(res.locals.richiestaId ?? randomUUID());
    const { stato, corpo, ritentaTraSecondi } = rispostaErrore(errore, richiestaId);
    if (stato === 500) log.error('Errore interno in una chiamata ai dati', { errore: String(errore), richiestaId });
    res.locals.erroreApi = { codice: corpo.errore.codice, messaggio: corpo.errore.messaggio };
    if (ritentaTraSecondi !== undefined && !res.getHeader('Retry-After')) res.setHeader('Retry-After', String(ritentaTraSecondi));
    res.status(stato).json(corpo);
  }

  private async rispondi(req: Request, res: Response): Promise<void> {
    try {
      const chiave = res.locals.chiaveApi as ChiaveRiconosciuta;
      const dato = String(req.params.dato);
      const inizio = (res.locals.inizioChiamata as Date).getTime();
      const risultato = await this.service.eseguiDato(chiave.idGdo, dato, req.body, req.query, origineDi(req), { prova: chiave.prova, inizio });
      const corpo = { success: true, dato, ...risultato, timestamp: new Date().toISOString() };
      // La pagina dimostrativa al posto del JSON, solo se chiesta: la stessa risposta, con un ETag suo
      const interfaccia = vuoleInterfaccia(req);
      const etag = etagDi(interfaccia ? { ...corpo, interfaccia: true } : corpo);
      res.setHeader('ETag', etag);
      // Il dato è quello di adesso: chi lo tiene deve chiedere se è cambiato (ETag) prima di riusarlo
      res.setHeader('Cache-Control', 'private, no-cache');
      if (chiave.prova) res.setHeader('X-Fidelity-Ambiente', 'prova');
      if (corrisponde(req.get('if-none-match'), etag)) {
        res.status(304).end();
        return;
      }
      if (interfaccia) {
        inviaPagina(res, this.service.paginaDimostrativa(dato, { dato, ...risultato, parametri: parametriMandati(req), prova: chiave.prova }));
        return;
      }
      res.json(corpo);
    } catch (errore) {
      this.inviaErrore(req, res, errore);
    }
  }
}

/** Lo schema OpenAPI delle API dei dati, per chi ha una chiave valida (x-api-key). */
export class ApiGdoSchemaController extends BaseController {
  constructor(private readonly service: ApiGdoService) {
    super('/api/v1');
  }

  protected setupRoutes(): void {
    this.router.get('/openapi.json', async (req: Request, res: Response) => {
      try {
        const chiave = req.get('x-api-key') || req.get('api-key');
        if (!chiave) throw new ErroreApi(401, 'CHIAVE_MANCANTE', 'API Key richiesta: manda l\'intestazione x-api-key');
        await this.service.autenticaChiave(chiave);
        res.json(costruisciSchemaOpenApi(origineDi(req), this.service.datiDelCatalogo()));
      } catch (errore) {
        const { stato, corpo } = rispostaErrore(errore, randomUUID());
        res.status(stato).json(corpo);
      }
    });
  }
}
