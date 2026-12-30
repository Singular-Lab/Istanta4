import dayjs from 'dayjs';
import { Request as ExpressRequest, Response } from 'express';
import 'express-session';
import { CATEGORIA_ATTIVITA, HttpStatusCode, STATO_PROMO, TIPO_ATTIVITA } from '../../../lib/enums';
import { ExternalApiError } from '../../../lib/errors';
import type { SaveMenaboLayoutRequest } from '../../../lib/types';
import { gdoOperativaPerRichiesta } from '../accessi/contestoAccesso';
import { BaseController } from '../base/BaseController';
import config from '../config';
import type { PromoResponseDTO, UpdatePromoDTO } from '../dto';
import { IGdoService } from '../interfaces/IGdoService';
import { IImpostazioniService } from '../interfaces/IImpostazioniService';
import { IPromoService } from '../interfaces/IPromoService';
import { log } from '../logger';
import { authMiddleware } from '../middleware/authMiddleware';
import { routeDeprecata } from '../middleware/routeDeprecata';
import { permissionGuard } from '../middleware/permissionGuard';
import { soloImportStorico } from '../middleware/soloImportStorico';

import { AuditLogService } from '../services/AuditLogService';
import { OrdinamentoMerceologicoService } from '../services/OrdinamentoMerceologicoService';
import { esitoIstanta, verificaRisposta } from '../utils/rispostaServizi';
import { ServerUtils } from '../utils/ServerUtils';

// Correggo4 allinea nome e date dei volantini della promo (I20-1076): nel Correggo originale era
// UpdateVolData.ashx, che la nuova suite non espone piu
const ROTTA_AGGIORNA_PROMO_CORREGGO = '/Promo/AggiornaDaFidelity';

// Un volantino che Correggo non ha ancora non e un errore
const aggiornamentoCorreggoRiuscito = (d: any): boolean =>
  String(d?.error_detail ?? '').includes('volantino_non_trovato') ||
  (typeof d === 'object' && d !== null && d.result !== 'error' && d.result !== false && d.esito !== false && !d.error_detail);

// Verifica dell'archivio storico: cinque anni di volantini sono qualche centinaio di promo
const MAX_NOMI_VERIFICA_ARCHIVIO = 2000;
// Promo create in una richiesta: una alla volta su Istanta, ben sotto i 300 s del proxy
const MAX_PROMO_PER_LOTTO_ARCHIVIO = 25;
const MAX_CONTESTI_PER_LOTTO_ARCHIVIO = 100;

export const MESSAGGIO_SENZA_GDO = "Nessuna GDO collegata all'utente: impossibile creare la promo";

// eliminaPromo definitiva: una promo che Istanta non ha piu e gia eliminata, si completa la cancellazione locale
const eliminazioneIstantaRiuscita = (d: any): boolean => esitoIstanta(d) || d?.error === 'promo_not_found';

/**
 * Nome, date e contesto da mandare a Istanta e a Correggo quando si aggiorna una promo: quelli della
 * richiesta e, per quelli che non indica, quelli della promo salvata.
 */
function completaAggiornamento(richiesta: UpdatePromoDTO, attuale: PromoResponseDTO) {
  return {
    nome: richiesta.nome || attuale.nome,
    validitaDal: richiesta.validita_dal ?? attuale.validita_dal ?? null,
    validitaAl: richiesta.validita_al ?? attuale.validita_al ?? null,
    dataScadenza: richiesta.data_scadenza ?? attuale.data_scadenza ?? null,
    context: richiesta.context ?? attuale.context ?? [],
  };
}

export class PromoController extends BaseController {
  constructor(
    private promoService: IPromoService,
    private impostazioniService: IImpostazioniService,
    private gdoService: IGdoService,
    private ordinamentoMerceologicoService: OrdinamentoMerceologicoService = new OrdinamentoMerceologicoService()
  ) {
    super('/api');
  }

  /*************************************
   * Route registration
   *************************************/
  protected setupRoutes(): void {
    this.initializeRoutes();
  }

  public initializeRoutes(): void {
    // Health check
    this.router.get('/promo/ping', authMiddleware, this.ping.bind(this));

    // Promo collection (static routes BEFORE parameterized)
    this.router.get('/promo', authMiddleware, permissionGuard('promo.visualizza'), this.getAllPromos.bind(this));
    this.router.get('/promo/filtered', authMiddleware, permissionGuard('promo.visualizza'), routeDeprecata, this.getAllPromosFiltered.bind(this));
    this.router.get('/promo/in-corso', authMiddleware, permissionGuard('promo.visualizza'), this.getAllPromosInCorso.bind(this));
    this.router.get('/promo/senza-ordine-stampa', authMiddleware, permissionGuard('ordini_stampa.crea'), this.getPromoSenzaOrdineDiStampa.bind(this));
    this.router.get('/promo/timeline', authMiddleware, permissionGuard('promo.visualizza'), this.getAllPromosTimeline.bind(this));
    this.router.get('/promo/storico', authMiddleware, permissionGuard('promo.visualizza'), this.getAllPromosStorico.bind(this));
    this.router.get('/promo/contesto', authMiddleware, permissionGuard('promo.crea'), this.getContestoPerNuovaLavorazione.bind(this));
    this.router.get('/promo/contesto-importazione', authMiddleware, permissionGuard('promo.crea'), this.get_contesto_per_importazione.bind(this));
    this.router.get('/promo/visibilita-opzioni', authMiddleware, permissionGuard('promo.visualizza'), this.getVisibilitaOpzioni.bind(this));
    this.router.get('/promo/dashboard', authMiddleware, permissionGuard('promo.visualizza'), routeDeprecata, this.getPromozioniInCorsoPerDashboard.bind(this));

    // Promo creation
    this.router.post('/promo', authMiddleware, permissionGuard('promo.crea'), this.inizioNuovaLavorazione.bind(this));
    // Archivio storico del volantino-analyzer: quali promo e liste ci sono gia' (sola lettura)
    this.router.post('/promo/verifica-archivio', authMiddleware, permissionGuard('promo.visualizza'), this.verificaArchivio.bind(this));
    // Archivio storico (solo dove c'e' l'import da storico): promo e contesti in blocco
    this.router.post('/promo/archivio', authMiddleware, permissionGuard('promo.crea'), soloImportStorico, this.creaPromoArchivio.bind(this));
    this.router.post('/promo/contesto-importazione/archivio', authMiddleware, permissionGuard('promo.crea'), soloImportStorico, this.contestiImportazioneArchivio.bind(this));
    // Promo by ID (parameterized routes)
    this.router.get("/promo/nome/:nomePromo", authMiddleware, permissionGuard('promo.visualizza'), routeDeprecata, this.getPromoByNome.bind(this))
    this.router.put('/promo/:id', authMiddleware, permissionGuard('promo.modifica'), this.updatePromo.bind(this));
    this.router.delete('/promo/:id',
      authMiddleware,
      permissionGuard("promo.elimina"),
      this.deletePromo.bind(this)
    );
    this.router.delete(
      '/promo/:id/stato/:stato',
      authMiddleware,
      permissionGuard("promo.elimina"),
      this.deleteLavorazione.bind(this)
    );
    this.router.get('/ordinamento-merceologico', authMiddleware, permissionGuard('promo.visualizza'), this.getOrdinamentoMerceologico.bind(this));
    this.router.get("/promo/menabo", authMiddleware, permissionGuard('promo.visualizza'), this.getDatoPerMenabo.bind(this))
    this.router.get('/promo/:idPromo/menabo-layout', authMiddleware, permissionGuard('promo.visualizza'), this.getMenaboLayout.bind(this));
    this.router.put('/promo/:idPromo/menabo-layout', authMiddleware, permissionGuard('promo.modifica'), this.saveMenaboLayout.bind(this));
    this.router.post('/promo/:idPromo/export/xlsx', authMiddleware, permissionGuard('promo.visualizza'), this.exportMenaboExcel.bind(this));
    this.router.post('/promo/:idPromo/export/indesign-json', authMiddleware, permissionGuard('promo.visualizza'), this.exportIndesignPluginJson.bind(this));
    this.router.get('/promo/:idPromo', authMiddleware, permissionGuard('promo.visualizza'), this.getPromoById.bind(this));
  }

  /*************************************
   * LEGACY – newly‑ported handlers
   *************************************/
  private ping(_req: ExpressRequest, res: Response): void {
    res.status(HttpStatusCode.OK).json({ message: 'pong' });
  }


  private async getPromoByNome(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const nomePromo = req.params.nomePromo as string;
      if (nomePromo == undefined || nomePromo == "") {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, {
          message: "Il nome della promo non è presente"
        });
      }
      const promos = await this.promoService.getPromoByNome(nomePromo);
      this.sendResponse(res, HttpStatusCode.OK, promos);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  /**
   * POST /api/promo/archivio: fino a 25 promo dell'archivio storico, ognuna come POST /promo
   * (prima Istanta, poi FP, coi doppioni rifiutati). Una che non si crea non ferma le altre.
   */
  private async creaPromoArchivio(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const lista = req.body?.promo;
      if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAX_PROMO_PER_LOTTO_ARCHIVIO) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: `promo: serve un elenco da 1 a ${MAX_PROMO_PER_LOTTO_ARCHIVIO} promo` });
        return;
      }
      if (lista.some((p) => !p || typeof p !== 'object' || typeof p.titolo !== 'string' || !p.titolo.trim())) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'promo: ogni promo deve avere un titolo' });
        return;
      }
      const idUtente = req.session.id_utente as string;
      // La promo e' della GDO di chi la crea, non dell'utente: senza GDO non si crea nessuna promo del lotto
      const idGdo = await gdoOperativaPerRichiesta(req, res);
      if (!idGdo) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: MESSAGGIO_SENZA_GDO });
        return;
      }
      const esiti: Array<{ titolo: string; esito: 'creata'; promo: unknown } | { titolo: string; esito: 'errore'; motivo: string }> = [];
      for (const dati of lista) {
        try {
          const creata = await this.promoService.inizioNuovaLavorazione(dati, idGdo, req);
          await ServerUtils.CREA_ATTIVITA(idUtente, TIPO_ATTIVITA.CREAZIONE_LAVORAZIONE, CATEGORIA_ATTIVITA.PRODUZIONE, {
            nomePromo: creata.nome || dati.titolo,
            id_promo: creata.id,
          });
          AuditLogService.getInstance().configurationChanged(req, 'promo', 'create', { promoId: creata.id, archivio: true });
          esiti.push({ titolo: dati.titolo, esito: 'creata', promo: creata });
        } catch (error) {
          esiti.push({ titolo: dati.titolo, esito: 'errore', motivo: error instanceof Error ? error.message : String(error) });
        }
      }
      this.sendResponse(res, HttpStatusCode.OK, { promo: esiti });
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  /** POST /api/promo/contesto-importazione/archivio: il contesto di importazione di fino a 100 promo. */
  private async contestiImportazioneArchivio(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const guidIds = req.body?.guidIds;
      if (!Array.isArray(guidIds) || guidIds.length === 0 || guidIds.length > MAX_CONTESTI_PER_LOTTO_ARCHIVIO
        || guidIds.some((g) => typeof g !== 'string' || !g.trim())) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: `guidIds: serve un elenco da 1 a ${MAX_CONTESTI_PER_LOTTO_ARCHIVIO} id di promo` });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, { contesti: await this.promoService.contestiImportazione(req, guidIds) });
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async verificaArchivio(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const nomi = req.body?.nomi;
      if (!Array.isArray(nomi) || nomi.length === 0 || nomi.length > MAX_NOMI_VERIFICA_ARCHIVIO) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: `nomi: serve un elenco da 1 a ${MAX_NOMI_VERIFICA_ARCHIVIO} nomi di promo` });
        return;
      }
      if (nomi.some((nome) => typeof nome !== 'string' || !nome.trim())) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: 'nomi: ogni nome di promo deve essere un testo non vuoto' });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, await this.promoService.verificaArchivio(nomi));
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }




  private async getAllPromosTimeline(req: ExpressRequest, res: Response): Promise<void> {

    try {
      const promos = await this.promoService.getAllPromoTimeline();
      this.sendResponse(res, HttpStatusCode.OK, promos);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getAllPromos(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const promos = await this.promoService.getAllPromo();
      this.sendResponse(res, HttpStatusCode.OK, promos);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getAllPromosFiltered(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const {
        page,
        pageSize,
        search,
        stato,
        validitaDal,
        validitaAl,
        validitaAlFrom,
        validitaAlTo,
        excludeStato,
        sortBy,
        sortDirection
      } = req.query;

      const result = await this.promoService.getAllPromoFiltered({
        page: page ? parseInt(page as string) : undefined,
        pageSize: pageSize ? parseInt(pageSize as string) : undefined,
        search: search as string,
        stato: stato as string,
        validitaDal: validitaDal as string,
        validitaAl: validitaAl as string,
        validitaAlFrom: validitaAlFrom as string,
        validitaAlTo: validitaAlTo as string,
        excludeStato: excludeStato as string,
        sortBy: sortBy as 'nome' | 'validita_dal' | 'validita_al' | 'stato' | undefined,
        sortDirection: sortDirection as 'asc' | 'desc' | undefined
      });

      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getAllPromosInCorso(req: ExpressRequest, res: Response): Promise<void> {
    try {
      // Filtro (niente valide, valide con errori, archiviate) e ordinamento li fa il database
      const promosInCorso = await this.promoService.getPromoInCorso();
      this.sendResponse(res, HttpStatusCode.OK, promosInCorso);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getPromoSenzaOrdineDiStampa(_req: ExpressRequest, res: Response): Promise<void> {
    try {
      this.sendResponse(res, HttpStatusCode.OK, await this.promoService.getPromoSenzaOrdineDiStampa());
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getAllPromosStorico(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const promos = await this.promoService.getAllPromoStorico();
      this.sendResponse(res, HttpStatusCode.OK, promos);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getPromoById(req: ExpressRequest<{ idPromo: string }>, res: Response): Promise<void> {
    try {
      const promo = await this.promoService.getPromoById(req.params.idPromo);
      if (!promo) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Promo not found' });
        return;
      }
      this.sendResponse(res, HttpStatusCode.OK, promo);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async updatePromo(req: ExpressRequest<{ id: string }>, res: Response): Promise<void> {
    try {
      const id = req.params.id;
      const data = req.body as UpdatePromoDTO & { id: string };
      data.id = id;
      // Istanta riscrive sempre nome, date e contesto della promo, e il contesto dei record dei suoi
      // tracciati: quelli che la richiesta non indica si prendono dalla promo salvata, mai vuoti (spec
      // ciclo-promozione-importazione, "Aggiornamento parziale della promo"). Una promo che non c'e'
      // risponde 404 prima di chiamare Istanta.
      const attuale = await this.promoService.getPromoById(id);
      const dati = completaAggiornamento(data, attuale);
      // Prima di Istanta e Correggo, che accetterebbero il nome di un'altra promo
      await this.promoService.verificaRinomina(attuale, dati.nome);
      const dataPerIstanta: any = {
        ...(id && { guid_id: id }),
        ...(dati.nome && { nomePromo: dati.nome }),
        dataRegistrazione: new Date(),
        ...(dati.validitaDal && { validitaDal: dayjs(dati.validitaDal).toDate() }),
        ...(dati.validitaAl && { validitaAl: dayjs(dati.validitaAl).toDate() }),
        ...(dati.dataScadenza && { dataScadenza: dayjs(dati.dataScadenza).toDate() }),
        context: dati.context,
      };
      verificaRisposta(
        await ServerUtils.sendToFICOApi<{ esito: boolean, error: string }>(
          req,
          `${config.ISTANTA_IP_ADDRESS}/FicoProcess/aggiornaPromo`,
          'PUT',
          dataPerIstanta,
          undefined,
          undefined,
          { categoria: 'scrittura' }
        ),
        'ISTANTA',
        '/FicoProcess/aggiornaPromo'
      );
      const formdataCorreggo = new FormData();
      formdataCorreggo.append('guid_id', data.id);
      if (dati.nome) formdataCorreggo.append('nomePromo', dati.nome);
      if (dati.validitaDal) formdataCorreggo.append('validitaDal', dayjs(dati.validitaDal).toISOString());
      if (dati.validitaAl) formdataCorreggo.append('validitaAl', dayjs(dati.validitaAl).toISOString());
      if (dati.dataScadenza) formdataCorreggo.append('dataScadenza', dayjs(dati.dataScadenza).toISOString());
      //if (data.context) formdataCorreggo.append('context', JSON.stringify(data.context));
      formdataCorreggo.append('dataRegistrazione', dayjs().toISOString());
      // Aggiungi qui gli altri campi se necessario
      // formdataCorreggo.append('altroCampo', data.altroCampo);
      // Correggo non blocca: Istanta e gia aggiornata, l'operatore riceve un avviso
      const avvisi: string[] = [];
      if (config.CORREGGO_IP_ADDRESS) {
        try {
          verificaRisposta(
            await ServerUtils.sendToFICOApi(req, `${config.CORREGGO_IP_ADDRESS}${ROTTA_AGGIORNA_PROMO_CORREGGO}`, 'POST', formdataCorreggo, undefined, undefined, { categoria: 'scrittura' }),
            'CORREGGO',
            ROTTA_AGGIORNA_PROMO_CORREGGO,
            aggiornamentoCorreggoRiuscito
          );
        } catch (error) {
          if (!(error instanceof ExternalApiError)) throw error;
          log.warn("Correggo non ha ricevuto l'aggiornamento della promo", { promoId: data.id, motivo: error.message });
          avvisi.push(`Correggo non ha ricevuto l'aggiornamento: ${error.message}`);
        }
      }
      const promo = await this.promoService.updatePromo(data.id, data);
      if (!promo) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Promo not found' });
        return;
      }
      AuditLogService.getInstance().configurationChanged(req, 'promo', 'update', { promoId: data.id });
      this.sendResponse(res, HttpStatusCode.OK, avvisi.length ? { ...promo, avvisi } : promo);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async deletePromo(req: ExpressRequest<{ id: string }>, res: Response): Promise<void> {
    try {
      // Il nome per il Registro Audit si legge prima: dopo la promo non c'e' piu'. Se non si legge
      // (promo gia' assente in Fidelity) l'eliminazione va avanti come prima, senza nome.
      const nomePromo = await this.promoService.getPromoById(req.params.id).then((p) => p?.nome ?? null).catch(() => null);
      verificaRisposta(
        await ServerUtils.sendToFICOApi<{ esito: boolean, error: string }>(
          req,
          `${config.ISTANTA_IP_ADDRESS}/FicoProcess/eliminaPromo/${req.params.id}/${true}`,
          'DELETE',
          undefined,
          undefined,
          undefined,
          { categoria: 'scrittura' }
        ),
        'ISTANTA',
        '/FicoProcess/eliminaPromo',
        eliminazioneIstantaRiuscita
      );
      const success = await this.promoService.deletePromo(req.params.id);
      if (!success) {
        this.sendResponse(res, HttpStatusCode.NOT_FOUND, { message: 'Promo not found' });
        return;
      }
      AuditLogService.getInstance().entityChanged(req, 'promo', 'delete', { type: 'Promo', id: req.params.id }, { promoId: req.params.id, nomePromo });
      this.sendResponse(res, HttpStatusCode.NO_CONTENT, null);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async deleteLavorazione(req: ExpressRequest<{ id: string; stato: string }>, res: Response): Promise<void> {
    try {
      const { id, stato } = req.params;
      // :stato e lo stato che l'operatore vede: se nel frattempo e cambiato, eliminare o ripristinare non e piu la sua scelta
      const promo = await this.promoService.getPromoById(id);
      if ((promo.stato === STATO_PROMO.ELIMINATA) !== (stato === STATO_PROMO.ELIMINATA)) {
        this.sendResponse(res, HttpStatusCode.CONFLICT, { message: 'Lo stato della promo è cambiato, ricarica la pagina' });
        return;
      }
      let result: boolean | null = null;
      if (stato === STATO_PROMO.ELIMINATA) {
        verificaRisposta(
          await ServerUtils.sendToFICOApi<{ esito: boolean, error: string }>(
            req,
            `${config.ISTANTA_IP_ADDRESS}/FicoProcess/restore/${id}`,
            'GET',
            undefined,
            undefined,
            undefined,
            // GET ma ripristina la promo: scrittura, senza ripetizioni
            { categoria: 'scrittura' }
          ),
          'ISTANTA',
          '/FicoProcess/restore'
        );
        result = await this.promoService.riportaInLavorazionePromo(id);
      } else {
        verificaRisposta(
          await ServerUtils.sendToFICOApi<{ esito: boolean, error: string }>(
            req,
            `${config.ISTANTA_IP_ADDRESS}/FicoProcess/eliminaPromo/${id}/${false}`,
            'DELETE',
            undefined,
            undefined,
            undefined,
            { categoria: 'scrittura' }
          ),
          'ISTANTA',
          '/FicoProcess/eliminaPromo'
        );
        result = await this.promoService.deleteNonPermanentePromo(id);
      }
      // Chi ha eliminato o ripristinato la promo, e quando: senza, dopo non resta traccia.
      if (result) {
        AuditLogService.getInstance().entityChanged(
          req,
          'promo',
          stato === STATO_PROMO.ELIMINATA ? 'restore' : 'soft_delete',
          { type: 'Promo', id },
          { promoId: id, nomePromo: promo.nome, statoPrecedente: promo.stato }
        );
      }
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async inizioNuovaLavorazione(req: ExpressRequest, res: Response): Promise<void> {
    try {
      if (!req.session?.id_utente) {
        this.sendResponse(res, HttpStatusCode.UNAUTHORIZED, { message: 'User not authenticated' });
        return;
      }
      // La promo e' della GDO di chi la crea, non dell'utente (prima finiva in promo.gdo l'id utente)
      const idGdo = await gdoOperativaPerRichiesta(req, res);
      if (!idGdo) {
        this.sendResponse(res, HttpStatusCode.BAD_REQUEST, { message: MESSAGGIO_SENZA_GDO });
        return;
      }
      const result = await this.promoService.inizioNuovaLavorazione(req.body, idGdo, req);

      await ServerUtils.CREA_ATTIVITA(
        req.session.id_utente as string,
        TIPO_ATTIVITA.CREAZIONE_LAVORAZIONE,
        CATEGORIA_ATTIVITA.PRODUZIONE,
        {
          nomePromo: result.nome || req.body.titolo,
          id_promo: result.id,
        }
      );

      AuditLogService.getInstance().configurationChanged(req, 'promo', 'create', { promoId: result.id });
      this.sendResponse(res, HttpStatusCode.CREATED, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getContestoPerNuovaLavorazione(req: ExpressRequest, res: Response): Promise<void> {
    try {
      if (!req.session?.id_utente) {
        this.sendResponse(res, HttpStatusCode.UNAUTHORIZED, { message: 'User not authenticated' });
        return;
      }
      const result = await this.promoService.getContestoPerNuovaLavorazione(req);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private getVisibilitaOpzioni(_req: ExpressRequest, res: Response): void {
    this.sendResponse(res, HttpStatusCode.OK, this.promoService.getVisibilitaOpzioni());
  }

  private async get_contesto_per_importazione(req: ExpressRequest, res: Response): Promise<void> {
    try {
      if (!req.session?.id_utente) {
        this.sendResponse(res, HttpStatusCode.UNAUTHORIZED, { message: 'User not authenticated' });
        return;
      }
      const result = await this.promoService.get_contesto_per_importazione(req);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }


  private async getPromozioniInCorsoPerDashboard(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const result = await this.promoService.getPromozioniInCorsoPerDashboard();
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getDatoPerMenabo(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const idPromo = req.query.idPromo as string;
      const canale = typeof req.query.canale === 'string' ? req.query.canale : undefined;
      const result = await this.promoService.getDatoPerMenabo(idPromo, canale, req);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getOrdinamentoMerceologico(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const result = await this.ordinamentoMerceologicoService.getOrdinamento(req);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async getMenaboLayout(req: ExpressRequest<{ idPromo: string }>, res: Response): Promise<void> {
    try {
      const result = await this.promoService.getMenaboLayout(req.params.idPromo);
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async saveMenaboLayout(req: ExpressRequest<{ idPromo: string }>, res: Response): Promise<void> {
    try {
      const payload = req.body as SaveMenaboLayoutRequest;
      const result = await this.promoService.saveMenaboLayout(req.params.idPromo, payload);
      AuditLogService.getInstance().configurationChanged(req, 'promo_menabo_layout', 'set', { promoId: req.params.idPromo });
      this.sendResponse(res, HttpStatusCode.OK, result);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async exportMenaboExcel(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const { layout } = req.body as { layout: import('../../../lib/types').MenaboLayoutDivisioneSalvata };
      const buffer = await this.promoService.generateMenaboExcel(layout);
      const filename = `menabo_${req.params.idPromo}_${dayjs().format('YYYYMMDD_HHmm')}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

  private async exportIndesignPluginJson(req: ExpressRequest, res: Response): Promise<void> {
    try {
      const { layout } = req.body as { layout: import('../../../lib/types').MenaboLayoutDivisioneSalvata };
      const payload = await this.promoService.generateIndesignPluginJson(layout);
      this.sendResponse(res, HttpStatusCode.OK, payload);
    } catch (error) {
      this.handleError(res, error as Error);
    }
  }

}
