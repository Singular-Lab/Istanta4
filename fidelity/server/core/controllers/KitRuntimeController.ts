import { Request, Response } from 'express';
import 'express-session';
import _ from "lodash";
import { v4 as uuidv4 } from "uuid";
import { CATEGORIA_ATTIVITA, HttpStatusCode, STATO_LAVORAZIONE_KIT_RUNTIME, STATO_PROMO, TIPO_ATTIVITA, TIPO_UTENTI } from '../../../lib/enums';
import { MESSAGGIO_AVVIO_PROXY, NESSUN_PROXY, type ProxyNoti } from '../../../lib/areeCanali/proxy';
import {
  assiMaschera, costruisciMaschera, eSuMaschera, figliVivi, kitSuCombinazioniRiservate, messaggioCombinazioneRiservata,
  destinatariPropagazione, MESSAGGIO_PILOTA_CAMBIATO, MESSAGGIO_SELEZIONE_SU_DESIGN_NORMALE, pilotaCambiato, propagazioneDa,
  selezioneDaRichiesta, selezioneDelKit, stessaScelta, validaSelezione, type KitDaRiservare,
} from '../../../lib/areeCanali/maschera';
import {
  bloccoTipiDiExport, guidDeiTipi, messaggioTipiConMateriale, MESSAGGIO_ISTANTA_NON_CONFERMA_TIPI,
  MESSAGGIO_TIPI_DEL_KIT_MASCHERA, MESSAGGIO_TIPI_NON_VALIDI, MESSAGGIO_TIPI_SCONOSCIUTI, tipiRichiestiValidi, tipiTolti,
  unisciTipiDiExport, type TipoDiExportSalvato, type VistaTipiDiExport,
} from '../../../lib/tipiDiExportKit';
import { DESIGN_KIT } from '../../../lib/types';
import { BaseController } from '../base/BaseController';
import { IDesignKitService } from '../interfaces/IDesignKitService';
import { IKitRuntimeService } from '../interfaces/IKitRuntimeService';
import { log } from '../logger';
import { authMiddleware, integrationAuthMiddleware } from '../middleware/authMiddleware';
import { routeDeprecata } from '../middleware/routeDeprecata';
import { permissionGuard } from '../middleware/permissionGuard';
import { Promo } from '../models/promo';
import { caricaProxy } from '../services/areeCanaliProxy';
import {
  combinazioniAttive, creaKitMascheraConFigli, figliRiservati, kitMascheraDelFiglio, kitMascheraDi, kitMascheraPerId,
  promoHaKitMaschera, runtimeNormalizzato, runtimeViviSulleCombinazioni, salvaPilota, salvaTipiDiExport,
  tipiDiExportPerColonna, vociAnagrafica, type DesignDaAvviare, type KitMascheraConFigli,
} from '../services/kitMaschera';
import {
  runtimeConTipi, salvaTipiDiExportRuntime, tipiConMateriale, tipiDiExportDisponibili,
} from '../services/tipiDiExportRuntime';
import { scriviSuIstanta } from '../utils/istanta';
import { ServerUtils } from '../utils/ServerUtils';

/** I dati del design che dicono cosa si sta avviando, senza scrivere nel log tutto l'oggetto. */
const riassuntoDesign = (design: DESIGN_KIT) => ({
  idDesign: design.guidId,
  titolo: design.titolo,
  tipo: design.tipo,
  stato: design.stato,
  canale: design.nomeCanale,
  area: design.nomeArea,
  idCanale: design.guidCanale,
  idArea: design.guidArea,
  idFormato: design.guidFormato,
  idRaccoglitore: design.guidIdRaccoglitore,
  tipiExport: design.tipiDiExportInKit?.length ?? 0,
  filtriContesto: design.filtroContesto?.length ?? 0,
});

/** Un kit avviato di cui si cambiano i tipi di export (TASK-4a7463f3): un runtime, o un kit maschera con i figli vivi. */
interface KitConTipi {
  /** L'identificativo che Istanta conosce come lavorazione (GuidId). */
  id: string;
  idPromo: string | null;
  tipi: TipoDiExportSalvato[];
  maschera: boolean;
  /** I runtime che ricevono il materiale, e i loro stati. */
  runtime: string[];
  stati: Array<string | null | undefined>;
}

/** I20-1271: quante promo Correggo4 puo' chiedere in una volta a getAreeKitByPromo. */
const MAX_PROMO_AREE = 200;

export class KitRuntimeController extends BaseController {

  constructor(
    private kitRuntimeService: IKitRuntimeService,
    private designKitService: IDesignKitService
  ) {
    super('/api');
  }

  public initializeRoutes(): void {
    this.setupRoutes();
  }

  protected setupRoutes(): void {
    // From ImpostazioniController
    this.router.get('/getAllKitPerGestioneLavorazione/:idPromo', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getAllKitPerGestioneLavorazione.bind(this));
    this.router.get('/get_kit_per_gestione_lavorazione/:idPromo/:idKit', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getKitPerGestioneLavorazione.bind(this));
    this.router.put('/getKitByPromo', integrationAuthMiddleware, permissionGuard('kit_runtime.crea'), this.getKitByPromo.bind(this));
    // I20-1271: la chiama Correggo4 da server, col bearer di Olympus, per dividere per canale le promo attive
    this.router.get('/getAreeKitByPromo', integrationAuthMiddleware, permissionGuard('kit_runtime.visualizza'), this.getAreeKitByPromo.bind(this));
    this.router.delete('/mettiInStatoDiEliminazione/:id', authMiddleware, permissionGuard('kit_runtime.elimina'), this.mettiInStatoDiEliminazione.bind(this));
    this.router.delete('/eliminaKitRuntime/:id', authMiddleware, permissionGuard('kit_runtime.elimina'), this.eliminaKitRuntime.bind(this));
    this.router.delete('/eliminaFileKitRuntime/:id', authMiddleware, permissionGuard('kit_runtime.elimina_file'), this.eliminaFileKitRuntime.bind(this));
    this.router.put('/avvioRevisioneKitManuale', authMiddleware, permissionGuard('kit_runtime.revisione'), routeDeprecata, this.avvioRevisioneKitManuale.bind(this));
    this.router.put('/avvioRevisioneKitAutomatico', authMiddleware, permissionGuard('kit_runtime.revisione'), this.avvioRevisioneKitAutomatico.bind(this));
    this.router.put('/riportaInLavorazione', authMiddleware, permissionGuard('kit_runtime.riporta_in_lavorazione'), routeDeprecata, this.riportaInLavorazione.bind(this));
    this.router.put('/riportaInLavorazioneConErroriAutomatico', authMiddleware, permissionGuard('kit_runtime.riporta_in_lavorazione'), this.riportaInLavorazioneConErroriAutomatico.bind(this));
    this.router.put('/pubblicaKitRuntime', authMiddleware, permissionGuard('kit_runtime.pubblica'), this.pubblicaKitRuntime.bind(this));
    this.router.get('/getAllKitRuntime', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getAllKitRuntime.bind(this));
    this.router.put('/cambioStatoCombinazione', authMiddleware, permissionGuard('kit_runtime.cambia_stato'), this.cambioStatoCombinazione.bind(this));
    // TASK-2a519749: kit maschera, dalla pagina del kit (solo FP)
    this.router.get('/kitMaschera/diRuntime/:idRuntime', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getKitMascheraDiRuntime.bind(this));
    this.router.put('/kitMaschera/:id/pilota', authMiddleware, permissionGuard('kit_runtime.cambia_stato'), this.cambiaPilotaKitMaschera.bind(this));
    this.router.put('/kitMaschera/:id/tipiDiExport', authMiddleware, permissionGuard('kit_runtime.cambia_stato'), this.aggiornaTipiDiExportKitMaschera.bind(this));

    // TASK-4a7463f3: tipi di export di un kit avviato, dalla pagina del kit (prima Istanta, poi FP)
    this.router.get('/kitRuntime/:id/tipiDiExport', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getTipiDiExportKit.bind(this));
    this.router.put('/kitRuntime/:id/tipiDiExport', authMiddleware, permissionGuard('kit_runtime.cambia_stato'), this.aggiornaTipiDiExportKit.bind(this));

    // From PromoController
    this.router.get('/get_kit_runtime_by_promo/:idPromo', authMiddleware, permissionGuard('kit_runtime.visualizza'), routeDeprecata, this.getKitRuntimeByPromo.bind(this));
    this.router.get('/get_all_kit_runtime_by_promo/:idPromo', authMiddleware, permissionGuard('kit_runtime.visualizza'), routeDeprecata, this.getAllKitRuntimeByPromo.bind(this));
    this.router.get('/getKitRunTimeById', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getKitRunTimeById.bind(this));
    this.router.get('/getKitRunTimeFilesPaginated', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getKitRunTimeFilesPaginated.bind(this));
    //NOTE: questa funzione viene chiamata dall'esterno non mettere il controllo.
    this.router.delete('/clearAllFilesKitRuntime/:idKitRuntime/:guidIdExport', integrationAuthMiddleware, permissionGuard('kit_runtime.elimina_file'), this.clearAllFilesKitRuntime.bind(this));
    this.router.get('/getFilesPerGestioneLavorazione/:idKit', authMiddleware, permissionGuard('kit_runtime.visualizza'), this.getFilesPerGestioneLavorazione.bind(this));
  }

  // === Handlers from ImpostazioniController ===

  private async getAllKitPerGestioneLavorazione(req: Request<{ idPromo: string }>, res: Response): Promise<void> {
    try {
      const idPromo = req.params.idPromo;
      const result = await this.kitRuntimeService.getAllKitPerGestioneLavorazione(idPromo, req);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getKitPerGestioneLavorazione(req: Request<{ idPromo: string; idKit: string }>, res: Response): Promise<void> {
    try {
      const idPromo = req.params.idPromo;
      const idKit = req.params.idKit;
      const result = await this.kitRuntimeService.getKitPerGestioneLavorazione(idPromo, idKit, req);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getKitByPromo(req: Request, res: Response): Promise<void> {
    const inizio = Date.now();
    // Tutte le righe di una chiamata hanno la stessa richiesta: si filtrano insieme
    const traccia = { context: 'getKitByPromo', richiesta: String((req as any).id ?? uuidv4()).slice(0, 8) };
    const durata = () => ({ durataMs: Date.now() - inizio });
    // se id esiste allora vuol dire che l'id è conosciuto e quindi devo fare la query
    const data = (req.body ?? {}) as {
      id: string,
      idPromo?: string
      idCanale?: string
      idArea?: string
      idPV?: string
      lettura: boolean
      idFormato?: string
      tags?: string[]
      promoContext?: {
        nome_field: string;
        user_value: string;
      }[],
      tipoLavorazione?: number
      /** TASK-2a519749: la scelta dei membri per avviare un kit maschera (contratto §4). */
      selezioneMaschera?: unknown
    }
    const parametri = {
      lettura: data.lettura,
      id: data.id,
      idPromo: data.idPromo,
      idCanale: data.idCanale,
      idArea: data.idArea,
      idPV: data.idPV,
      idFormato: data.idFormato,
      tipoLavorazione: data.tipoLavorazione,
      tags: data.tags,
      promoContext: data.promoContext?.map(c => `${c.nome_field}=${c.user_value}`),
      ...(data.selezioneMaschera !== undefined ? { selezioneMaschera: data.selezioneMaschera } : {}),
    };
    try {
      log.info('Richiesta ricevuta', {
        ...traccia,
        ramo: data.id != undefined ? 'design' : 'combinazioni',
        autenticazione: res.locals.authVia ?? 'sessione',
        utente: req.session?.id_utente,
        tipoUtente: req.session?.tipo_utente,
        ...parametri,
      });
      // TASK-2a519749: un design su un canale o un'area proxy e' un kit maschera
      // (lib/areeCanali/maschera.ts). Istanta (bearer) che chiede una maschera riceve solo i design
      // maschera, con l'oggetto `maschera`; si avvia con selezioneMaschera, mai senza. Per canali,
      // aree e design normali il percorso e' quello di sempre.
      const perIstanta = res.locals.authVia === 'bearer';
      const rifiutaAvvioProxy = (titoli: Array<string | undefined>) => {
        log.warn('Avvio di un kit maschera senza la scelta dei membri: risposta 400', { ...traccia, titoli, ...durata() });
        res.status(HttpStatusCode.BAD_REQUEST).json({ esito: false, content: null, error: MESSAGGIO_AVVIO_PROXY });
      };
      // Contratto §5: un kit normale non si avvia sulla combinazione di un figlio di un kit maschera
      const rifiutaSeRiservati = async (idPromo: string | undefined, kit: KitDaRiservare[]): Promise<boolean> => {
        if (!idPromo || kit.length === 0 || !(await promoHaKitMaschera(idPromo))) return false;
        const coppie = kitSuCombinazioniRiservate(kit, await figliRiservati(idPromo));
        if (coppie.length === 0) return false;
        log.warn('Combinazione riservata a un figlio di un kit maschera: risposta 409', { ...traccia, figli: coppie.map(([, f]) => f.guidIdRuntime), ...durata() });
        res.status(HttpStatusCode.CONFLICT).json({ esito: false, content: null, error: messaggioCombinazioneRiservata(coppie) });
        return true;
      };

      if (data.id != undefined) {
        const resultDesignKit = await this.designKitService.getCombinazioneDesignById(data.id) as DESIGN_KIT | undefined;
        if (resultDesignKit == undefined) {
          log.warn('Design non trovato: risposta 404', { ...traccia, id: data.id, ...durata() });
          res.status(HttpStatusCode.NOT_FOUND).json({ esito: false, content: null, error: "Kit runtime non trovato" });
          return;
        }
        log.info('Design trovato', { ...traccia, ...riassuntoDesign(resultDesignKit) });
        if (data.lettura == false) {
          if (data.idPromo == undefined) {
            log.warn('idPromo mancante: risposta 400', { ...traccia, ...durata() });
            res.status(HttpStatusCode.BAD_REQUEST).json({ esito: false, content: null, error: "Id promo mancante" });
            return;
          }
          const proxy = await caricaProxy();
          const suMaschera = eSuMaschera(resultDesignKit, proxy);
          if (data.selezioneMaschera !== undefined) {
            if (!suMaschera) {
              log.warn('Scelta dei membri su un design normale: risposta 400', { ...traccia, ...durata() });
              res.status(HttpStatusCode.BAD_REQUEST).json({ esito: false, error: MESSAGGIO_SELEZIONE_SU_DESIGN_NORMALE });
              return;
            }
            await this.avviaKitMaschera(req, res, resultDesignKit, data.idPromo, data.selezioneMaschera, proxy, traccia, durata);
            return;
          }
          if (suMaschera) {
            rifiutaAvvioProxy([resultDesignKit.titolo]);
            return;
          }
          if (await rifiutaSeRiservati(data.idPromo, [resultDesignKit])) return;
          const kitPerPromo = await this.kitRuntimeService.getAllKitRuntimeByIdPromo(data.idPromo)
          // getAllKitRuntimeByIdPromo conta solo i runtime con formato di tipo lavorazione 2
          log.info('Runtime gia presenti nella promo', { ...traccia, idPromo: data.idPromo, runtime: kitPerPromo.length });
          const guidIdNuovo = uuidv4();
          const resultInizioLavorazionePerIstanta = await this.kitRuntimeService.createKitRunTime({
            ...resultDesignKit,
            guidId: guidIdNuovo,
            idPromo: data.idPromo as string,
            guidIdDesign: resultDesignKit.guidId,
            stato_lavorazione: STATO_LAVORAZIONE_KIT_RUNTIME.IN_LAVORAZIONE,
            filtroContesto: resultDesignKit.filtroContesto || [],
            inizioLavorazione: new Date(),
            createdAt: new Date(),
            updatedAt: new Date()
          });
          // createKitRunTime restituisce il runtime gia esistente per design e promo, se c'e
          log.info(resultInizioLavorazionePerIstanta.guidId === guidIdNuovo ? 'Runtime creato' : 'Runtime gia esistente per design e promo: restituito quello', {
            ...traccia,
            idRuntime: resultInizioLavorazionePerIstanta.guidId,
            idDesign: resultDesignKit.guidId,
            idPromo: data.idPromo,
            statoLavorazione: resultInizioLavorazionePerIstanta.stato_lavorazione,
          });
          this.registraAttivitaAvvio(req, resultDesignKit, data.idPromo, traccia);
          delete resultInizioLavorazionePerIstanta._id;
          if (kitPerPromo.length == 0) {
            await this.promoInLavorazione(data.idPromo, traccia);
          }
          log.info('Risposta inviata', { ...traccia, esito: 'runtime', runtime: 1, ...durata() });
          res.status(HttpStatusCode.OK).json({ esito: true, content: [resultInizioLavorazionePerIstanta], error: "" });
          return;
        } else {
          // Istanta che legge per id un design maschera lo riceve con l'oggetto `maschera`
          const proxy = perIstanta ? await caricaProxy() : NESSUN_PROXY;
          const content = perIstanta && eSuMaschera(resultDesignKit, proxy)
            ? [await this.kitConMaschera(resultDesignKit, data.idPromo, proxy)]
            : [resultDesignKit];
          log.info('Sola lettura: restituito il design', { ...traccia, ...durata() });
          res.status(HttpStatusCode.OK).json({ esito: true, content, error: "" });
          return;
        }
      }
      const dataPerQuery = _.omit(data, ["lettura", "selezioneMaschera"]);
      // Istanta che chiede un canale o un'area maschera riceve solo i design maschera, niente kit dei membri
      const proxyPerIstanta = perIstanta ? await caricaProxy() : NESSUN_PROXY;
      const richiestaMaschera = eSuMaschera({ guidCanale: data.idCanale, guidArea: data.idArea }, proxyPerIstanta);
      const result = await this.kitRuntimeService.getAllKitByAreaCanalePV(dataPerQuery, traccia);
      if (data.lettura == false) {
        if (data.idPromo == undefined) {
          log.warn('idPromo mancante: i runtime vengono cercati e creati senza promo', traccia);
        }
        // Un kit maschera non si avvia in blocco: si avvia dal plugin, con la scelta dei membri
        const proxyNoti = richiestaMaschera ? proxyPerIstanta : await caricaProxy();
        const interi = result.filter((k: DESIGN_KIT) => eSuMaschera(k, proxyNoti));
        if (interi.length > 0) {
          rifiutaAvvioProxy(interi.map((k: DESIGN_KIT) => k.titolo));
          return;
        }
        if (await rifiutaSeRiservati(data.idPromo, result)) return;
        for (const singleKit of result) {
          singleKit.idPromo = data.idPromo;
        }
        const resultInizioLavorazionePerIstanta = await this.kitRuntimeService.bulkCreateRuntime(result.map((singleKit: DESIGN_KIT) => ({ ...singleKit, idPromo: data.idPromo })) as (DESIGN_KIT & { idPromo: string; })[], traccia)

        if (req.session.id_utente) {
          await ServerUtils.CREA_ATTIVITA(
            req.session.id_utente as string,
            TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_MANUALE,
            CATEGORIA_ATTIVITA.PRODUZIONE,
            {
              idPromo: data.idPromo,
              quantita: result.length,
              nome_kit: result[0]?.titolo || result[0]?.nome || 'Kit manuale',
            }
          );
          log.info('Attivita di creazione registrata', { ...traccia, autore: req.session.id_utente });
        } else {
          log.info('Attivita di creazione non registrata: chiamata senza utente', traccia);
        }

        log.info('Risposta inviata', { ...traccia, esito: 'runtime', runtime: resultInizioLavorazionePerIstanta.length, ...durata() });
        res.status(HttpStatusCode.OK).json({ esito: true, content: resultInizioLavorazionePerIstanta, error: "" });
        return;
      } else if (richiestaMaschera) {
        const content = await Promise.all((result as DESIGN_KIT[])
          .filter(k => eSuMaschera(k, proxyPerIstanta))
          .map(k => this.kitConMaschera(k, data.idPromo, proxyPerIstanta)));
        log.info('Sola lettura: restituiti i kit maschera', { ...traccia, combinazioni: content.length, ...durata() });
        res.status(HttpStatusCode.OK).json({ error: "", esito: true, content });
      } else {
        log.info('Sola lettura: restituite le combinazioni', { ...traccia, combinazioni: result.length, ...durata() });
        res.status(HttpStatusCode.OK).json({ error: "", esito: true, content: result });
      }
    } catch (error: any) {
      log.error('Richiesta fallita', error, { ...traccia, ...parametri, ...durata() });
      this.handleError(res, error);
    }
  }




  // === TASK-2a519749: kit maschera (lib/areeCanali/maschera.ts, services/kitMaschera.ts) ===

  /** I tipi di export del kit maschera nella forma di FicoRuntimeKit.tipiDiExportInKit (come un runtime). */
  private tipiPerIstanta(kit: { tipiDiExportInKit: readonly TipoDiExportSalvato[] | null }): Array<Record<string, unknown>> {
    return (kit.tipiDiExportInKit ?? []).map(t => ({
      ...t,
      tipoDiExportGuidID: t.tipo_di_export_guid_id,
      useWebhook: t.use_webhook,
      webhookEvents: t.webhook_events,
    }));
  }

  /** Il runtime pilota come oggi un runtime, con i tipi di export del kit maschera e `maschera` completo (contratto §3, avviato). */
  private async kitPilotaConMaschera(kit: KitMascheraConFigli, proxy: ProxyNoti, attiveNote?: Set<string>): Promise<Record<string, unknown>> {
    const assi = assiMaschera({ guidCanale: kit.idCanale, guidArea: kit.idArea }, proxy);
    const [attive, pilota] = await Promise.all([
      attiveNote ? Promise.resolve(attiveNote) : combinazioniAttive(assi.canali, assi.aree),
      runtimeNormalizzato(kit.idPilota),
    ]);
    const tipiDiExportInKit = this.tipiPerIstanta(kit);
    const maschera = costruisciMaschera({ assi, titolo: kit.titolo ?? '', attive, kit, tipiDiExportInKit });
    return { ...(pilota ?? {}), tipiDiExportInKit, maschera };
  }

  /** Un design maschera per Istanta: il design con `maschera` se non e' avviato nella promo, altrimenti il pilota. */
  private async kitConMaschera(design: DESIGN_KIT, idPromo: string | undefined, proxy: ProxyNoti): Promise<Record<string, unknown>> {
    const assi = assiMaschera(design, proxy);
    const [attive, kit] = await Promise.all([
      combinazioniAttive(assi.canali, assi.aree),
      idPromo ? kitMascheraDi(idPromo, design.guidId) : Promise.resolve(null),
    ]);
    if (kit) return this.kitPilotaConMaschera(kit, proxy, attive);
    return { ...design, maschera: costruisciMaschera({ assi, titolo: design.titolo ?? '', attive }) };
  }

  /** L'attivita' di avvio di un runtime, come per l'avvio automatico. Un errore non ferma l'avvio. */
  private registraAttivitaAvvio(req: Request, design: DESIGN_KIT, idPromo: string, traccia: Record<string, unknown>): void {
    log.info('Attivita di creazione registrata', { ...traccia, autore: req.session.id_utente ?? 'sistema' });
    const datiAttivita = {
      titolo: design.titolo,
      guidId: design.guidId,
      guidIdFormato: design.guidFormato,
      guidIdCanale: design.guidCanale,
      guidIdArea: design.guidArea,
      guidIdPv: design.guidPv ?? "",
      quantita: design.quantitaCopie,
      tipo: design.tipo,
      idPromo
    };
    //FIXME attenzione: senza utente si passa null e non "System", perché il DB crashava
    ServerUtils.CREA_ATTIVITA(
      req.session.id_utente != undefined ? req.session.id_utente as string : null,
      TIPO_ATTIVITA.CREAZIONE_RUNTIME_KIT_AUTOMATICO,
      CATEGORIA_ATTIVITA.PRODUZIONE,
      datiAttivita).catch(error => log.warn('Attivita di creazione runtime non registrata', { ...traccia, error }))
  }

  private async promoInLavorazione(idPromo: string, traccia: Record<string, unknown>): Promise<void> {
    await Promo.update(
      { updatedat: new Date(), stato: STATO_PROMO.IN_LAVORAZIONE },
      {
        where: {
          id_promo: idPromo
        }
      }
    );
    log.info('Primo runtime della promo: promo passata a IN_LAVORAZIONE', { ...traccia, idPromo });
  }

  /**
   * Avvio di un kit maschera (contratto §4): scelta valida, nessun conflitto nella promo, poi in una
   * transazione il kit, un runtime per combinazione e i legami. Un kit gia' avviato con la stessa
   * scelta si restituisce com'e'.
   */
  private async avviaKitMaschera(
    req: Request, res: Response, design: DESIGN_KIT, idPromo: string, selezioneGrezza: unknown, proxy: ProxyNoti,
    traccia: Record<string, unknown>, durata: () => { durataMs: number }
  ): Promise<void> {
    const selezione = selezioneDaRichiesta(selezioneGrezza);
    if (!selezione) {
      log.warn('Scelta dei membri non valida: risposta 400', { ...traccia, ...durata() });
      res.status(HttpStatusCode.BAD_REQUEST).json({ esito: false, error: 'Scelta dei membri non valida: servono canali, aree, pilotaCanale e pilotaArea.' });
      return;
    }
    const assi = assiMaschera(design, proxy);
    const attive = await combinazioniAttive(assi.canali, assi.aree);
    const esito = validaSelezione(assi, selezione, attive);
    if (esito.ok === false) {
      log.warn('Scelta dei membri respinta: risposta 400', { ...traccia, motivo: esito.error, mancanti: esito.combinazioniMancanti?.length ?? 0, ...durata() });
      res.status(HttpStatusCode.BAD_REQUEST).json({
        esito: false,
        error: esito.error,
        ...(esito.combinazioniMancanti ? { combinazioniMancanti: esito.combinazioniMancanti } : {}),
      });
      return;
    }

    const esistente = await kitMascheraDi(idPromo, design.guidId);
    if (esistente) {
      const sceltaEsistente = selezioneDelKit(esistente);
      if (!stessaScelta(sceltaEsistente, selezione)) {
        log.warn('Kit maschera gia avviato con un\'altra scelta: risposta 409', { ...traccia, idKitMaschera: esistente.id, ...durata() });
        res.status(HttpStatusCode.CONFLICT).json({
          esito: false,
          error: 'Il kit maschera è già avviato in questa promo con un\'altra scelta di canali, aree o pilota.',
          sceltaEsistente,
        });
        return;
      }
      log.info('Kit maschera gia avviato con la stessa scelta: restituito quello', { ...traccia, idKitMaschera: esistente.id, ...durata() });
      res.status(HttpStatusCode.OK).json({ esito: true, content: [await this.kitPilotaConMaschera(esistente, proxy, attive)], error: "" });
      return;
    }

    const conflitti = await runtimeViviSulleCombinazioni(idPromo, design.guidIdRaccoglitore, design.guidFormato, esito.combinazioni);
    if (conflitti.length > 0) {
      log.warn('Combinazioni del kit maschera gia occupate nella promo: risposta 409', { ...traccia, conflitti: conflitti.map(c => c.guidIdRuntime), ...durata() });
      res.status(HttpStatusCode.CONFLICT).json({
        esito: false,
        error: 'Nella promo ci sono già kit sulle stesse combinazioni, con lo stesso raccoglitore e formato: Istanta li unirebbe ai figli del kit maschera.',
        conflitti: conflitti.map(({ guidCanale, guidArea, titolo }) => ({ guidCanale, guidArea, titolo })),
      });
      return;
    }

    const kitPerPromo = await this.kitRuntimeService.getAllKitRuntimeByIdPromo(idPromo);
    const voci = await vociAnagrafica(esito.scelta.canali, esito.scelta.aree);
    const creato = await creaKitMascheraConFigli({
      design: design as unknown as DesignDaAvviare,
      idPromo,
      scelta: esito.scelta,
      pilota: esito.pilota,
      combinazioni: esito.combinazioni,
      voci,
    });
    log.info('Kit maschera creato', { ...traccia, idKitMaschera: creato.id, idDesign: design.guidId, idPromo, figli: creato.figli.length, idPilota: creato.idPilota });
    this.registraAttivitaAvvio(req, design, idPromo, traccia);
    if (kitPerPromo.length == 0) {
      await this.promoInLavorazione(idPromo, traccia);
    }
    log.info('Risposta inviata', { ...traccia, esito: 'kitMaschera', runtime: creato.figli.length, ...durata() });
    res.status(HttpStatusCode.OK).json({ esito: true, content: [await this.kitPilotaConMaschera(creato, proxy, attive)], error: "" });
  }

  /** Il kit maschera per la pagina del kit: figli vivi con nomi e codici, pilota, tipi di export. */
  private async vistaKitMaschera(req: Request, kit: KitMascheraConFigli): Promise<Record<string, unknown>> {
    const vivi = figliVivi(kit.figli);
    const [voci, tipiDiExport] = await Promise.all([
      vociAnagrafica([...new Set(vivi.map(f => f.guidCanale))], [...new Set(vivi.map(f => f.guidArea))]),
      this.vistaTipiDiExport(req, this.kitDaCambiare(kit)),
    ]);
    return {
      id: kit.id,
      idPromo: kit.idPromo,
      idDesign: kit.idDesign,
      titolo: kit.titolo,
      idPilota: kit.idPilota,
      canaliScelti: kit.canaliScelti,
      areeScelte: kit.areeScelte,
      tipiDiExportInKit: this.tipiPerIstanta(kit),
      tipiDiExport,
      figli: vivi.map(f => ({
        guidIdRuntime: f.guidIdRuntime,
        guidCanale: f.guidCanale,
        guidArea: f.guidArea,
        stato: f.stato,
        nomeCanale: voci.canali.get(f.guidCanale)?.nome ?? '',
        codiceCanale: voci.canali.get(f.guidCanale)?.codice ?? '',
        nomeArea: voci.aree.get(f.guidArea)?.nome ?? '',
        codiceArea: voci.aree.get(f.guidArea)?.codice ?? '',
        pilota: f.guidIdRuntime === kit.idPilota,
      })),
    };
  }

  /** GET /kitMaschera/diRuntime/:idRuntime: il kit maschera di un runtime figlio; content null per un runtime normale. */
  private async getKitMascheraDiRuntime(req: Request<{ idRuntime: string }>, res: Response): Promise<void> {
    try {
      const kit = await kitMascheraDelFiglio(req.params.idRuntime);
      res.status(HttpStatusCode.OK).json({ esito: true, content: kit ? await this.vistaKitMaschera(req, kit) : null, error: "" });
    } catch (error: unknown) {
      this.handleError(res, error);
    }
  }

  /**
   * PUT /kitMaschera/:id/pilota { guidIdRuntime } (contratto §6): il nuovo pilota deve essere un figlio
   * vivo. Prima Istanta (aggiornaPilota), poi FP: se Istanta non conferma il pilota resta quello di prima.
   */
  private async cambiaPilotaKitMaschera(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const guidIdRuntime = (req.body ?? {}).guidIdRuntime;
      if (typeof guidIdRuntime !== 'string' || guidIdRuntime.trim() === '') {
        res.status(HttpStatusCode.BAD_REQUEST).json({ esito: false, content: null, error: 'Indica il runtime del nuovo pilota.' });
        return;
      }
      const kit = await kitMascheraPerId(req.params.id);
      if (!kit) {
        res.status(HttpStatusCode.NOT_FOUND).json({ esito: false, content: null, error: 'Kit maschera non trovato.' });
        return;
      }
      if (!figliVivi(kit.figli).some(f => f.guidIdRuntime === guidIdRuntime)) {
        res.status(HttpStatusCode.BAD_REQUEST).json({ esito: false, content: null, error: 'Il pilota deve essere uno dei kit figli ancora vivi del kit maschera.' });
        return;
      }
      if (kit.idPilota === guidIdRuntime) {
        res.status(HttpStatusCode.OK).json({ esito: true, content: await this.vistaKitMaschera(req, kit), error: "" });
        return;
      }
      const conNuovoPilota: KitMascheraConFigli = { ...kit, idPilota: guidIdRuntime };
      const kitPerIstanta = await this.kitPilotaConMaschera(conNuovoPilota, await caricaProxy());
      const esitoIstanta = await scriviSuIstanta(req, '/FicoProcess/aggiornaPilota', 'POST', {
        guidIdKitMaschera: kit.id,
        guidPromo: kit.idPromo,
        kit: kitPerIstanta,
      });
      if (!esitoIstanta.sincronizzato) {
        log.warn('Cambio pilota non confermato da Istanta: pilota invariato', { idKitMaschera: kit.id, guidIdRuntime });
        res.status(HttpStatusCode.BAD_GATEWAY).json({
          esito: false, content: null, error: 'Istanta non ha confermato il cambio del pilota: il pilota resta quello di prima.',
        });
        return;
      }
      await salvaPilota(kit.id, guidIdRuntime);
      log.info('Pilota del kit maschera cambiato', { idKitMaschera: kit.id, da: kit.idPilota, a: guidIdRuntime, utente: req.session?.id_utente });
      res.status(HttpStatusCode.OK).json({ esito: true, content: await this.vistaKitMaschera(req, conNuovoPilota), error: "" });
    } catch (error: unknown) {
      this.handleError(res, error);
    }
  }

  /** Un kit maschera per il cambio dei tipi di export: contano gli stati e il materiale dei figli vivi. */
  private kitDaCambiare(kit: KitMascheraConFigli): KitConTipi {
    const vivi = figliVivi(kit.figli);
    return {
      id: kit.id, idPromo: kit.idPromo, tipi: kit.tipiDiExportInKit ?? [], maschera: true,
      runtime: vivi.map(f => f.guidIdRuntime), stati: vivi.map(f => f.stato),
    };
  }

  /** I tipi di export di un kit avviato per la sua pagina: quali ha, quali non si tolgono, perche' non si cambiano. */
  private async vistaTipiDiExport(req: Request, kit: KitConTipi): Promise<VistaTipiDiExport> {
    const [disponibili, conMateriale, blocco] = await Promise.all([
      tipiDiExportDisponibili(), tipiConMateriale(kit.runtime), this.bloccoDelKit(req, kit),
    ]);
    return { disponibili, scelti: guidDeiTipi(kit.tipi), conMateriale, blocco };
  }

  private async bloccoDelKit(req: Request, kit: KitConTipi): Promise<string | null> {
    const promo = kit.idPromo ? await Promo.findOne({ where: { id_promo: kit.idPromo }, attributes: ['stato'], raw: true }) : null;
    return bloccoTipiDiExport({
      stati: kit.stati, maschera: kit.maschera, statoPromo: promo?.stato, superadmin: req.session?.tipo_utente === TIPO_UTENTI.SUPERADMIN,
    });
  }

  /**
   * TASK-4a7463f3: cambia i tipi di export di un kit avviato, normale o maschera. I tipi che restano tengono
   * filtro e webhook. Prima Istanta (aggiornaTipiDiExport sulla lavorazione), poi FP con `salva`: se Istanta non
   * conferma non cambia niente. Restituisce i tipi salvati, o null dopo aver gia' risposto con il rifiuto.
   */
  private async cambiaTipiDiExport(
    req: Request, res: Response, kit: KitConTipi, richiesti: TipoDiExportSalvato[], salva: (tipi: TipoDiExportSalvato[]) => Promise<void>
  ): Promise<TipoDiExportSalvato[] | null> {
    const rifiuta = (stato: HttpStatusCode, error: string): null => {
      res.status(stato).json({ esito: false, content: null, error });
      return null;
    };

    const blocco = await this.bloccoDelKit(req, kit);
    if (blocco) return rifiuta(HttpStatusCode.CONFLICT, blocco);

    const [disponibili, conMateriale] = await Promise.all([tipiDiExportDisponibili(), tipiConMateriale(kit.runtime)]);
    const nomi = new Map(disponibili.map(t => [t.id, t.nome]));
    const tipi = unisciTipiDiExport(kit.tipi, richiesti);
    const gia = new Set(guidDeiTipi(kit.tipi));
    if (guidDeiTipi(tipi).some(id => !gia.has(id) && !nomi.has(id))) return rifiuta(HttpStatusCode.BAD_REQUEST, MESSAGGIO_TIPI_SCONOSCIUTI);
    const daTenere = tipiTolti(kit.tipi, richiesti).filter(id => conMateriale.includes(id));
    if (daTenere.length > 0) return rifiuta(HttpStatusCode.CONFLICT, messaggioTipiConMateriale(daTenere.map(id => nomi.get(id) ?? id)));

    const esitoIstanta = await scriviSuIstanta(req, '/FicoProcess/aggiornaTipiDiExport', 'POST', {
      guidIdLavorazione: kit.id,
      tipiDiExportInKit: this.tipiPerIstanta({ tipiDiExportInKit: tipi }),
    });
    if (!esitoIstanta.sincronizzato) {
      log.warn('Tipi di export non confermati da Istanta: kit invariato', { idKit: kit.id, maschera: kit.maschera });
      return rifiuta(HttpStatusCode.BAD_GATEWAY, MESSAGGIO_ISTANTA_NON_CONFERMA_TIPI);
    }
    await salva(tipi);
    log.info('Tipi di export del kit cambiati', {
      idKit: kit.id, maschera: kit.maschera, da: guidDeiTipi(kit.tipi), a: guidDeiTipi(tipi), utente: req.session?.id_utente,
    });
    return tipi;
  }

  /** I tipi richiesti nel corpo ({ tipiDiExportInKit }), nella forma delle colonne; null se non sono validi. */
  private tipiRichiesti(req: Request): TipoDiExportSalvato[] | null {
    const grezzi = (req.body ?? {}).tipiDiExportInKit;
    const tipi = Array.isArray(grezzi) ? tipiDiExportPerColonna(grezzi.filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object')) : [];
    return tipiRichiestiValidi(tipi) ? tipi : null;
  }

  /** GET /kitRuntime/:id/tipiDiExport: i tipi di export di un kit avviato. */
  private async getTipiDiExportKit(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const kit = await runtimeConTipi(req.params.id);
      if (!kit) {
        res.status(HttpStatusCode.NOT_FOUND).json({ esito: false, content: null, error: 'Kit non trovato.' });
        return;
      }
      const [vista, kitMaschera] = await Promise.all([
        this.vistaTipiDiExport(req, { ...kit, maschera: false, runtime: [kit.id], stati: [kit.stato] }), kitMascheraDelFiglio(kit.id),
      ]);
      const content: VistaTipiDiExport = kitMaschera ? { ...vista, blocco: MESSAGGIO_TIPI_DEL_KIT_MASCHERA } : vista;
      res.status(HttpStatusCode.OK).json({ esito: true, content, error: "" });
    } catch (error: unknown) {
      this.handleError(res, error);
    }
  }

  /** PUT /kitRuntime/:id/tipiDiExport { tipiDiExportInKit }: i tipi di export di un kit avviato, non figlio di un kit maschera. */
  private async aggiornaTipiDiExportKit(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const richiesti = this.tipiRichiesti(req);
      if (!richiesti) {
        res.status(HttpStatusCode.BAD_REQUEST).json({ esito: false, content: null, error: MESSAGGIO_TIPI_NON_VALIDI });
        return;
      }
      const runtime = await runtimeConTipi(req.params.id);
      if (!runtime) {
        res.status(HttpStatusCode.NOT_FOUND).json({ esito: false, content: null, error: 'Kit non trovato.' });
        return;
      }
      if (await kitMascheraDelFiglio(runtime.id)) {
        res.status(HttpStatusCode.CONFLICT).json({ esito: false, content: null, error: MESSAGGIO_TIPI_DEL_KIT_MASCHERA });
        return;
      }
      const kit: KitConTipi = { ...runtime, maschera: false, runtime: [runtime.id], stati: [runtime.stato] };
      const tipi = await this.cambiaTipiDiExport(req, res, kit, richiesti, nuovi => salvaTipiDiExportRuntime(runtime.id, nuovi));
      if (!tipi) return;
      res.status(HttpStatusCode.OK).json({ esito: true, content: await this.vistaTipiDiExport(req, { ...kit, tipi }), error: "" });
    } catch (error: unknown) {
      this.handleError(res, error);
    }
  }

  /** PUT /kitMaschera/:id/tipiDiExport { tipiDiExportInKit }: i tipi di export del kit maschera e dei suoi figli vivi. */
  private async aggiornaTipiDiExportKitMaschera(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const richiesti = this.tipiRichiesti(req);
      if (!richiesti) {
        res.status(HttpStatusCode.BAD_REQUEST).json({ esito: false, content: null, error: MESSAGGIO_TIPI_NON_VALIDI });
        return;
      }
      const kit = await kitMascheraPerId(req.params.id);
      if (!kit) {
        res.status(HttpStatusCode.NOT_FOUND).json({ esito: false, content: null, error: 'Kit maschera non trovato.' });
        return;
      }
      const tipi = await this.cambiaTipiDiExport(req, res, this.kitDaCambiare(kit), richiesti, nuovi => salvaTipiDiExport(kit.id, nuovi));
      if (!tipi) return;
      res.status(HttpStatusCode.OK).json({ esito: true, content: await this.vistaKitMaschera(req, { ...kit, tipiDiExportInKit: tipi }), error: "" });
    } catch (error: unknown) {
      this.handleError(res, error);
    }
  }

  private async mettiInStatoDiEliminazione(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const id = req.params.id;
      const result = await this.kitRuntimeService.mettiInStatoDiEliminazione(id);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async eliminaKitRuntime(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const id = req.params.id;
      const result = await this.kitRuntimeService.eliminaKitRuntime(id);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async eliminaFileKitRuntime(req: Request<{ id: string }>, res: Response): Promise<void> {
    try {
      const idFile = req.params.id;
      const result = await this.kitRuntimeService.eliminaFileKitRuntime(idFile);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async avvioRevisioneKitManuale(req: Request, res: Response): Promise<void> {
    try {
      const idLavorazione = req.body.idLavorazione;
      const result = await this.kitRuntimeService.avvioRevisioneKitManuale(idLavorazione);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async avvioRevisioneKitAutomatico(req: Request, res: Response): Promise<void> {
    try {
      const idLavorazione = req.body.idLavorazione;
      const result = await this.kitRuntimeService.avvioRevisioneKitAutomatico(idLavorazione);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async riportaInLavorazione(req: Request, res: Response): Promise<void> {
    try {
      const { idLavorazione, filesAccepted, filesRejected } = req.body;
      const result = await this.kitRuntimeService.riportaInLavorazione(idLavorazione, filesAccepted, filesRejected, req);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async riportaInLavorazioneConErroriAutomatico(req: Request, res: Response): Promise<void> {
    try {
      const { idLavorazione, filesAccepted, filesRejected } = req.body;
      const result = await this.kitRuntimeService.riportaInLavorazioneConErroriAutomatico(idLavorazione, filesAccepted, filesRejected, req);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async pubblicaKitRuntime(req: Request, res: Response): Promise<void> {
    try {
      const idLavorazione = req.body.idLavorazione;
      const result = await this.kitRuntimeService.pubblicaKitRuntime(idLavorazione, req);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getAllKitRuntime(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.kitRuntimeService.getAllKitRuntime();
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async cambioStatoCombinazione(req: Request, res: Response): Promise<void> {
    try {
      const { guidId, stato } = req.body;
      const result = await this.kitRuntimeService.cambioStatoCombinazione(guidId, stato);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  // === Handlers from PromoController ===

  private async getKitRuntimeByPromo(req: Request<{ idPromo: string }>, res: Response): Promise<void> {
    try {
      const idPromo = req.params.idPromo;
      const allKitRuntime = await this.kitRuntimeService.getAllKitRuntimeByIdPromo(idPromo);
      const published = allKitRuntime.filter(
        (kit: any) => kit.stato_lavorazione === STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO
      );
      res.status(HttpStatusCode.OK).json(published);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  /**
   * I20-1271: GET /api/getAreeKitByPromo?idPromo=<id>,<id>,... -> { aree: { <id>: ["A", ...] } }.
   * Gli id si possono anche ripetere (?idPromo=a&idPromo=b). Al massimo MAX_PROMO_AREE promo per chiamata.
   */
  private async getAreeKitByPromo(req: Request, res: Response): Promise<void> {
    try {
      const grezzi = ([] as unknown[]).concat(req.query.idPromo ?? []);
      const idPromo = grezzi
        .flatMap(v => typeof v === 'string' ? v.split(',') : [])
        .map(v => v.trim())
        .filter(Boolean);
      if (idPromo.length > MAX_PROMO_AREE) {
        res.status(HttpStatusCode.BAD_REQUEST).json({ message: `Al massimo ${MAX_PROMO_AREE} promo per richiesta` });
        return;
      }
      const aree = await this.kitRuntimeService.getAreeKitByPromo(idPromo);
      res.status(HttpStatusCode.OK).json({ aree });
    } catch (error: unknown) {
      this.handleError(res, error);
    }
  }

  private async getAllKitRuntimeByPromo(req: Request<{ idPromo: string }>, res: Response): Promise<void> {
    try {
      const idPromo = req.params.idPromo;
      const allKitRuntime = await this.kitRuntimeService.getAllKitRuntimeByIdPromo(idPromo);
      res.status(HttpStatusCode.OK).json(allKitRuntime);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getKitRunTimeById(req: Request, res: Response): Promise<void> {
    try {
      const id = req.query.id as string;
      const getFiles = req.query.get_files !== 'false';
      const result = await this.kitRuntimeService.getKitRuntimeById(id);
      // Il nome leggibile del kit (spec interfaccia-operatore "Nome leggibile del kit di lavorazione")
      if (result) result.nome = await this.kitRuntimeService.nomeLeggibile(result);

      if (getFiles) {
        const files = await this.kitRuntimeService.getFilesRuntimeByIdKitRuntime(id);
        res.status(HttpStatusCode.OK).json({ ...result, files });
      } else {
        res.status(HttpStatusCode.OK).json(result);
      }
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getKitRunTimeFilesPaginated(req: Request, res: Response): Promise<void> {
    try {
      const { id, page, pageSize, search, searchProperty } = req.query;

      if (!id) {
        res.status(HttpStatusCode.BAD_REQUEST).json({ message: 'id parameter is required' });
        return;
      }

      const result = await this.kitRuntimeService.getFilesRuntimeByIdKitRuntimePaginated({
        idKitRuntime: id as string,
        page: page ? parseInt(page as string) : 1,
        pageSize: pageSize ? parseInt(pageSize as string) : 24,
        search: (search as string) || '',
        searchProperty: (searchProperty as string) || '',
      });

      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async clearAllFilesKitRuntime(req: Request<{ idKitRuntime: string; guidIdExport: string }>, res: Response): Promise<void> {
    try {
      const { idKitRuntime, guidIdExport } = req.params;
      // TASK-2a519749 (contratto §7): per un kit maschera si svuotano i destinatari (pilota o tutti i
      // figli vivi); per un runtime normale propagazione e guidPilotaAtteso si ignorano
      const kitMaschera = await kitMascheraPerId(idKitRuntime);
      if (kitMaschera) {
        if (pilotaCambiato(req.query.guidPilotaAtteso, kitMaschera.idPilota)) {
          res.status(HttpStatusCode.CONFLICT).json({ esito: false, message: MESSAGGIO_PILOTA_CAMBIATO, error: MESSAGGIO_PILOTA_CAMBIATO });
          return;
        }
        const destinatari = destinatariPropagazione(kitMaschera, propagazioneDa(req.query.propagazione));
        for (const destinatario of destinatari) {
          await this.kitRuntimeService.clearAllFilesKitRuntime(destinatario, guidIdExport);
        }
        log.info('Materiale del kit maschera svuotato', { idKitMaschera: idKitRuntime, guidIdExport, destinatari });
        res.status(HttpStatusCode.OK).json({ message: "File eliminati con successo" });
        return;
      }
      await this.kitRuntimeService.clearAllFilesKitRuntime(idKitRuntime, guidIdExport)
      res.status(HttpStatusCode.OK).json({ message: "File eliminati con successo" });
    } catch (error: any) {
      this.handleError(res, error);
    }
  }

  private async getFilesPerGestioneLavorazione(req: Request<{ idKit: string }>, res: Response): Promise<void> {
    try {
      const idKit = req.params.idKit;
      const result = await this.kitRuntimeService.getFilesPerGestioneLavorazione(idKit, req);
      res.status(HttpStatusCode.OK).json(result);
    } catch (error: any) {
      this.handleError(res, error);
    }
  }
}
