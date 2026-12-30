import dayjs from 'dayjs';
import isBetween from 'dayjs/plugin/isBetween';
import { Request as ExpressRequest } from 'express';
import { createHmac } from 'node:crypto';
import { Op, QueryTypes, type GroupedCountResultItem, type WhereOptions } from 'sequelize';
import { v4 as uuidv4, validate as eUuid } from 'uuid';
import { Colorize } from '../../../lib/Colorize';
import { ordinaPerMerceologia } from '../../../lib/ordinamentoMerceologico';
import { STATO_PROMO, TIPO_CONTEXT } from '../../../lib/enums';
import { BadRequestError, DatabaseError, ExternalApiError, NotFoundError, wrapApiError, wrapDatabaseError, wrapNotFoundError } from '../../../lib/errors';
import {
  AnalisiMomentoTracciato,
  DataFields,
  DataWebPliant,
  DimensioneVisibilitaPromo,
  IndesignPluginExport,
  MenaboCodiciDivisione,
  MenaboLayoutDivisioneSalvata,
  MenaboLayoutSalvato,
  SaveMenaboLayoutRequest,
} from '../../../lib/types';
import { leggiContestoAccesso } from '../accessi/contestoAccesso';
import type { IAgenziaLib } from '../agenzia_lib/types';
import config from '../config';
import { sequelize } from '../db';
import { chiamaHttp, destinazioneDi } from '../http/clienteHttp';
import { CreatePromoDTO, PromoResponseDTO, UpdatePromoDTO, type PromoContextItem, type VerificaArchivioDTO, type VerificaArchivioPromoDTO } from '../dto';
import { IConfigService } from '../interfaces/IConfigService';
import { IIstantaService } from '../interfaces/IIstantaService';
import { IPromoService } from '../interfaces/IPromoService';
import type { IWebPliantService } from '../interfaces/IWebPliantService';
import { log } from '../logger';
import { Area } from '../models/aree';
import { Canale } from '../models/canali';
import { GDO } from '../models/gdo';
import { OrdiniDiStampa } from '../models/ordini_di_stampa';
import { Promo, PromoAttributes } from '../models/promo';
import { RuntimeKit } from '../models/runtime_kit';
import { Tracciati } from '../models/tracciati';
import { TracciatiMomento } from '../models/tracciati_momento';
import type { IPromoRepository } from '../repositories/PromoRepository';
import { isStessaPromo, normalizePromoModel } from '../utils/PromoModelUtils';
import { ServerUtils } from '../utils/ServerUtils';
import { verificaRisposta } from '../utils/rispostaServizi';
import { statoAutomaticoPromo } from '../utils/statoAutomaticoPromo';
import { statoIstantaTracciati } from './AllineamentoIstanta';
import { OrdinamentoMerceologicoService } from './OrdinamentoMerceologicoService';
import { normalizzaMeta } from './visibilitaPromoUtils';
dayjs.extend(isBetween);


// Istanta rifiuta l'eliminazione definitiva di una promo con importazioni, tracciati o
// lavorazioni (I20-1052): niente kit e niente tracciati, altrimenti solo eliminazione non definitiva
async function eliminabileDefinitivamente(idPromo: string, kitCollegati: number): Promise<boolean> {
  return kitCollegati === 0 && (await Tracciati.count({ where: { id_promo_tracciati: idPromo } })) === 0;
}

/** Colonne di promo che servono a rispostaPromo: menabo_layout e meta restano nel database. */
const COLONNE_RISPOSTA_PROMO: (keyof PromoAttributes)[] = [
  'id_promo', 'nome_promo', 'data_registrazione', 'validita_dal', 'validita_al', 'data_scadenza',
  'offset_visibilita', 'stato', 'context', 'gdo',
];

/** Stati che la vista "Promozioni in corso" non mostra: le eliminate invece si', come sempre. */
const STATI_FUORI_DA_IN_CORSO = [STATO_PROMO.VALIDA, STATO_PROMO.VALIDA_CON_ERRORI, STATO_PROMO.ARCHIVIATA];

/** Nome della promo per i confronti: maiuscole e spazi ai lati non contano. */
const chiaveNome = (nome: string): string => String(nome ?? '').trim().toLowerCase();

/** Vero se l'id e' una GDO esistente. Un testo che non e' un uuid non si cerca: PostgreSQL darebbe un errore di sintassi. */
async function esisteGdo(idGdo: string): Promise<boolean> {
  if (typeof idGdo !== 'string' || !eUuid(idGdo)) return false;
  return (await GDO.findByPk(idGdo, { attributes: ['id_gdo'] })) !== null;
}

/** Righe per promo da un count raggruppato: una promo senza righe non compare e vale 0. */
function conteggioPerPromo(gruppi: GroupedCountResultItem[], colonna: string): Map<string, number> {
  return new Map(gruppi.map(gruppo => [String(gruppo[colonna]), gruppo.count]));
}

interface KitDellaPromo {
  numeroKit: number;
  /** Come eliminabileDefinitivamente: niente kit e niente tracciati */
  eliminabile: boolean;
}

/**
 * Kit collegati ed eliminabilita' definitiva delle promo di un elenco con due query in tutto, in
 * parallelo: kit e tracciati contati per promo con un COUNT ... GROUP BY ciascuno (prima: per ogni
 * promo i kit interi, e i tracciati se non aveva kit).
 */
async function kitDellePromo(idPromo: string[]): Promise<(id: string) => KitDellaPromo> {
  const [kit, tracciati] = await Promise.all([
    RuntimeKit.count({ where: { id_promo: { [Op.in]: idPromo } }, group: ['id_promo'] }),
    Tracciati.count({ where: { id_promo_tracciati: { [Op.in]: idPromo } }, group: ['id_promo_tracciati'] })
  ]);
  const kitPerPromo = conteggioPerPromo(kit, 'id_promo');
  const tracciatiPerPromo = conteggioPerPromo(tracciati, 'id_promo_tracciati');
  return (id) => {
    const numeroKit = kitPerPromo.get(id) ?? 0;
    return { numeroKit, eliminabile: numeroKit === 0 && (tracciatiPerPromo.get(id) ?? 0) === 0 };
  };
}

/** Le promo di un elenco nella forma di rispostaPromo, nello stesso ordine: senza promo nessuna query. */
async function risposteElencoPromo(promoData: PromoAttributes[]): Promise<PromoResponseDTO[]> {
  if (promoData.length === 0) return [];
  const kitDi = await kitDellePromo(promoData.map(p => p.id_promo));
  return promoData.map(p => {
    const { numeroKit, eliminabile } = kitDi(p.id_promo);
    return rispostaPromo(p, numeroKit, eliminabile);
  });
}

/** Una promo negli elenchi (GET /api/promo e /api/promo/in-corso): campi e ordine delle chiavi. */
function rispostaPromo(promoData: PromoAttributes, numeroKitCollegati: number, eliminabile: boolean): PromoResponseDTO {
  return {
    id: promoData.id_promo,
    nome: promoData.nome_promo,
    data_registrazione: promoData.data_registrazione!,
    validita_dal: promoData.validita_dal!,
    validita_al: promoData.validita_al!,
    data_scadenza: promoData.data_scadenza!,
    offset_visibilita: promoData.offset_visibilita,
    stato: promoData.stato,
    context: Array.isArray(promoData.context) ? promoData.context : [],
    gdo: promoData.gdo,
    is_active: dayjs().isBetween(dayjs(promoData.validita_dal), dayjs(promoData.validita_al), null, '[]'),
    is_expired: dayjs().isAfter(dayjs(promoData.validita_al)),
    days_until_expiry: dayjs(promoData.data_scadenza).diff(dayjs(), 'day'),
    days_since_start: dayjs().diff(dayjs(promoData.validita_dal), 'day'),
    is_deletable: eliminabile,
    numero_kit_collegati: numeroKitCollegati
  };
}

/**
 * URL di una chiamata runtime verso Fidelity, oppure null se il percorso non e relativo:
 * schema, host, "//host" o "@host" porterebbero la firma interna fuori da Fidelity.
 */
export function urlInternoFidelity(baseUrl: string, percorso: string): string | null {
  if (!percorso.startsWith('/') || percorso.startsWith('//') || percorso.includes('\\')) return null;
  const url = baseUrl + percorso;
  try {
    return new URL(url).origin === new URL(baseUrl).origin ? url : null;
  } catch {
    return null;
  }
}

/** Il percorso con ?idGdo= della GDO indicata, al posto di un eventuale idGdo gia' presente. */
function conIdGdo(percorso: string, idGdo: string): string {
  const [base, query] = percorso.split('?', 2);
  const parametri = new URLSearchParams(query);
  parametri.set('idGdo', idGdo);
  return `${base}?${parametri}`;
}

export class PromoService implements IPromoService {
  constructor(
    private webPliantService: IWebPliantService,
    private istantaService: IIstantaService,
    private promoRepository: IPromoRepository,
    private agenziaLib: IAgenziaLib,
    private configService: IConfigService,
    private ordinamentoMerceologicoService: OrdinamentoMerceologicoService = new OrdinamentoMerceologicoService()
  ) { }

  private normalizeInternalOriginalUrl(url: string): string {
    if (!url) return '/';
    if (url.startsWith('http://') || url.startsWith('https://')) {
      try {
        const parsed = new URL(url);
        return `${parsed.pathname}${parsed.search}` || '/';
      } catch {
        return '/';
      }
    }
    return url.startsWith('/') ? url : `/${url}`;
  }

  private buildInternalRequestHeaders(req: ExpressRequest, method: string, originalUrl: string): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };

    const authorization = req.headers.authorization;
    if (typeof authorization === 'string' && authorization.trim().length > 0) {
      headers.Authorization = authorization;
    }

    const secret = config.INTERNAL_REQUEST_SECRET;
    if (!secret) {
      return headers;
    }

    const timestamp = Date.now().toString();
    const normalizedMethod = method.toUpperCase();
    const normalizedUrl = this.normalizeInternalOriginalUrl(originalUrl);
    const payload = `${normalizedMethod}\n${normalizedUrl}\n${timestamp}`;
    const signature = createHmac('sha256', secret).update(payload).digest('hex');

    headers['x-internal-request-ts'] = timestamp;
    headers['x-internal-request-signature'] = signature;

    return headers;
  }

  /**
   * Chiamata runtime del contesto verso Fidelity stessa (url che inizia con "."). Porta
   * l'Authorization dell'utente e la firma interna, quindi parte solo verso un percorso relativo
   * di Fidelity: un URL assoluto viene rifiutato senza chiamarlo. La richiesta firmata non ha la
   * sessione dell'utente, quindi la sua GDO viaggia in ?idGdo=: senza, le route filtrate per GDO
   * rispondono con un elenco vuoto.
   */
  private async eseguiChiamataInterna(req: ExpressRequest, chiamata: { url: string; metodo?: string; body?: unknown }): Promise<any> {
    const percorso = chiamata.url.replace(/^\./, ''); // Rimuovi il punto iniziale
    const baseUrl = config.VITE_API_URL.split("/api")[0] || 'http://localhost:3000';
    if (!urlInternoFidelity(baseUrl, percorso)) {
      log.warn('Chiamata runtime del contesto rifiutata: non e un percorso relativo di Fidelity', { url: destinazioneDi(percorso) });
      throw wrapApiError(new Error('Chiamata runtime del contesto non ammessa'), {
        message: 'Chiamata runtime del contesto non ammessa',
        service: 'INTERNAL',
        endpoint: 'chiamata_runtime del contesto'
      });
    }
    const idGdo = (await leggiContestoAccesso(req))?.idGdo;
    const relativeUrl = idGdo ? conIdGdo(percorso, idGdo) : percorso;
    const url = baseUrl + relativeUrl;
    const method = chiamata.metodo || 'GET';
    const body = chiamata.body ? JSON.stringify(chiamata.body) : undefined;
    const headers = this.buildInternalRequestHeaders(req, method, relativeUrl);

    const response = await chiamaHttp(url, {
      method,
      headers,
      body: method !== 'GET' && body ? body : undefined,
      categoria: 'lettura',
    });

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw wrapApiError(new Error(`Errore chiamata interna: ${response.statusText}`), {
        message: `Errore chiamata interna: ${response.statusText}`,
        service: 'INTERNAL',
        endpoint: url
      });
    }

    return await response.json();
  }

  private normalizeMenaboTracciati(risultato: unknown): AnalisiMomentoTracciato[] {
    const source = (() => {
      if (Array.isArray(risultato)) return risultato;
      if (risultato && typeof risultato === 'object' && Array.isArray((risultato as any).tracciati)) {
        return (risultato as any).tracciati as unknown[];
      }
      return [];
    })();

    return source
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const raw = item as Record<string, unknown>;
        const rawRecords = Array.isArray(raw.records) ? raw.records : [];
        const records = rawRecords
          .filter((record) => record != null && typeof record === 'object')
          .map((record) => ({ ...(record as DataFields) }));

        return {
          guidCanale: String(raw.guidCanale ?? ''),
          guidArea: String(raw.guidArea ?? ''),
          context: typeof raw.context === 'string' ? raw.context : JSON.stringify(raw.context ?? []),
          records,
        } satisfies AnalisiMomentoTracciato;
      })
      .filter((item): item is AnalisiMomentoTracciato => item !== null);
  }

  async getPromoByNome(nome: string): Promise<PromoResponseDTO> {
    try {
      const promo = await this.promoRepository.findOneWithOptions({
        where: { nome_promo: nome }
      });
      if (!promo) {
        throw wrapNotFoundError(new Error("Promozione non trovata"), {
          message: "Promozione non trovata",
          entityType: "Promo",
          entityId: nome
        });
      }
      const promoValues = normalizePromoModel(promo);
      return {
        id: promoValues.id_promo,
        nome: promoValues.nome_promo,
        data_registrazione: promoValues.data_registrazione,
        validita_dal: promoValues.validita_dal,
        validita_al: promoValues.validita_al,
        data_scadenza: promoValues.data_scadenza,
        offset_visibilita: promoValues.offset_visibilita,
        stato: promoValues.stato,
        context: promoValues.context,
        gdo: promoValues.gdo,
        is_active: dayjs().isBetween(dayjs(promoValues.validita_dal), dayjs(promoValues.validita_al), null, '[]'),
        is_expired: dayjs().isAfter(dayjs(promoValues.validita_al)),
        days_until_expiry: dayjs(promoValues.data_scadenza).diff(dayjs(), 'day'),
        days_since_start: dayjs().diff(dayjs(promoValues.validita_dal), 'day')
      } as PromoResponseDTO;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante il recupero della promozione per nome"), {
          message: "Errore durante il recupero della promozione per nome",
          operation: 'get',
          entity: 'Promo',
          details: { error }
        });
      }
    }
  }

  /**
   * Archivio storico del volantino-analyzer: per ogni nome le promo omonime, confrontate come nel
   * controllo dei doppioni (senza maiuscole e spazi ai lati), e per le non eliminate i tracciati con
   * l'MD5 del file. L'impronta la calcola PostgreSQL, cosi' i file non escono dal database.
   */
  async verificaArchivio(nomi: string[]): Promise<VerificaArchivioDTO[]> {
    const richiesti = [...new Set(nomi)];
    try {
      const promo = (await this.promoRepository.findAllWithOptions({
        where: sequelize.where(
          sequelize.fn('lower', sequelize.fn('trim', sequelize.col('nome_promo'))),
          { [Op.in]: [...new Set(richiesti.map(chiaveNome))] }
        ),
        attributes: ['id_promo', 'nome_promo', 'stato', 'validita_dal', 'validita_al'],
        order: [['validita_dal', 'ASC']],
      })).map(normalizePromoModel);
      const nonEliminate = promo.filter(p => p.stato !== STATO_PROMO.ELIMINATA).map(p => p.id_promo);
      const tracciati = nonEliminate.length
        ? await Tracciati.findAll({
          where: { id_promo_tracciati: { [Op.in]: nonEliminate } },
          attributes: ['id_tracciati', 'id_promo_tracciati', 'filename_tracciati', 'nome_tracciati',
            [sequelize.fn('md5', sequelize.col('blobfile_tracciati')), 'md5']],
          order: [['createdat', 'ASC']],
          raw: true,
        }) as unknown as Array<{ id_tracciati: string; id_promo_tracciati: string; filename_tracciati: string; nome_tracciati: string | null; md5: string }>
        : [];

      const istanta = await statoIstantaTracciati(tracciati.map(t => t.id_tracciati));
      const perNome = new Map<string, VerificaArchivioPromoDTO[]>();
      for (const p of promo) {
        const voce: VerificaArchivioPromoDTO = {
          id: p.id_promo,
          nome: p.nome_promo,
          stato: p.stato,
          validita_dal: p.validita_dal,
          validita_al: p.validita_al,
          tracciati: tracciati.filter(t => t.id_promo_tracciati === p.id_promo).map(t => ({
            id: t.id_tracciati,
            filename: t.filename_tracciati,
            nome: t.nome_tracciati || t.filename_tracciati,
            md5: t.md5,
            istanta: istanta.get(t.id_tracciati) ?? { stato: 'inviato', errore: null, tentativi: 0 },
          })),
        };
        perNome.set(chiaveNome(p.nome_promo), [...(perNome.get(chiaveNome(p.nome_promo)) ?? []), voce]);
      }
      return richiesti.map(nome => ({ nome, promo: perNome.get(chiaveNome(nome)) ?? [] }));
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante la verifica dell'archivio"), {
        message: "Errore durante la verifica dell'archivio",
        operation: 'get',
        entity: 'Promo',
        details: { error }
      });
    }
  }

  // Promo proponibili per un nuovo ordine di stampa: in corso, non eliminate, ancora senza ordine.
  // ponytail: legge id e stato di tutte le promo; con tabelle grandi passare a un NOT EXISTS in SQL
  private async idPromoSenzaOrdineDiStampa(): Promise<Set<string>> {
    const statiEsclusi = [STATO_PROMO.VALIDA, STATO_PROMO.VALIDA_CON_ERRORI, STATO_PROMO.ARCHIVIATA, STATO_PROMO.ELIMINATA];
    const [promo, ordini] = await Promise.all([
      Promo.findAll({ attributes: ['id_promo', 'stato'], raw: true }),
      OrdiniDiStampa.findAll({ attributes: ['id_promo_ordinistampa'], raw: true }),
    ]);
    const conOrdine = new Set(ordini.map((o) => o.id_promo_ordinistampa));
    return new Set(
      promo.filter((p) => !statiEsclusi.includes(p.stato) && !conOrdine.has(p.id_promo)).map((p) => p.id_promo)
    );
  }

  async contaPromoSenzaOrdineDiStampa(): Promise<number> {
    return (await this.idPromoSenzaOrdineDiStampa()).size;
  }

  async getPromoSenzaOrdineDiStampa(): Promise<PromoResponseDTO[]> {
    const [ids, promo] = await Promise.all([this.idPromoSenzaOrdineDiStampa(), this.getAllPromo()]);
    return promo
      .filter((p) => ids.has(p.id))
      .sort((a, b) => new Date(b.data_registrazione ?? 0).getTime() - new Date(a.data_registrazione ?? 0).getTime());
  }

  async getCurrentPromoCount(): Promise<number> {
    try {
      const resultCount = await this.promoRepository.countByStatoNotIn([STATO_PROMO.VALIDA, STATO_PROMO.VALIDA_CON_ERRORI, STATO_PROMO.ARCHIVIATA]);
      return resultCount;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il conteggio delle promo correnti"), {
        message: "Errore durante il conteggio delle promo correnti",
        operation: 'get',
        entity: 'Promo',
        details: { error }
      });
    }

  }


  async getAllPromoTimeline(): Promise<PromoResponseDTO[]> {
    try {
      const query = `
        SELECT
          id_promo as id,
          nome_promo as nome,
          data_scadenza,
          data_registrazione,
          validita_dal,
          validita_al,
          stato,
          offset_visibilita,
          context,
          gdo,
          CASE
            WHEN NOW() BETWEEN validita_dal AND validita_al THEN true
            ELSE false
          END as is_active,
          CASE
            WHEN NOW() > data_scadenza THEN true
            ELSE false
          END as is_expired,
          EXTRACT(DAY FROM (data_scadenza - NOW())) as days_until_expiry,
          EXTRACT(DAY FROM (NOW() - validita_dal)) as days_since_start
        FROM promo
        WHERE validita_al > NOW()
        ORDER BY validita_dal DESC
      `;

      const results = await sequelize.query(query, {
        type: QueryTypes.SELECT
      });

      return results as PromoResponseDTO[];
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il recupero delle promo per la timeline"), {
        message: "Errore durante il recupero delle promo per la timeline",
        operation: 'get',
        entity: 'Promo',
        details: { error }
      });
    }
  }

  async createPromo(data: Partial<CreatePromoDTO>): Promise<PromoResponseDTO> {
    try {
      const obj: any = {
        nome_promo: data.nome,
        data_registrazione: data.data_registrazione,
        validita_dal: data.validita_dal,
        validita_al: data.validita_al,
        data_scadenza: data.data_scadenza,
        offset_visibilita: data.offset_visibilita,
        stato: data.stato,
        context: data.context,
        gdo: data.gdo
      }
      const result = await this.promoRepository.create(obj);
      const objToReturn: PromoResponseDTO = {
        id: result.id_promo,
        nome: result.nome_promo,
        data_registrazione: result.data_registrazione,
        validita_dal: result.validita_dal,
        validita_al: result.validita_al,
        data_scadenza: result.data_scadenza!,
        offset_visibilita: result.offset_visibilita,
        stato: result.stato,
        context: result.context as PromoContextItem[],
        gdo: result.gdo,
        is_active: dayjs().isBetween(dayjs(result.validita_dal), dayjs(result.validita_al), null, '[]'),
        is_expired: dayjs().isAfter(dayjs(result.validita_al)),
        days_until_expiry: dayjs(result.data_scadenza).diff(dayjs(), 'day'),
        days_since_start: dayjs().diff(dayjs(result.validita_dal), 'day'),
        is_deletable: false,
        numero_kit_collegati: 0
      }
      return objToReturn;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante la creazione della promo"), {
        message: "Errore durante la creazione della promo",
        operation: 'create',
        entity: 'Promo',
        details: { error }
      });
    }
  }

  async inizioNuovaLavorazione(data: {
    titolo: string,
    dataDiScadenza: string,
    dataDiInizio: string,
    dataDiFine: string,
    offsetVisibilita: number,
    context: any,
    meta?: unknown
  }, idGDO: string, req: ExpressRequest): Promise<PromoResponseDTO> {
    const inizioValidita = dayjs(data.dataDiInizio, "DD/MM/YYYY");

    // promo.gdo decide chi vede la promo: con un id che non e' una GDO (prima arrivava l'id dell'utente)
    // la promo nasceva invisibile alla sua GDO. Si rifiuta prima di Istanta, che la registrerebbe.
    if (!(await esisteGdo(idGDO))) {
      throw new BadRequestError({ message: `La GDO ${idGDO} non esiste: impossibile creare la promo` });
    }

    // La stessa promo caricata due volte si blocca prima di Istanta, che la registrerebbe.
    // ponytail: controlla e poi inserisce, due richieste nello stesso istante passano
    // entrambe; per chiuderlo serve un indice univoco, possibile solo senza duplicati storici
    if (inizioValidita.isValid()) {
      const nuova = {
        nome_promo: data.titolo,
        validita_dal: inizioValidita.toDate(),
        validita_al: dayjs(data.dataDiFine, "DD/MM/YYYY").toDate(),
      };
      const stessoInizio = await this.promoRepository.findAllWithOptions({
        where: {
          validita_dal: {
            [Op.gte]: inizioValidita.startOf('day').toDate(),
            [Op.lt]: inizioValidita.add(1, 'day').startOf('day').toDate(),
          },
          // Una promo eliminata non blocca: si elimina e si ricrea (I20-1052)
          stato: { [Op.ne]: STATO_PROMO.ELIMINATA },
        },
        attributes: ['nome_promo', 'validita_dal', 'validita_al'],
      });
      if (stessoInizio.some((p) => isStessaPromo(normalizePromoModel(p), nuova))) {
        throw new BadRequestError({ message: 'Esiste già una promo con lo stesso nome e le stesse date' });
      }
    }

    const promo: any = {
      guid_id: uuidv4(),
      GDO: idGDO,
      nomePromo: data.titolo,
      dataRegistrazione: new Date(),
      validitaDal: dayjs(data.dataDiInizio, "DD/MM/YYYY").toDate(),
      validitaAl: dayjs(data.dataDiFine, "DD/MM/YYYY").toDate(),
      dataScadenza: dayjs(data.dataDiScadenza, "DD/MM/YYYY").toDate(),
      stato: STATO_PROMO.PIANIFICATA,
      context: data.context,
      offsetVisibilita: data.offsetVisibilita,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    verificaRisposta(
      await ServerUtils.sendToFICOApi<{ esito: boolean, error?: string }>(
        req,
        `${config.ISTANTA_IP_ADDRESS}/FicoProcess/inizioNuovaLavorazione`,
        "PUT",
        promo,
        undefined,
        undefined,
        { categoria: 'scrittura' }
      ),
      'ISTANTA',
      '/FicoProcess/inizioNuovaLavorazione'
    );
    const obj: PromoAttributes = {
      id_promo: promo.guid_id,
      gdo: promo.GDO,
      nome_promo: promo.nomePromo,
      data_registrazione: promo.dataRegistrazione as Date,
      validita_dal: promo.validitaDal as Date,
      validita_al: promo.validitaAl as Date,
      data_scadenza: promo.dataScadenza as Date,
      // A Istanta va sempre PIANIFICATA (il cron non le sincronizza gli stati); qui la promo nasce
      // già nello stato delle sue date: una storica del plugin è subito ARCHIVIATA, non "in corso"
      stato: statoAutomaticoPromo({
        stato: STATO_PROMO.PIANIFICATA,
        validita_dal: promo.validitaDal,
        validita_al: promo.validitaAl,
        data_scadenza: promo.dataScadenza,
      }) ?? STATO_PROMO.PIANIFICATA,
      context: promo.context as object,
      // Solo FP: meta non va a Istanta
      meta: normalizzaMeta(data.meta, {}, this.getVisibilitaOpzioni()),
      offset_visibilita: promo.offsetVisibilita,
      createdat: promo.createdAt as Date,
      updatedat: promo.updatedAt as Date
    }
    const result = await this.promoRepository.create(obj);
    if ('error' in result) {
      throw wrapDatabaseError(new Error("Errore durante la creazione della promo"), {
        message: "Errore durante la creazione della promo",
        operation: 'create',
        entity: 'Promo',
        details: { error: typeof result.error === 'string' ? new Error(result.error) : undefined }
      });
    }

    const objToReturn: PromoResponseDTO = {
      id: result.id_promo,
      nome: result.nome_promo,
      data_registrazione: result.data_registrazione,
      validita_dal: result.validita_dal,
      validita_al: result.validita_al,
      data_scadenza: result.data_scadenza!,
      offset_visibilita: result.offset_visibilita,
      stato: result.stato,
      context: result.context as PromoContextItem[],
      meta: result.meta ?? {},
      gdo: result.gdo,
      is_active: dayjs().isBetween(dayjs(result.validita_dal), dayjs(result.validita_al), null, '[]'),
      is_expired: dayjs().isAfter(dayjs(result.validita_al)),
      days_until_expiry: dayjs(result.data_scadenza).diff(dayjs(), 'day'),
      days_since_start: dayjs().diff(dayjs(result.validita_dal), 'day')
    }
    return objToReturn;
  }

  /** Dimensioni che il cliente puo scegliere come visibili nella promo; vuoto = nessuna scelta. */
  getVisibilitaOpzioni(): DimensioneVisibilitaPromo[] {
    return this.agenziaLib.visibilitaPromo ?? [];
  }

  async getContestoPerNuovaLavorazione(req: ExpressRequest): Promise<any> {
    try {
      const data = verificaRisposta<{ content: string, esito: boolean, error: string }>(
        await ServerUtils.sendToFICOApi<{ content: string, esito: boolean, error: string }>(
          req,
          `${config.ISTANTA_IP_ADDRESS}/FicoProcess/getFormContext/${TIPO_CONTEXT.NUOVA_LAVORAZIONE}`,
          "GET",
          undefined,
          undefined,
          undefined,
          { categoria: 'lettura', idempotente: true }
        ),
        'ISTANTA',
        '/FicoProcess/getFormContext'
      );

      const context = JSON.parse(data.content) as any[];

      // Esegui le chiamate in parallelo ma con un intervallo di 200ms tra ciascuna per evitare overload
      const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

      await Promise.all(
        context.map(async (c, idx) => {
          if (c.chiamata_runtime != undefined) {
            if (c.chiamata_runtime != false) {
              // Attendi un intervallo in base all'indice per scaglionare le chiamate
              if (idx > 0) {
                await delay(idx * 1000);
              }
              if (c.chiamata_runtime.url.startsWith(".")) {
                // Chiamata interna al server
                const resultChiamataRuntime = await this.eseguiChiamataInterna(req, c.chiamata_runtime);

                const val = typeof resultChiamataRuntime === "string"
                  ? JSON.parse(resultChiamataRuntime)
                  : resultChiamataRuntime;

                if (Array.isArray(val)) {
                  const valoreLavorato = val.map((v: any) => {
                    //HACK Contenuto fatto a posta per le combinazioni area canale
                    if (v && typeof v === "object" && "sigla" in v && "id" in v) {
                      return {
                        titolo: v.sigla,
                        valore: v.id
                      }
                    }
                    return undefined;
                  }).filter((item): item is { titolo: string; valore: string } => item !== undefined);
                  c.valore = valoreLavorato;
                }
                if (c.chiamata_runtime) {
                  delete c.chiamata_runtime;
                }
              } else {
                const resultChiamataRuntime = verificaRisposta<{ content: string, esito: boolean, error: string }>(
                  await ServerUtils.sendToFICOApi<{ content: string, esito: boolean, error: string }>(
                    req,
                    c.chiamata_runtime.url,
                    c.chiamata_runtime.metodo,
                    c.chiamata_runtime.body,
                    undefined,
                    undefined,
                    // Metodo ed endpoint li decide il contesto di Istanta: lettura, ma senza ripetizioni
                    { categoria: 'lettura' }
                  ),
                  'ISTANTA',
                  'chiamata_runtime del contesto'
                );

                if (typeof resultChiamataRuntime.content === "string") {
                  c.valore = JSON.parse(resultChiamataRuntime.content);
                } else {
                  c.valore = resultChiamataRuntime.content;
                }

                if (c.chiamata_runtime) {
                  delete c.chiamata_runtime;
                }
              }
            } else {
              if (c.chiamata_runtime) {
                delete c.chiamata_runtime;
              }
            }
          }
        })
      );

      return context;
    } catch (error) {
      if (error instanceof ExternalApiError) throw error;
      throw wrapDatabaseError(new Error("Errore durante il recupero del contesto per nuova lavorazione"), {
        message: "Errore durante il recupero del contesto per nuova lavorazione",
        operation: 'get',
        entity: 'ContextDinamico',
        details: { error }
      });
    }
  }


  /**
   * Contesto di importazione di piu' promo dell'archivio storico in una richiesta: le letture a
   * Istanta restano una promo alla volta, ma qui dentro e quattro per volta. Una promo non letta
   * ha il motivo e non ferma le altre.
   */
  async contestiImportazione(req: ExpressRequest, guidIds: string[]): Promise<Array<{ guidId: string; contesto?: unknown; errore?: string }>> {
    const esiti: Array<{ guidId: string; contesto?: unknown; errore?: string }> = new Array(guidIds.length);
    let prossimo = 0;
    const lettore = async () => {
      while (prossimo < guidIds.length) {
        const i = prossimo++;
        try {
          esiti[i] = { guidId: guidIds[i], contesto: await this.get_contesto_per_importazione(req, guidIds[i]) };
        } catch (error) {
          esiti[i] = { guidId: guidIds[i], errore: error instanceof Error ? error.message : String(error) };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, guidIds.length) }, lettore));
    return esiti;
  }

  async get_contesto_per_importazione(req: ExpressRequest, guidId: string = String(req.query.guidId ?? '')): Promise<any> {
    try {
      console.log(Colorize.bgBlue(config.ISTANTA_IP_ADDRESS))
      const result = verificaRisposta<{ content: string, esito: boolean, error: string | null }>(
        await ServerUtils.sendToFICOApi<{
          content: string, esito: boolean, error: string | null
        }>(
          req,
          `${config.ISTANTA_IP_ADDRESS}/FicoProcess/getFormContext/${TIPO_CONTEXT.IMPORTA_LAVORAZIONE}`,
          "GET",
          undefined,
          undefined,
          undefined,
          { categoria: 'lettura', idempotente: true }
        ),
        'ISTANTA',
        '/FicoProcess/getFormContext'
      );

      type SourceFields = {
        list: {
          content: { titolo: string; valore: string }[],
          idField: string,
          titoloField: string,
          tipoField: string,
          visible: boolean,
          esito: boolean,
          error: string | null
          nullable: boolean
        }[], esito: boolean, error: string | null
      };
      const resultDefinitivo = verificaRisposta<SourceFields>(
        await ServerUtils.sendToFICOApi<SourceFields>(
          req,
          //NOTE abbiamo cambiato la dicitura aggiungendo l'ultimo parametro che è lo scope.
          //`${config.ISTANTA_IP_ADDRESS}/FicoProcess/getSourceFields/${req.query.guidId}/importInLavorazione`,
          `${config.ISTANTA_IP_ADDRESS}/FicoProcess/getSourceFields/${guidId}`,
          "GET",
          undefined,
          undefined,
          undefined,
          { categoria: 'lettura', idempotente: true }
        ),
        'ISTANTA',
        '/FicoProcess/getSourceFields'
      );
      const context = JSON.parse(result.content)
      for (const c of context) {
        if (c.chiamata_runtime !== undefined && c.chiamata_runtime !== false) {
          try {
            console.log(Colorize.bgBlue(c.chiamata_runtime.url))
            console.log(Colorize.bgBlue(c.chiamata_runtime.metodo))
            console.log(Colorize.bgBlue(c.chiamata_runtime.body))
            if (c.chiamata_runtime.url.startsWith(".")) {
              // Chiamata interna al server
              const resultChiamataRuntime = await this.eseguiChiamataInterna(req, c.chiamata_runtime);

              const val = typeof resultChiamataRuntime === "string"
                ? JSON.parse(resultChiamataRuntime)
                : resultChiamataRuntime;

              if (Array.isArray(val)) {
                const valoreLavorato = val.map((v: any) => {
                  //HACK Contenuto fatto a posta per le combinazioni area canale
                  if (v && typeof v === "object" && "sigla" in v && "id" in v) {
                    return {
                      titolo: v.sigla,
                      valore: v.id
                    }
                  }
                  return undefined;
                }).filter((item): item is { titolo: string; valore: string } => item !== undefined);
                c.valore = valoreLavorato;
              }
              if (c.chiamata_runtime) {
                delete c.chiamata_runtime;
              }
            } else {
              const resultChiamataRuntime = verificaRisposta<{ content: string, esito: boolean, error: string }>(
                await ServerUtils.sendToFICOApi<{ content: string, esito: boolean, error: string }>(
                  req,
                  c.chiamata_runtime.url,
                  c.chiamata_runtime.metodo,
                  c.chiamata_runtime.body,
                  undefined,
                  undefined,
                  // Metodo ed endpoint li decide il contesto di Istanta: lettura, ma senza ripetizioni
                  { categoria: 'lettura' }
                ),
                'ISTANTA',
                'chiamata_runtime del contesto'
              );

              if (typeof resultChiamataRuntime.content === "string") {
                c.valore = JSON.parse(resultChiamataRuntime.content);
              } else {
                c.valore = resultChiamataRuntime.content;
              }

              if (c.chiamata_runtime) {
                delete c.chiamata_runtime;
              }
            }
          } catch (error) {
            if (error instanceof ExternalApiError) throw error;
            throw wrapDatabaseError(new Error("Errore durante l'esecuzione della chiamata runtime"), {
              message: "Errore durante l'esecuzione della chiamata runtime",
              operation: 'get',
              entity: 'ContextDinamico',
              details: { error }
            });
          }
        } else {
          if (c.chiamata_runtime) {
            delete c.chiamata_runtime;
          }
        }
      }
      let contextCiclato = resultDefinitivo.list.map(cDef => {
        if (!cDef.visible) {
          return null;
        }
        return {
          nome_field: cDef.idField,
          titolo_field: cDef.titoloField,
          tipo_field: cDef.tipoField,
          valore: cDef.content,
          dipendenze: [],
          nullable: cDef.nullable
        }
      })
      contextCiclato = contextCiclato.filter(c => c !== null);
      const contextCorretto = [
        ...context,
        ...contextCiclato
      ]
      // let contextResult = [resultAddestramenti.data.content, resultContextPromo.data.content, context]
      return contextCorretto;
    } catch (error) {
      if (error instanceof ExternalApiError) throw error;
      throw wrapDatabaseError(new Error("Errore durante il recupero del contesto per importazione"), {
        message: "Errore durante il recupero del contesto per importazione",
        operation: 'get',
        entity: 'ContextDinamico',
        details: { error }
      });
    }
  }

  async creaInizioLavorazione(data: CreatePromoDTO): Promise<PromoResponseDTO> {
    try {
      const obj: any = {
        nome_promo: data.nome,
        data_registrazione: data.data_registrazione,
        validita_dal: data.validita_dal,
        validita_al: data.validita_al,
        data_scadenza: data.data_scadenza,
        offset_visibilita: data.offset_visibilita,
        stato: data.stato,
        context: data.context,
        gdo: data.gdo
      }
      const promo = await this.promoRepository.create(obj);
      const kitCollegati = await RuntimeKit.findAll({
        where: { id_promo: promo.id_promo },
        raw: true
      });
      const isDeletable = await eliminabileDefinitivamente(promo.id_promo, kitCollegati.length);
      const objToReturn: PromoResponseDTO = {
        id: promo.id_promo,
        nome: promo.nome_promo,
        data_registrazione: promo.data_registrazione,
        validita_dal: promo.validita_dal!,
        validita_al: promo.validita_al!,
        data_scadenza: promo.data_scadenza!,
        offset_visibilita: promo.offset_visibilita,
        stato: promo.stato,
        context: promo.context as PromoContextItem[],
        gdo: promo.gdo,
        is_active: dayjs().isBetween(dayjs(promo.validita_dal), dayjs(promo.validita_al), null, '[]'),
        is_expired: dayjs().isAfter(dayjs(promo.validita_al)),
        days_until_expiry: dayjs(promo.data_scadenza).diff(dayjs(), 'day'),
        days_since_start: dayjs().diff(dayjs(promo.validita_dal), 'day'),
        is_deletable: isDeletable,
        numero_kit_collegati: kitCollegati.length
      }
      return objToReturn;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante la creazione della promozione"), {
        message: "Errore durante la creazione della promozione",
        operation: 'create',
        entity: 'Promo',
        details: { error }
      });
    }
  }

  /**
   * Tutte le promo (GET /api/promo), nell'ordine in cui le legge il database: 3 query qualunque sia
   * il numero di promo (una sola se non ce ne sono), le promo con le sole colonne della risposta e i
   * conteggi di kitDellePromo.
   */
  async getAllPromo(): Promise<PromoResponseDTO[]> {
    try {
      const promo = await this.promoRepository.findAllWithOptions({ attributes: COLONNE_RISPOSTA_PROMO });
      const risposta = await risposteElencoPromo(promo.map(p => normalizePromoModel(p)));
      return risposta;
    } catch (error) {
      console.error('[PromoService] Errore in getAllPromo:', error);
      throw wrapDatabaseError(new Error("Errore durante il recupero delle promozioni"), {
        message: "Errore durante il recupero delle promozioni",
        operation: 'get',
        entity: 'Promo',
        details: { error }
      });
    }
  }


  /**
   * Promo della vista "Promozioni in corso" (GET /api/promo/in-corso): tutte tranne le valide, le
   * valide con errori e le archiviate, dalla piu' recente per data di registrazione. La risposta e'
   * quella del filtro in memoria su getAllPromo che sostituisce, con un numero fisso di query: le
   * promo filtrate in SQL con le sole colonne usate, poi kit e tracciati contati per promo con un
   * COUNT ... GROUP BY ciascuno (prima: tutte le promo, e per ognuna i kit interi e i tracciati).
   */
  async getPromoInCorso(): Promise<PromoResponseDTO[]> {
    try {
      const promo = await this.promoRepository.findAllWithOptions({
        attributes: COLONNE_RISPOSTA_PROMO,
        where: { stato: { [Op.notIn]: STATI_FUORI_DA_IN_CORSO } },
        // A parita' di data l'ordine dipendeva dalla lettura della tabella: id_promo lo rende stabile
        order: [['data_registrazione', 'DESC'], ['id_promo', 'ASC']]
      });
      const risposta = await risposteElencoPromo(promo.map(p => normalizePromoModel(p)));
      return risposta;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il recupero delle promozioni"), {
        message: "Errore durante il recupero delle promozioni",
        operation: 'get',
        entity: 'Promo',
        details: { error }
      });
    }
  }

  async getAllPromoFiltered(params: {
    page?: number;
    pageSize?: number;
    search?: string;
    stato?: string;
    validitaDal?: string;
    validitaAl?: string;
    validitaAlFrom?: string;
    validitaAlTo?: string;
    excludeStato?: string;
    sortBy?: 'nome' | 'validita_dal' | 'validita_al' | 'stato';
    sortDirection?: 'asc' | 'desc';
  }): Promise<{
    promos: PromoResponseDTO[];
    totalItems: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
  }> {
    try {
      const {
        page = 1,
        pageSize = 10,
        search = '',
        stato = '',
        validitaDal = '',
        validitaAl = '',
        validitaAlFrom = '',
        validitaAlTo = '',
        excludeStato = '',
        sortBy = 'nome',
        sortDirection = 'asc'
      } = params;

      // Costruisci le condizioni WHERE
      const whereConditions: any = {};

      // Filtro per ricerca nome
      if (search) {
        whereConditions.nome_promo = {
          [Op.like]: `%${search}%`
        };
      }

      // Filtro per stato (priorità: se specificato 'stato', usa quello; altrimenti usa 'excludeStato')
      if (stato) {
        whereConditions.stato = stato;
      } else if (excludeStato) {
        whereConditions.stato = {
          [Op.notIn]: [excludeStato]
        };
      }

      // Filtro per data validità dal (combina multiple condizioni con Op.and)
      const validitaDalConditions: any[] = [];
      if (validitaDal) {
        validitaDalConditions.push({ [Op.gte]: new Date(validitaDal) });
      }

      if (validitaDalConditions.length === 1) {
        whereConditions.validita_dal = validitaDalConditions[0];
      } else if (validitaDalConditions.length > 1) {
        whereConditions.validita_dal = { [Op.and]: validitaDalConditions };
      }

      // Filtro per data validità al (combina multiple condizioni con Op.and)
      const validitaAlConditions: any[] = [];
      if (validitaAl) {
        validitaAlConditions.push({ [Op.lte]: new Date(validitaAl) });
      }
      if (validitaAlFrom) {
        validitaAlConditions.push({ [Op.gte]: new Date(validitaAlFrom) });
      }
      if (validitaAlTo) {
        validitaAlConditions.push({ [Op.lt]: new Date(validitaAlTo) });
      }

      if (validitaAlConditions.length === 1) {
        whereConditions.validita_al = validitaAlConditions[0];
      } else if (validitaAlConditions.length > 1) {
        whereConditions.validita_al = { [Op.and]: validitaAlConditions };
      }

      // Mappa i campi di sort
      const sortFieldMap: Record<string, string> = {
        'nome': 'nome_promo',
        'validita_dal': 'validita_dal',
        'validita_al': 'validita_al',
        'stato': 'stato'
      };

      const orderField = sortFieldMap[sortBy] || 'nome_promo';
      const orderDirection = sortDirection.toUpperCase() as 'ASC' | 'DESC';

      // Calcola offset
      const offset = (page - 1) * pageSize;

      const typedWhere = whereConditions as WhereOptions<PromoAttributes>;

      const [promo, count] = await Promise.all([
        this.promoRepository.findAllWithOptions({
          attributes: COLONNE_RISPOSTA_PROMO,
          where: typedWhere,
          order: [[orderField, orderDirection]],
          limit: pageSize,
          offset
        }),
        this.promoRepository.countByWhere(typedWhere)
      ]);

      // Kit collegati ed eliminabilita' della pagina con due query, non due per promo
      const objToReturn = await risposteElencoPromo(promo.map(p => normalizePromoModel(p)));

      const totalPages = Math.ceil(count / pageSize);

      return {
        promos: objToReturn,
        totalItems: count,
        currentPage: page,
        totalPages,
        pageSize
      };
    } catch (error) {
      console.error('[PromoService] Errore in getAllPromoFiltered:', error);
      throw wrapDatabaseError(new Error("Errore durante il recupero delle promozioni filtrate"), {
        message: "Errore durante il recupero delle promozioni filtrate",
        operation: 'get',
        entity: 'Promo',
        details: { error }
      });
    }
  }

  /**
   * Promo dello storico (GET /api/promo/storico): 3 query qualunque sia il numero di promo, come
   * getAllPromo. Risposta propria, non quella di rispostaPromo: altro ordine delle chiavi e il
   * context cosi' come e' nel database.
   */
  async getAllPromoStorico(): Promise<PromoResponseDTO[]> {
    try {
      const promo = await this.promoRepository.findAllWithOptions({
        attributes: COLONNE_RISPOSTA_PROMO,
        where: {
          stato: {
            [Op.in]: [STATO_PROMO.VALIDA, STATO_PROMO.VALIDA_CON_ERRORI, STATO_PROMO.ARCHIVIATA]
          }
        } as WhereOptions<PromoAttributes>,
        raw: true,
        order: [["data_registrazione", "DESC"]]
      });
      if (promo.length === 0) return [];

      const kitDi = await kitDellePromo(promo.map(p => p.id_promo));
      const result = promo.map(p => {
        const { numeroKit, eliminabile } = kitDi(p.id_promo);
        return {
          id: p.id_promo,
          nome: p.nome_promo,
          data_scadenza: p.data_scadenza!,
          data_registrazione: p.data_registrazione!,
          validita_dal: p.validita_dal!,
          validita_al: p.validita_al!,
          stato: p.stato,
          offset_visibilita: p.offset_visibilita,
          context: p.context,
          gdo: p.gdo,
          is_active: dayjs().isBetween(dayjs(p.validita_dal), dayjs(p.validita_al), null, '[]'),
          is_expired: dayjs().isAfter(dayjs(p.validita_al)),
          days_until_expiry: dayjs(p.data_scadenza).diff(dayjs(), 'day'),
          days_since_start: dayjs().diff(dayjs(p.validita_dal), 'day'),
          is_deletable: eliminabile,
          numero_kit_collegati: numeroKit
        };
      }) as PromoResponseDTO[];
      return result;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il recupero delle promozioni storico"), {
        message: "Errore durante il recupero delle promozioni storico",
        operation: 'get',
        entity: 'Promo',
        details: { error }
      });
    }
  }
  async deleteNonPermanentePromo(id: string): Promise<boolean> {
    try {
      const promo = await this.promoRepository.update(id, { stato: STATO_PROMO.ELIMINATA } as Partial<PromoAttributes>);
      return Boolean(promo);
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante l'eliminazione della promozione"), {
        message: "Errore durante l'eliminazione della promozione",
        operation: 'update',
        entity: 'Promo',
        details: { error }
      });
    }
  }

  async riportaInLavorazionePromo(id: string): Promise<boolean> {
    try {
      const promo = await this.promoRepository.update(id, { stato: STATO_PROMO.IN_LAVORAZIONE } as Partial<PromoAttributes>);
      return Boolean(promo);
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il ripristino della promozione"), {
        message: "Errore durante il ripristino della promozione",
        operation: 'update',
        entity: 'Promo',
        details: { error }
      });
    }
  }

  async getPromoById(id: string): Promise<PromoResponseDTO> {
    try {
      const promo = await this.promoRepository.findById(id);
      if (!promo) {
        throw wrapNotFoundError(new Error("Promozione non trovata"), {
          message: "Promozione non trovata",
          entityType: "Promo",
          entityId: id
        });
      }
      const promoValues = normalizePromoModel(promo);
      return {
        id: promoValues.id_promo,
        nome: promoValues.nome_promo,
        data_registrazione: promoValues.data_registrazione,
        validita_dal: promoValues.validita_dal,
        validita_al: promoValues.validita_al,
        data_scadenza: promoValues.data_scadenza,
        offset_visibilita: promoValues.offset_visibilita,
        stato: promoValues.stato,
        context: promoValues.context,
        meta: promoValues.meta ?? {},
        gdo: promoValues.gdo,
        is_active: dayjs().isBetween(dayjs(promoValues.validita_dal), dayjs(promoValues.validita_al), null, '[]'),
        is_expired: dayjs().isAfter(dayjs(promoValues.validita_al)),
        days_until_expiry: dayjs(promoValues.data_scadenza).diff(dayjs(), 'day'),
        days_since_start: dayjs().diff(dayjs(promoValues.validita_dal), 'day')
      } as PromoResponseDTO;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante il recupero della promozione"), {
          message: "Errore durante il recupero della promozione",
          operation: 'get',
          entity: 'Promo',
          details: { error },
        });
      }
    }
  }

  async updateStatoPromo(idPromo: string, stato: STATO_PROMO): Promise<boolean> {
    try {
      const updated = await this.promoRepository.update(idPromo, { stato } as Partial<PromoAttributes>);
      return Boolean(updated);
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante l'aggiornamento dello stato della promozione"), {
        message: "Errore durante l'aggiornamento dello stato della promozione",
        operation: 'update',
        entity: 'Promo',
        details: { error }
      });
    }
  }




  async getMenaboLayout(idPromo: string): Promise<MenaboLayoutSalvato | null> {
    try {
      const promo = await this.promoRepository.findById(idPromo);
      if (!promo) {
        throw wrapNotFoundError(new Error("Promozione non trovata"), {
          message: "Promozione non trovata",
          entityType: "Promo",
          entityId: idPromo
        });
      }

      const promoValues = normalizePromoModel(promo);
      return promoValues.menabo_layout ?? null;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }

      throw wrapDatabaseError(new Error("Errore durante il recupero del layout menabò"), {
        message: "Errore durante il recupero del layout menabò",
        operation: 'get',
        entity: 'Promo',
        details: { error, idPromo }
      });
    }
  }

  async saveMenaboLayout(idPromo: string, payload: SaveMenaboLayoutRequest): Promise<MenaboLayoutSalvato> {
    try {
      const now = new Date().toISOString();
      const updatedDivision = {
        ...payload.divisione,
        updatedAt: now,
      };

      // Scrittura ATOMICA della singola divisione dentro il JSONB `menabo_layout`.
      // Prima si faceva read-modify-write dell'intera colonna (findById → merge in memoria →
      // update completo): con più utenti che salvano divisioni diverse in parallelo, chi committava
      // per ultimo partiva da uno snapshot stale e sovrascriveva la divisione dell'altro (lost
      // update) — il salvataggio rispondeva 200 ma il dato spariva. Qui il merge avviene dentro
      // l'UPDATE: il row-lock di Postgres serializza i salvataggi e ogni `jsonb_set` si applica sul
      // valore già committato, quindi nessuna divisione viene persa. `||` garantisce i metadati di
      // primo livello preservando le divisioni esistenti; `jsonb_set(...,true)` scrive/crea la chiave.
      const rows = await sequelize.query<{ menabo_layout: MenaboLayoutSalvato }>(
        `UPDATE promo
         SET menabo_layout = jsonb_set(
               coalesce(menabo_layout, '{}'::jsonb)
                 || jsonb_build_object(
                      'schemaVersion', 1,
                      'idPromo', :idPromo,
                      'tipoDivisione', :tipoDivisione,
                      'updatedAt', :now,
                      'divisioni', coalesce(menabo_layout -> 'divisioni', '{}'::jsonb)
                    ),
               ARRAY['divisioni', :divisionId],
               (:division)::jsonb,
               true
             ),
             updatedat = now()
         WHERE id_promo = :idPromo
         RETURNING menabo_layout`,
        {
          type: QueryTypes.SELECT,
          replacements: {
            idPromo,
            tipoDivisione: payload.tipoDivisione,
            now,
            divisionId: updatedDivision.divisionId,
            division: JSON.stringify(updatedDivision),
          },
        },
      );

      const saved = rows[0]?.menabo_layout;
      if (!saved) {
        throw wrapNotFoundError(new Error("Promozione non trovata"), {
          message: "Promozione non trovata",
          entityType: "Promo",
          entityId: idPromo
        });
      }

      return saved;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      }

      throw wrapDatabaseError(new Error("Errore durante il salvataggio del layout menabò"), {
        message: "Errore durante il salvataggio del layout menabò",
        operation: 'update',
        entity: 'Promo',
        details: { error, idPromo }
      });
    }
  }

  /**
   * Correggo riconosce un volantino da nome della promo, canale e area: due promo omonime si
   * sovrascrivono anche con date diverse, quindi qui le date non contano. Se il nome non cambia non
   * si controlla: una promo gia' omonima di un'altra resta modificabile negli altri dati.
   */
  async verificaRinomina(promo: Pick<PromoResponseDTO, 'id' | 'nome'>, nome: string): Promise<void> {
    if (chiaveNome(nome) === chiaveNome(promo.nome)) return;
    const [omonima] = (await this.promoRepository.findAllWithOptions({
      where: {
        [Op.and]: [sequelize.where(
          sequelize.fn('lower', sequelize.fn('trim', sequelize.col('nome_promo'))),
          chiaveNome(nome)
        )],
        id_promo: { [Op.ne]: promo.id },
        stato: { [Op.ne]: STATO_PROMO.ELIMINATA },
      },
      attributes: ['nome_promo', 'validita_dal', 'validita_al'],
      limit: 1,
    })).map(normalizePromoModel);
    if (!omonima) return;
    const giorno = (data: Date | string) => dayjs(data).format('DD/MM/YYYY');
    throw new BadRequestError({
      message: `Esiste già la promo "${omonima.nome_promo}", valida dal ${giorno(omonima.validita_dal)} al ${giorno(omonima.validita_al)}: scegli un altro nome`,
    });
  }

  async updatePromo(id: string, data: Partial<UpdatePromoDTO>): Promise<PromoResponseDTO> {
    try {
      const findPromo = await this.promoRepository.findById(id);
      if (!findPromo) {
        throw wrapNotFoundError(new Error("Promozione non trovata"), {
          message: "Promozione non trovata",
          entityType: "Promo",
          entityId: id
        });
      }
      const promoValues = normalizePromoModel(findPromo);
      const mappedData: PromoAttributes = {
        id_promo: id,
        nome_promo: data.nome ?? promoValues.nome_promo,
        data_registrazione: data.data_registrazione ? dayjs(data.data_registrazione).toDate() : promoValues.data_registrazione,
        validita_dal: data.validita_dal ? dayjs(data.validita_dal).toDate() : promoValues.validita_dal,
        validita_al: data.validita_al ? dayjs(data.validita_al).toDate() : promoValues.validita_al,
        data_scadenza: data.data_scadenza ? dayjs(data.data_scadenza).toDate() : promoValues.data_scadenza,
        offset_visibilita: data.offset_visibilita ?? promoValues.offset_visibilita,
        // Stato e gdo non si cambiano dalla modifica: lo stato segue il ciclo di lavorazione, la gdo e' fissata alla creazione
        stato: promoValues.stato,
        context: data.context ?? promoValues.context,
        meta: normalizzaMeta(data.meta, promoValues.meta, this.getVisibilitaOpzioni()),
        gdo: promoValues.gdo
      };
      const updatedPromo = await this.promoRepository.update(
        id,
        { ...mappedData, updatedat: new Date() } as Partial<PromoAttributes>
      );

      if (!updatedPromo) {
        throw wrapDatabaseError(new Error("Errore durante l'aggiornamento della promozione"), {
          message: "Promozione non trovata dopo l'aggiornamento",
          operation: 'update',
          entity: 'Promo'
        });
      }

      return this.getPromoById(id);
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante l'aggiornamento della promozione"), {
          message: "Errore durante l'aggiornamento della promozione",
          operation: 'update',
          entity: 'Promo',
          details: { error }
        });
      }
    }
  }

  async deletePromo(id: string): Promise<boolean> {
    try {
      // await: senza, il rifiuto della promise sfugge al catch e arriva al client non tradotto
      return await this.promoRepository.delete(id);
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante l'eliminazione della promozione"), {
        message: "Errore durante l'eliminazione della promozione",
        operation: 'delete',
        entity: 'Promo',
        details: { error }
      });
    }
  }

  async prendiPromoDaDB(idPromo: string): Promise<PromoResponseDTO> {
    try {
      const promo = await this.promoRepository.findById(idPromo);
      if (!promo) {
        throw wrapNotFoundError(new Error("Promozione non trovata"), {
          message: "Promozione non trovata",
          entityType: "Promo",
          entityId: idPromo
        });
      }
      const promoValues = normalizePromoModel(promo);
      const objToReturn: PromoResponseDTO = {
        id: promoValues.id_promo,
        nome: promoValues.nome_promo,
        data_registrazione: promoValues.data_registrazione,
        validita_dal: promoValues.validita_dal,
        validita_al: promoValues.validita_al,
        data_scadenza: promoValues.data_scadenza!,
        offset_visibilita: promoValues.offset_visibilita,
        stato: promoValues.stato,
        context: promoValues.context as PromoContextItem[],
        gdo: promoValues.gdo,
        is_active: dayjs().isBetween(dayjs(promoValues.validita_dal), dayjs(promoValues.validita_al), null, '[]'),
        is_expired: dayjs().isAfter(dayjs(promoValues.validita_al)),
        days_until_expiry: dayjs(promoValues.data_scadenza).diff(dayjs(), 'day'),
        days_since_start: dayjs().diff(dayjs(promoValues.validita_dal), 'day')
      }
      return objToReturn;
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante il recupero della promozione"), {
          message: "Errore durante il recupero della promozione",
          operation: 'get',
          entity: 'Promo',
          details: { error }
        });
      }
    }
  }

  async getPromozioniInCorsoPerDashboard(): Promise<{
    idKit: string;
    idCanale: string;
    nomeCanale: string;
    idArea: string;
    nomeArea: string;
    disattivo_mancanza_referenze: boolean;
    disattivo_mancanza_workspace: boolean;
    workspaceApplicabili: DataWebPliant[];
    messaggio: string;
    data_inizio_promo_corrente: string;
    data_fine_promo_corrente: string;
  }[]> {
    try {
      const result = await this.webPliantService.getDatoMassivoPerWebPliant();
      return result.filter(((promo: any) => {
        return !promo.disattivo_mancanza_referenze && !promo.disattivo_mancanza_workspace
      }))
    } catch (error) {
      throw new DatabaseError({
        message: "Errore durante il recupero delle promozioni in corso",
        operation: 'get',
        entity: 'Promo',
        cause: error instanceof Error ? error : undefined
      });
    }
  }

  async getDatoPerMenabo(idPromo: string, canale?: string, req?: ExpressRequest): Promise<any> {
    try {
      const promo = await this.promoRepository.findById(idPromo);
      if (!promo) {
        throw wrapNotFoundError(new Error("Promozione non trovata"), {
          message: "Promozione non trovata",
          entityType: "Promo",
          entityId: idPromo
        });
      }
      const promoValues = normalizePromoModel(promo);
      const momentiPerPromo = await TracciatiMomento.findAll({
        where: {
          id_promo: promoValues.id_promo
        },
        order: [
          ['ordine', 'ASC'],
          ['createdat', 'ASC']
        ]
      });
      if (momentiPerPromo.length === 0) {
        throw wrapNotFoundError(new Error("Tracciati momento per promozione non trovati"), {
          message: "Tracciati momento per promozione non trovati",
          entityType: "TracciatiMomento",
          entityId: idPromo
        });
      }
      const risultati = this.normalizeMenaboTracciati(momentiPerPromo[0].risultato);
      if (risultati.length === 0) {
        throw wrapNotFoundError(new Error("Risultati tracciati per menabò non trovati"), {
          message: "Risultati tracciati per menabò non trovati",
          entityType: "TracciatiMomento",
          entityId: idPromo
        });
      }
      // Ordine merceologico prima di raggruppare: lo ereditano gruppi, sottogruppi e pagine del menabò
      if (req) {
        const ordinamento = await this.ordinamentoMerceologicoService.getOrdinamento(req);
        for (const tracciato of risultati) {
          tracciato.records = ordinaPerMerceologia(tracciato.records, ordinamento);
        }
      }
      const regoleMenabo = await this.configService.getRegoleMenabo();
      const tipoDivisione = regoleMenabo?.tipoDivisione ?? 'canale';

      // I codici leggibili di canali e aree delle divisioni: servono alla libreria agenzia (Coop tratta
      // UFI / A in modo diverso) e alle etichette delle divisioni.
      const guidCanaliSet = new Set<string>();
      const guidAreeSet = new Set<string>();
      for (const tracciato of risultati) {
        const guidCanale = String(tracciato.guidCanale ?? '').trim().toLowerCase();
        const guidArea = String(tracciato.guidArea ?? '').trim().toLowerCase();
        if (tipoDivisione !== 'area' && guidCanale) guidCanaliSet.add(guidCanale);
        if (tipoDivisione !== 'canale' && guidArea) guidAreeSet.add(guidArea);
      }
      const { canaleMap, areaMap } = await this.leggiCodiciCanaliAree(guidCanaliSet, guidAreeSet);

      const risultatoDatiDaAgenziaLib = await this.agenziaLib.getDatoPerMenabo(risultati, {
        tipoDivisione,
        dataDivisione: [],
        codici: { canali: Object.fromEntries(canaleMap), aree: Object.fromEntries(areaMap) },
      });

      // Arricchisce label: sostituisce i GUID con i codici leggibili di Canale/Area
      for (const r of risultatoDatiDaAgenziaLib.risultati) {
        const parts = r.id.split(':');
        if (tipoDivisione === 'canale') {
          r.label = canaleMap.get(parts[0]) ?? r.label;
        } else if (tipoDivisione === 'area') {
          r.label = areaMap.get(parts[0]) ?? r.label;
        } else {
          r.label = `${canaleMap.get(parts[0]) ?? parts[0]} / ${areaMap.get(parts[1]) ?? parts[1]}`;
        }
      }

      return {
        ...risultatoDatiDaAgenziaLib,
        // Con questi campi il client ricollega il menabò salvato alle referenze attuali
        campi_identita: [...(this.agenziaLib.CAMPI_IDENTITA_MENABO ?? [])],
        // I20-1256: il numero di pagine scritto a mano, solo se la libreria agenzia lo dichiara
        ...(this.agenziaLib.MENABO_PAGINE_A_MANO
          ? { pagine_a_mano: { conferma_da_pagine_tolte: this.agenziaLib.MENABO_PAGINE_A_MANO.confermaDaPagineTolte } }
          : {}),
        // I20-1258: la colonna dei gruppi ridimensionabile, solo se la libreria agenzia lo dichiara
        ...(this.agenziaLib.MENABO_COLONNA_GRUPPI_RIDIMENSIONABILE ? { colonna_gruppi_ridimensionabile: true } : {}),
        // I20-1259: le etichette della tendina, solo se la libreria agenzia le dichiara
        // I20-1255: l'unione di gruppi, solo se la libreria agenzia la dichiara
        ...(this.agenziaLib.MENABO_UNIONE_GRUPPI ? { unione_gruppi: true } : {}),
        // Il gruppo spostato resta sulla pagina piena, solo se la libreria agenzia lo dichiara
        ...(this.agenziaLib.MENABO_SPOSTAMENTO_OLTRE_MASSIMO ? { spostamento_oltre_massimo: true } : {}),
        ...(this.agenziaLib.MENABO_ETICHETTE?.length ? { etichette_menabo: [...this.agenziaLib.MENABO_ETICHETTE] } : {}),
        nomePromo: promoValues.nome_promo as string,
      };
    } catch (error: any) {
      throw new DatabaseError({
        message: "Errore durante il recupero delle promozioni in corso",
        operation: 'get',
        entity: 'Promo',
        cause: error instanceof Error ? error : undefined
      });
    }
  }

  async generateMenaboExcel(layout: MenaboLayoutDivisioneSalvata): Promise<Buffer> {
    const buffer = await this.agenziaLib.exportMenaboExcel(layout);
    return Buffer.from(buffer);
  }

  async generateIndesignPluginJson(layout: MenaboLayoutDivisioneSalvata): Promise<IndesignPluginExport> {
    return this.agenziaLib.buildIndesignPluginJson(layout, await this.codiciDivisioneMenabo(layout.divisionId));
  }

  /** Il codice leggibile dei canali e delle aree con questi GUID (in minuscolo), per GUID in minuscolo. */
  private async leggiCodiciCanaliAree(guidCanali: ReadonlySet<string>, guidAree: ReadonlySet<string>) {
    const [canaliRows, areeRows] = await Promise.all([
      guidCanali.size > 0
        ? Canale.findAll({ where: { id_canali: { [Op.in]: [...guidCanali] } }, attributes: ['id_canali', 'codice_canali'], raw: true })
        : Promise.resolve([]),
      guidAree.size > 0
        ? Area.findAll({ where: { id_aree: { [Op.in]: [...guidAree] } }, attributes: ['id_aree', 'codice_aree'], raw: true })
        : Promise.resolve([]),
    ]);
    const canaleMap = new Map((canaliRows as any[]).map(c => [String(c.id_canali).toLowerCase(), c.codice_canali as string]));
    const areaMap = new Map((areeRows as any[]).map(a => [String(a.id_aree).toLowerCase(), a.codice_aree as string]));
    return { canaleMap, areaMap };
  }

  /**
   * Il canale e l'area di una divisione del menabò, dal suo id (`guidCanale`, `guidArea` o `guidCanale:guidArea`,
   * secondo il tipo di divisione), per l'export dei filtri.
   */
  private async codiciDivisioneMenabo(divisionId: string): Promise<MenaboCodiciDivisione> {
    const regoleMenabo = await this.configService.getRegoleMenabo();
    const tipoDivisione = regoleMenabo?.tipoDivisione ?? 'canale';
    const parts = String(divisionId ?? '').trim().toLowerCase().split(':');
    const guidCanale = tipoDivisione === 'area' ? '' : parts[0] ?? '';
    const guidArea = tipoDivisione === 'canale' ? '' : tipoDivisione === 'area' ? parts[0] ?? '' : parts[1] ?? '';
    const { canaleMap, areaMap } = await this.leggiCodiciCanaliAree(
      new Set(guidCanale ? [guidCanale] : []),
      new Set(guidArea ? [guidArea] : []),
    );
    return { canale: canaleMap.get(guidCanale), area: areaMap.get(guidArea) };
  }
}
