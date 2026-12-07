import dayjs from 'dayjs';
import ExcelJS from 'exceljs';
import { Request } from 'express';
import { col, Op, where } from 'sequelize';
import { v4 as uuidv4 } from 'uuid';
import { log } from '../logger';
import { decryptString, encryptString } from '../../../lib/encryption';
import { CATEGORIA_ATTIVITA, STATO_LAVORAZIONE_KIT_RUNTIME, STATO_ORDINI_STAMPA, STATO_PROMO, TIPO_ATTIVITA } from '../../../lib/enums';
import { BadRequestError, BusinessError, ExternalApiError, NotFoundError, wrapDatabaseError } from '../../../lib/errors';
import { ContrattoTipografiaAttributes, FileItemKit, FileTreeCondition, FileTreeNode, MergedGroupFile, OrdiniDiStampaAttributes, RUNTIME_KIT, RootFileTree, VirtualDirectory } from '../../../lib/types';
import { emitToClients } from '../../ws-server';
import { roomUtente } from '../utils/socketRooms';
import config from '../config';
import { sequelize } from '../db/SequelizeConnector';
import { scaricaMaterialePdf } from '../http/olimpo';
import { AreaResponseDTO, CanaleResponseDTO, ContrattoTipografiaResponseDTO, type OrdiniDiStampaResponseDTO, type PromoResponseDTO } from '../dto';
import { IGdoService } from '../interfaces/IGdoService';
import { IKitRuntimeService } from '../interfaces/IKitRuntimeService';
import { IOrdiniStampaService } from '../interfaces/IOrdiniStampaService';
import { Area } from '../models/aree';
import { Canale } from '../models/canali';
import { ContrattoTipografia } from '../models/contratto_tipografia';
import { FilesRuntime } from '../models/files_runtime';
import { Formati } from '../models/formati';
import { nomeKitOTitolo } from '../../../lib/produzione/nomeKit';
import { OrdiniDiStampa } from '../models/ordini_di_stampa';
import { OrdiniDiStampaInvii } from '../models/ordini_di_stampa_invii';
import { Promo, PromoAttributes } from '../models/promo';
import { RuntimeKit } from '../models/runtime_kit';
import { STATO_LAVORO } from '../models/lavori_in_background';
import { ServerUtils } from '../utils/ServerUtils';
import { mantieniVivo, registroLavori, type RegistroLavori } from './RegistroLavori';

// Declare global.io type to avoid implicit 'any' error


interface ProcessFTPPopOlimpoParams {
  req: Express.Request;
  idOrdineDiStampa: string;
  kitIds: Record<string, boolean>;
  socketId: string;
  // Restituito da prenotaInvio: lo stato da ripristinare se l'ordine non risulta completo
  statoPrecedente: STATO_ORDINI_STAMPA;
  // Restituito da prenotaInvio: l'updatedat che prova che il blocco IN_INVIO e di questo invio
  bloccoInvio: Date;
}

/** Esito di prenotaInvio: lo stato da ripristinare e il blocco dell'invio sull'ordine. */
export interface PrenotazioneInvio {
  statoPrecedente: STATO_ORDINI_STAMPA;
  /** updatedat scritto con IN_INVIO: solo chi lo conosce rinnova o rilascia il blocco. */
  bloccoInvio: Date;
}

/** Tipo del raggruppamento nel registro dei lavori; la chiave e l'ordine: uno per ordine fra tutti i worker. */
export const TIPO_LAVORO_RAGGRUPPAMENTO = 'raggruppamento_ordine_stampa';

/** Esito dell'avvio di un raggruppamento. */
export interface AvvioRaggruppamento {
  /** Socket su cui arrivano avanzamento ed esito: quello del raggruppamento gia in corso, se c'era. */
  socketId: string;
  giaInCorso: boolean;
  /** Si risolve al termine del raggruppamento avviato; subito se ce n'era gia uno in corso. */
  fine: Promise<void>;
}

interface EmitProgressParams {
  fase: string;
  completato?: boolean;
  kit?: string;
  progress?: number;
  message: string;
  totalKits?: number;
  kits?: string[];
}

interface EmitErrorParams {
  error: string;
  esito: boolean;
  kit?: string;
}

interface EmitCompleteParams {
  esito: boolean;
  message: string;
  totalFiles: number;
  totalKit: number;
}

const decryptOrRaw = (value?: string | null): string | undefined => {
  if (!value) {
    return undefined;
  }

  try {
    return decryptString(value, config.FICO_SECRET);
  } catch {
    return value;
  }
};

const encryptForBody = (value?: string | null): string | undefined => {
  if (!value) {
    return undefined;
  }

  return encryptString(value, config.FICO_SECRET);
};

export interface GroupingJobState {
  socketId: string;
  status: 'running' | 'completed' | 'failed';
  result?: {
    totalFiles: number;
    analyzedFiles: number;
    groupCount: number;
    groups: Array<{
      groupId: string;
      size: number;
      files: Array<{
        id_olimpo_cloud: string;
        nome: string;
        id_runtime: string;
        nome_kit: string;
        tipo_export: string;
        pages?: number;
      }>;
    }>;
    unmatchedIds: string[];
  };
  error?: string;
  startedAt: number;
}

const GROUPING_JOB_TTL_MS = 60 * 60 * 1000; // 1 hour
// Oltre questa eta' un IN_INVIO e' considerato residuo di un invio interrotto (es. riavvio del server)
const INVIO_IN_CORSO_MS = 30 * 60 * 1000;

interface EsitoConsegnaOlimpo {
  esito: boolean;
  files?: Array<{
    id: string;
    nome: string;
    stato: 'depositato' | 'sostituito' | 'mancante' | 'senza_destinazione' | 'incerto' | 'non_tentato';
    destinazioni: string[];
  }>;
}

function kitCompatibileConLaStampa(kit: Pick<RUNTIME_KIT, 'tipiDiExportInKit'> | {
  tipi_di_export_in_kit?: Array<{ tipo_di_export_guid_id: string }>;
}, tipiContratto: string[]): boolean {
  const tipi = 'tipiDiExportInKit' in kit
    ? kit.tipiDiExportInKit?.map(tipo => tipo.tipoDiExportGuidID)
    : kit.tipi_di_export_in_kit?.map(tipo => tipo.tipo_di_export_guid_id);
  return tipi?.some(tipo => tipiContratto.includes(tipo)) ?? false;
}

/** Un successo HTTP senza una ricevuta completa non conferma il deposito. */
function fileDepositati(esito: EsitoConsegnaOlimpo | undefined, attesi: FileItemKit[]): Set<string> | null {
  if (!esito?.esito || !Array.isArray(esito.files) || esito.files.length !== attesi.length) return null;
  const perId = new Map(esito.files.map(file => [file.id, file]));
  const depositati = new Set<string>();
  for (const atteso of attesi) {
    const file = perId.get(atteso.id);
    if (file?.stato === 'sostituito') continue;
    if (file?.stato !== 'depositato' || !Array.isArray(file.destinazioni) || file.destinazioni.length === 0) return null;
    depositati.add(atteso.id);
  }
  return depositati.size > 0 ? depositati : null;
}

export class OrdiniStampaService implements IOrdiniStampaService {

  private readonly gdoService: IGdoService;
  private readonly kitRuntimeService: IKitRuntimeService;
  // Stato dei raggruppamenti nel registro dei lavori (DB): con piu worker lo stato e "gia in corso" valgono per tutti
  private readonly registro: RegistroLavori;

  constructor(gdoService: IGdoService, kitRuntimeService: IKitRuntimeService, registro: RegistroLavori = registroLavori) {
    this.gdoService = gdoService;
    this.kitRuntimeService = kitRuntimeService;
    this.registro = registro;
  }

  /** Ultimo raggruppamento dell'ordine, letto dal registro: lo vede qualsiasi worker. */
  async getGroupingStatus(idOrdineDiStampa: string): Promise<GroupingJobState | null> {
    const lavoro = await this.registro.ultimo<{ socketId: string }, GroupingJobState['result']>(
      TIPO_LAVORO_RAGGRUPPAMENTO,
      { chiave: idOrdineDiStampa }
    );
    if (!lavoro) return null;
    const startedAt = lavoro.avviatoIl.getTime();
    // Come prima: dopo un'ora il raggruppamento non si ripropone, va rifatto
    if (Date.now() - startedAt > GROUPING_JOB_TTL_MS) return null;
    const socketId = lavoro.avanzamento?.socketId ?? '';
    if (lavoro.attivo) return { socketId, status: 'running', startedAt };
    if (lavoro.stato === STATO_LAVORO.COMPLETATO) return { socketId, status: 'completed', result: lavoro.risultato ?? undefined, startedAt };
    return {
      socketId,
      status: 'failed',
      error: lavoro.errore ?? 'Raggruppamento interrotto: il server che lo eseguiva si e fermato, va rifatto',
      startedAt,
    };
  }

  async getOrdineById(id: string): Promise<OrdiniDiStampaAttributes> {
    try {
      const ordine = await OrdiniDiStampa.findByPk(id);
      if (!ordine) {
        throw new NotFoundError({
          message: "Ordine non trovato",
          entityType: 'OrdiniDiStampa',
          entityId: id
        });
      }
      return ordine.dataValues;
    }
    catch (error) {
      console.error(error);
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw wrapDatabaseError(new Error("Errore durante il recupero dell'ordine"), {
        message: "Errore durante il recupero dell'ordine",
        operation: 'findByPk',
        entity: 'OrdiniDiStampa',
        details: { id },
      });
    }
  }

  async creaOrdineStampa(data: {
    idPromo: string;
    idUtente: string;
  }): Promise<OrdiniDiStampaAttributes> {
    try {
      const ordineStampa: OrdiniDiStampaAttributes = {
        id_ordinistampa: uuidv4(),
        id_promo_ordinistampa: data.idPromo,
        stato_ordinistampa: STATO_ORDINI_STAMPA.IN_REVISIONE,
        data_di_conferma_ordinistampa: new Date().toISOString(),
        idutente_ordinistampa: data.idUtente
      };

      return (await this.creaOrdineDiStampa(ordineStampa)).ordine;
    } catch (error) {
      log.error('Errore durante la creazione dell\'ordine di stampa:', error);
      throw wrapDatabaseError(new Error("Errore durante la creazione dell'ordine di stampa"), {
        message: "Errore durante la creazione dell'ordine di stampa",
        operation: 'create',
        entity: 'OrdiniDiStampa',
        details: { data },
      });
    }
  }

  async getOrdiniStampaByPromo(idPromo: string): Promise<OrdiniDiStampaAttributes[]> {
    try {
      const ordini = await OrdiniDiStampa.findAll({
        where: { id_promo_ordinistampa: idPromo }
      });
      return ordini;
    } catch (error) {
      log.error('Errore durante il recupero degli ordini di stampa per promo:', error);
      throw wrapDatabaseError(new Error("Errore durante il recupero degli ordini di stampa per promo"), {
        message: "Errore durante il recupero degli ordini di stampa per promo",
        operation: 'findAll',
        entity: 'OrdiniDiStampa',
        details: { idPromo },
      });
    }
  }


  async updateStatoOrdineStampa(id: string, stato: STATO_ORDINI_STAMPA): Promise<OrdiniDiStampaAttributes> {
    try {
      const ordine = await OrdiniDiStampa.findByPk(id);
      if (!ordine) {
        throw new NotFoundError({
          message: "Ordine di stampa non trovato",
          entityType: 'OrdiniDiStampa',
          entityId: id
        });
      }
      ordine.stato_ordinistampa = stato;
      await ordine.save();
      return ordine;
    } catch (error) {
      log.error('Errore durante l\'aggiornamento dello stato dell\'ordine di stampa:', error);
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw wrapDatabaseError(new Error("Errore durante l'aggiornamento dello stato dell'ordine di stampa"), {
        message: "Errore durante l'aggiornamento dello stato dell'ordine di stampa",
        operation: 'update',
        entity: 'OrdiniDiStampa',
        details: { id, stato },
      });
    }
  }

  async deleteOrdineStampa(id: string): Promise<boolean> {
    try {
      const result = await OrdiniDiStampa.destroy({
        where: { id_ordinistampa: id }
      });

      if (result === 0) {
        throw new NotFoundError({
          message: "Ordine di stampa non trovato",
          entityType: 'OrdiniDiStampa',
          entityId: id
        });
      }

      return result > 0;
    } catch (error) {
      log.error('Errore durante l\'eliminazione dell\'ordine di stampa:', error);
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw wrapDatabaseError(new Error("Errore durante l'eliminazione dell'ordine di stampa"), {
        message: "Errore durante l'eliminazione dell'ordine di stampa",
        operation: 'destroy',
        entity: 'OrdiniDiStampa',
        details: { id },
      });
    }
  }

  async getAllOrdiniDiStampaInCorso(): Promise<(OrdiniDiStampaResponseDTO & { nomePromo: string })[]> {
    try {
      // Query ottimizzata con JOIN per recuperare ordini + promo in una sola query
      const ordini = await OrdiniDiStampa.findAll({
        where: {
          stato_ordinistampa: {
            [Op.ne]: STATO_ORDINI_STAMPA.FINITO
          }
        },
        include: [{
          model: Promo,
          as: 'promo',
          attributes: ['nome_promo'], // Seleziona solo il campo necessario
          required: false // LEFT JOIN (include ordini anche senza promo)
        }],
        order: [['createdat', 'DESC']]
      });

      // Mappa direttamente i risultati (no query aggiuntive)
      const mappedDTO: (OrdiniDiStampaResponseDTO & { nomePromo: string })[] = ordini.map(ordine => ({
        id: ordine.id_ordinistampa!,
        id_utente: ordine.idutente_ordinistampa!,
        id_promo: ordine.id_promo_ordinistampa!,
        stato: ordine.stato_ordinistampa!,
        data_di_conferma: ordine.data_di_conferma_ordinistampa!,
        createdat: ordine.createdat,
        updatedat: ordine.updatedat,
        nomePromo: (ordine as any).promo?.nome_promo || ''
      }));

      return mappedDTO;
    } catch (error) {
      log.error('Errore durante il recupero degli ordini in corso:', error);
      throw wrapDatabaseError(new Error("Errore durante il recupero degli ordini in corso"), {
        message: "Errore durante il recupero degli ordini in corso",
        operation: 'findAll',
        entity: 'OrdiniDiStampa',
        details: { error }
      });
    }
  }



  /**
   * Porta l'ordine in IN_INVIO e restituisce lo stato da ripristinare a fine invio e il blocco:
   * l'updatedat scritto qui, che l'invio rinnova a ogni kit e usa per rilasciare solo il proprio blocco.
   */
  async prenotaInvio(idOrdineDiStampa: string): Promise<PrenotazioneInvio> {
    return sequelize.transaction(async (t) => {
      // Lock sulla riga: due avvii concorrenti non devono superare entrambi il controllo
      const ordine = await OrdiniDiStampa.findByPk(idOrdineDiStampa, { transaction: t, lock: t.LOCK.UPDATE });
      if (!ordine) {
        throw new NotFoundError({ message: "Ordine di stampa non trovato", entityType: 'OrdiniDiStampa', entityId: idOrdineDiStampa });
      }
      const stato = ordine.stato_ordinistampa;
      const ultimoAggiornamento = ordine.updatedat ? new Date(ordine.updatedat).getTime() : 0;
      if (stato === STATO_ORDINI_STAMPA.IN_INVIO && Date.now() - ultimoAggiornamento < INVIO_IN_CORSO_MS) {
        throw new BusinessError({ message: "Invio già in corso per questo ordine", rule: "Un ordine di stampa si invia una volta alla volta" });
      }
      // timestamps:false: updatedat va scritto a mano, misura l'eta' del blocco
      const bloccoInvio = new Date();
      await ordine.update({ stato_ordinistampa: STATO_ORDINI_STAMPA.IN_INVIO, updatedat: bloccoInvio }, { transaction: t });
      return {
        statoPrecedente: stato === STATO_ORDINI_STAMPA.IN_INVIO ? STATO_ORDINI_STAMPA.IN_REVISIONE : stato,
        bloccoInvio,
      };
    });
  }

  /**
   * Rinnova il blocco IN_INVIO dell'invio in corso: un invio lungo non sembra interrotto dopo 30 minuti.
   * Restituisce il nuovo blocco, o null se l'ordine non e piu bloccato da questo invio.
   */
  private async rinnovaBloccoInvio(idOrdineDiStampa: string, blocco: Date): Promise<Date | null> {
    const rinnovato = new Date();
    const [aggiornati] = await OrdiniDiStampa.update(
      { updatedat: rinnovato },
      { where: { id_ordinistampa: idOrdineDiStampa, stato_ordinistampa: STATO_ORDINI_STAMPA.IN_INVIO, updatedat: blocco } }
    );
    return aggiornati === 1 ? rinnovato : null;
  }

  async processFTPPopOlimpo({ req, idOrdineDiStampa, kitIds, socketId, statoPrecedente, bloccoInvio }: ProcessFTPPopOlimpoParams): Promise<void> {
    // Avanzamento ed esito solo a chi ha avviato l'operazione.
    const emit = (event: string, data: unknown) => emitToClients(event, data, roomUtente(req.session.id_utente as string));
    // L'ordine non resta IN_INVIO: senza completamento torna allo stato precedente
    let statoFinale = statoPrecedente;
    let esitoFinale: EmitCompleteParams | undefined;
    // Blocco IN_INVIO di questo invio; null se l'ha preso un altro invio (questo era fermo da oltre 30 minuti)
    let bloccoAttuale: Date | null = bloccoInvio;
    try {
      // Funzione di utilità per individuare file duplicati (problema nei kit)
      const fileProblematici = (allKit: RUNTIME_KIT[]): FileItemKit[][] => {
        const fileMap = new Map<string, FileItemKit[]>();
        allKit.forEach(kit => {
          kit.files?.forEach(file => {
            if (!fileMap.has(file.nome)) {
              fileMap.set(file.nome, []);
            }
            fileMap.get(file.nome)?.push(file);
          });
        });
        return Array.from(fileMap.values()).filter(files => files.length > 1);
      };
      // Validazione parametri iniziali
      if (!idOrdineDiStampa || !kitIds) {
        emit(`${socketId}_error`, {
          error: "Id promo mancante",
          esito: false
        } as EmitErrorParams);
        return;
      }

      // Recupero ordine
      const ordine = await this.getOrdineById(idOrdineDiStampa);
      if (!ordine) {
        emit(`${socketId}_error`, {
          error: "Ordine non trovato",
          esito: false
        } as EmitErrorParams);
        return;
      }

      const idPromo = ordine.id_promo_ordinistampa;
      const promo = await this.promoDellOrdine(idPromo);
      if (!promo.gdo) throw new BusinessError({ message: 'La promo non ha una GDO configurata', rule: 'Contratto tipografia della promo' });
      const configurazione = await this.getContrattoTipografia(promo.gdo);
      const ftpCredenziali = {
        host_ftp: encryptForBody(configurazione.host_ftp),
        user_ftp: encryptForBody(configurazione.user_ftp),
        pwd_ftp: encryptForBody(configurazione.pwd_ftp),
        port_ftp: configurazione.port_ftp,
      };

      const contratto = configurazione.contratto;
      const tipiContratto = configurazione.tipi_export ?? [];

      // Recupero kit selezionati
      const selectedKits = await RuntimeKit.findAll({
        where: {
          id: { [Op.in]: Object.keys(kitIds).filter(id => kitIds[id] === true) },
          id_promo: idPromo,
          stato_lavorazione: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO
        },
        raw: true
      });

      // Recupero file per ogni kit
      const kitsConFile = await Promise.all(selectedKits.filter(kit => kitCompatibileConLaStampa(kit, tipiContratto)).map(async (kit) => {
        const files = await FilesRuntime.findAll({
          where: { id_runtime: kit.id, [Op.or]: [
            { is_merged_group: false },
            where(col('is_merged_group'), Op.is, null),
            { is_merged_group: true, id_ordine_stampa: idOrdineDiStampa },
          ] },
          raw: true
        }) as unknown as FileItemKit[];
        // Tipi dichiarati fuori dal contratto sono esclusi. Un file legacy senza tipo va comunque verificato.
        return {
          ...kit,
          files: files.filter(file => !file.tipo_export || tipiContratto.includes(file.tipo_export)),
          codiceArea: '',
          codiceCanale: '',
        };
      }));

      // Recupero invii precedenti
      const previousInvii = await OrdiniDiStampaInvii.findAll({
        attributes: ['report_ordinistampainvii'],
        where: {
          idordinestampa_ordinistampainvii: idOrdineDiStampa
        }
      });
      const previouslySentKitIds = previousInvii.flatMap(invio => invio.report_ordinistampainvii?.kit_guids ?? []);
      const kitsToProcess = kitsConFile.filter(kit => !previouslySentKitIds.includes(kit.id));

      // Recupero aree e canali
      const all_aree = await Area.findAll({
        where: {
          id_gdo_aree: promo.gdo
        }
      });
      const all_canali = await Canale.findAll({
        where: {
          id_gdo_canali: promo.gdo
        }
      });

      emit(`${socketId}_progress`, {
        fase: "caricamento_dati",
        completato: true,
        message: "Caricamento dati completato"
      } as EmitProgressParams);

      // I formati dei kit, per il nome leggibile nei messaggi all'operatore
      const idFormati = [...new Set(kitsToProcess.map(kit => kit.id_formato).filter(Boolean))];
      const formatiDeiKit = idFormati.length
        ? await Formati.findAll({ where: { id_formati: { [Op.in]: idFormati } }, raw: true }) as unknown as Array<{ id_formati: string; nome_formati?: string; codice_formati?: string }>
        : [];
      const nomeFormatoById = new Map(formatiDeiKit.map(f => [f.id_formati, f.nome_formati || f.codice_formati]));

      // Aggiorna ciascun kit con i codici relativi ad area e canale, e con il nome leggibile
      // (spec interfaccia-operatore "Nome leggibile del kit di lavorazione"); l'Excel per la
      // tipografia e i file restano con il titolo tecnico
      const nomeLeggibileById = new Map<string, string>();
      for (const kit of kitsToProcess) {
        const foundArea = all_aree.find(a => a.id_aree === kit.id_area);
        const foundCanale = all_canali.find(c => c.id_canali === kit.id_canale);
        kit.codiceArea = foundArea?.codice_aree || "";
        kit.codiceCanale = foundCanale?.codice_canali || "";
        nomeLeggibileById.set(kit.id, nomeKitOTitolo({
          formato: nomeFormatoById.get(kit.id_formato),
          insegna: foundCanale?.nome_canali,
          area: foundArea?.nome_aree,
          titolo: kit.titolo,
        }));
      }
      const nomeDelKit = (kit: { id: string; titolo: string }) => nomeLeggibileById.get(kit.id) ?? kit.titolo;

      const totalKits = kitsToProcess.length;
      let processedKits = 0;
      // Solo i kit confermati da Olimpo entrano nel report: gli altri restano da inviare
      const kitInviati: any[] = [];
      const kitFalliti: any[] = [];
      const erroriKit: string[] = [];

      // Elaborazione di ciascun kit
      for (const kit of kitsToProcess) {
        // Prima di ogni kit si rinnova il blocco; se non e piu di questo invio ci si ferma: niente doppio invio FTP
        bloccoAttuale = await this.rinnovaBloccoInvio(idOrdineDiStampa, bloccoAttuale);
        if (!bloccoAttuale) {
          log.warn(`Invio dell'ordine di stampa ${idOrdineDiStampa} interrotto: il blocco IN_INVIO e passato a un altro invio`);
          emit(`${socketId}_error`, {
            error: "Invio interrotto: l'ordine è stato preso in carico da un altro invio",
            esito: false
          } as EmitErrorParams);
          break;
        }
        emit(`${socketId}_progress`, {
          fase: "creazione_cartelle",
          kit: kit.titolo,
          progress: (processedKits + 1) / totalKits,
          totalKits,
          message: `Elaborazione kit ${processedKits + 1}/${totalKits}: ${nomeDelKit(kit)}`
        } as EmitProgressParams);

        const contattoNonElaborato = structuredClone(contratto) as RootFileTree;
        // Effettua il mapping dei canali e delle aree per rispettare i tipi attesi da processaContrattoTipografiaGDO
        const canaliDTO: CanaleResponseDTO[] = all_canali.map(canale => ({
          id: canale.id_canali,
          codice: canale.codice_canali,
          nome: canale.nome_canali,
          id_gdo: canale.id_gdo_canali,
          updatedat: canale.updatedat
        }));

        const areeDTO: AreaResponseDTO[] = all_aree.map(area => ({
          id: area.id_aree,
          codice: area.codice_aree,
          nome: area.nome_aree,
          id_gdo: area.id_gdo_aree,
          updatedat: area.updatedat
        }));

        const contrattoElaborato = await processaContrattoTipografiaGDO(contattoNonElaborato, {
          canali: canaliDTO,
          aree: areeDTO,
          promo,
          kit: { guidArea: kit.id_area, guidCanale: kit.id_canale },
        });

        let esito: EsitoConsegnaOlimpo | undefined;
        if (kit.files.length > 0) {
          try {
            const resultAPI = await ServerUtils.sendToFICOApi<EsitoConsegnaOlimpo>(
              req as Request,
              `${process.env.OLYMPUS_IP_ADDRESS}/ftp/creazioneCartelleContratto`,
              "POST",
              { contratto: contrattoElaborato, kit, socketId, ...ftpCredenziali },
              undefined,
              undefined,
              { categoria: 'lunga' }
            );
            esito = resultAPI.data;
          } catch {
            log.warn(`Nessuna conferma di consegna Olimpo per ordine ${idOrdineDiStampa}, kit ${kit.id}`);
          }
        }
        const depositati = fileDepositati(esito, kit.files);
        if (!depositati) {
          kitFalliti.push(kit);
          const motiviPerFile = {
            mancante: 'materiale mancante',
            senza_destinazione: 'destinazione non prevista',
            incerto: 'verifica sul server della tipografia prima di riprovare',
            non_tentato: 'trasferimento non avviato',
          };
          const fileNonDepositati = (Array.isArray(esito?.files) ? esito.files : []).flatMap(file =>
            file.stato === 'depositato' || file.stato === 'sostituito' ? [] : [`${file.nome} (${motiviPerFile[file.stato]})`]
          );
          const motivo = kit.files.length === 0 ? 'nessun file di stampa'
            : fileNonDepositati.join(', ') || 'deposito non confermato da Olimpo';
          erroriKit.push(`${nomeDelKit(kit)}: ${motivo}`);
          emit(`${socketId}_error`, {
            error: `Consegna non confermata per il kit ${nomeDelKit(kit)}: ${motivo}`,
            kit: kit.titolo,
            esito: false
          } as EmitErrorParams);
        } else {
          kitInviati.push({ ...kit, files: kit.files.filter(file => depositati.has(file.id)) });
        }

        processedKits++;
      }

      emit(`${socketId}_progress`, {
        fase: "creazione_excel",
        completato: false,
        message: "Creazione report Excel in corso..."
      } as EmitProgressParams);

      // Calcola l'insieme dei possibili "combo" (concatenazione codice canale e codice area)
      const allCombosSet: string[] = [];
      for (const canale of all_canali) {
        for (const area of all_aree) {
          allCombosSet.push(`${canale.codice_canali} ${area.codice_aree}`);
        }
      }
      const allCombos = Array.from(new Set(allCombosSet)).sort();

      // Colori tema Istanta 2 GDO Suite - palette ispirata ai colori del progetto
      const fidelityColors = {
        primary: "03045E",      // Theme 1 - blu scuro principale
        secondary: "0C4A6E",    // Theme 2 - blu medio
        accent1: "247BA0",      // Theme 6 - blu accento
        accent2: "357266",      // Theme 8 - verde teal
        accent3: "5E548E",      // Theme 13 - viola
        light: "E2E8F0",       // Slate 200 - grigio chiaro
        white: "FFFFFF"
      };

      // Mappa colori per canali usando la palette Istanta 2 GDO Suite
      const channelColors = [fidelityColors.accent1, fidelityColors.accent2, fidelityColors.accent3, fidelityColors.secondary, fidelityColors.primary];
      const sortedCanali = [...all_canali].sort((a, b) => (a.codice_canali || "").localeCompare(b.codice_canali || ""));
      const channelColorMap = new Map<string, string>();
      let channelColorIndex = 0;
      for (const canale of sortedCanali) {
        if (canale.codice_canali && !channelColorMap.has(canale.codice_canali)) {
          channelColorMap.set(canale.codice_canali, channelColors[channelColorIndex % channelColors.length]);
          channelColorIndex++;
        }
      }

      // Prepara l'array di dati (aoaData) per l'Excel con header Istanta 2 GDO Suite
      const currentDate = new Date().toLocaleDateString('it-IT');
      const titleRow = [`Report Istanta 2 GDO Suite - ${promo.nome_promo} - ${currentDate}`, ...new Array(allCombos.length).fill("")];
      const spacerRow = new Array(1 + allCombos.length).fill("");
      const headerRow = ["Kit / File"].concat(allCombos);
      const excelData: any[][] = [];
      excelData.push(titleRow);
      excelData.push(spacerRow);
      excelData.push(headerRow);

      // Per ciascun kit, inserisce una riga per il titolo (da fondere) e una o più righe per i file
      for (const kit of kitInviati) {
        const comboKit = `${kit.codiceCanale} ${kit.codiceArea}`;
        const idxKit = allCombos.indexOf(comboKit);

        // Riga titolo del kit
        const rowKit = new Array(1 + allCombos.length).fill("");
        rowKit[0] = kit.titolo;
        excelData.push(rowKit);

        // Riga/e dei file del kit
        if (kit.files && kit.files.length > 0) {
          for (const file of kit.files) {
            const rowFile = new Array(1 + allCombos.length).fill("");
            rowFile[0] = file.nome;
            if (idxKit >= 0) {
              rowFile[idxKit + 1] = "1";
            }
            excelData.push(rowFile);
          }
        } else {
          const emptyRow = new Array(1 + allCombos.length).fill("");
          emptyRow[0] = "(Nessun file)";
          excelData.push(emptyRow);
        }
      }

      /* ---------------------- GENERAZIONE DEL REPORT CON EXCELJS ---------------------- */

      // Crea workbook Istanta 2 GDO Suite con branding
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Istanta 2 GDO Suite System';
      workbook.lastModifiedBy = 'Istanta 2 GDO Suite';
      workbook.created = new Date();
      workbook.modified = new Date();
      workbook.subject = `Report Ordini di Stampa - ${promo.nome_promo}`;
      workbook.description = 'Report generato automaticamente dal sistema Istanta 2 GDO Suite per la gestione degli ordini di stampa';

      const sheet = workbook.addWorksheet(`Istanta 2 GDO Suite - ${promo.nome_promo.substring(0, 20)}`);

      // Funzione per calcolare dinamicamente la larghezza delle colonne
      const calculateColumnWidth = (columnIndex: number, allData: any[][]): number => {
        let maxLength = 0;

        // Analizza tutti i dati della colonna per trovare il contenuto più lungo
        for (const row of allData) {
          const cellValue = row[columnIndex] || '';
          const cellLength = cellValue.toString().length;
          if (cellLength > maxLength) {
            maxLength = cellLength;
          }
        }

        // Larghezza minima e massima con buffer per padding
        const minWidth = 8;  // Larghezza minima
        const maxWidth = 60; // Larghezza massima per evitare colonne troppo larghe
        const bufferFactor = 1.2; // 20% di buffer per il padding

        // Calcola la larghezza ottimale
        const calculatedWidth = Math.max(minWidth, Math.min(maxWidth, maxLength * bufferFactor));

        return calculatedWidth;
      };

      // Imposta le larghezze delle colonne dinamicamente
      // Prima colonna (Kit/File) - larghezza maggiore per contenuti lunghi
      const firstColumnWidth = calculateColumnWidth(0, excelData);
      sheet.getColumn(1).width = Math.max(firstColumnWidth, 35); // Minimo 35 per nomi kit/file

      // Colonne degli header combo (canale + area) - larghezza dinamica
      for (let i = 2; i <= headerRow.length; i++) {
        const columnWidth = calculateColumnWidth(i - 1, excelData);
        // Per le colonne combo, usiamo una larghezza minima di 12 per assicurare leggibilità
        sheet.getColumn(i).width = Math.max(columnWidth, 12);
      }

      // Aggiungi tutti i dati prima di applicare gli stili
      // IMPORTANTE: ExcelJS richiede che i valori siano primitivi (string, number, boolean, Date, null)
      // Non oggetti o array complessi
      for (const row of excelData) {
        const cleanedRow = row.map(cell => {
          // Assicura che ogni cella sia un valore primitivo
          if (cell === null || cell === undefined) return "";
          if (typeof cell === 'object') return String(cell);
          return cell;
        });
        sheet.addRow(cleanedRow);
      }

      // Applica stili al titolo Istanta 2 GDO Suite (riga 1)
      const titleRowExcel = sheet.getRow(1);
      titleRowExcel.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        if (colNumber === 1) {
          const titleStyle: Partial<ExcelJS.Style> = {
            font: { bold: true, size: 16, color: { argb: `FF${fidelityColors.white}` } },
            alignment: { horizontal: 'left', vertical: 'middle', wrapText: true },
            fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fidelityColors.primary}` } },
            border: {
              top: { style: 'medium' },
              left: { style: 'medium' },
              bottom: { style: 'medium' },
              right: { style: 'medium' }
            }
          };
          cell.style = titleStyle;
        } else {
          // Estendi il colore di sfondo del titolo su tutte le colonne
          cell.style = {
            fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fidelityColors.primary}` } },
            border: {
              top: { style: 'medium' },
              bottom: { style: 'medium' },
              right: colNumber === headerRow.length ? { style: 'medium' } : { style: 'thin' }
            }
          };
        }
      });

      // Unisci le celle del titolo
      sheet.mergeCells(1, 1, 1, headerRow.length);

      // Applica stili all'intestazione (riga 3)
      const headerRowExcel = sheet.getRow(3);
      headerRowExcel.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        // Crea un nuovo oggetto stile per ogni cella per evitare condivisione
        const cellStyle: Partial<ExcelJS.Style> = {
          font: { bold: true, color: { argb: `FF${fidelityColors.white}` } },
          alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
          border: {
            top: { style: 'medium' },
            left: { style: 'medium' },
            bottom: { style: 'medium' },
            right: { style: 'medium' }
          }
        };

        if (colNumber === 1) {
          // Prima colonna con colore primario Istanta 2 GDO Suite
          cellStyle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fidelityColors.secondary}` } };
          cellStyle.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        } else {
          // Colonne combo con colore basato sul canale
          const combo = excelData[2][colNumber - 1]; // Riga 2 nell'array (riga 3 nell'Excel)
          if (combo) {
            const comboCanaleCode = combo.split(' ')[0];
            const color = channelColorMap.get(comboCanaleCode) || fidelityColors.light;
            cellStyle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${color}` } };
          }
        }

        // Applica lo stile completo
        cell.style = cellStyle;
      });

      // Applica stili ai dati dei kit
      let currentRow = 4; // Inizia dalla quarta riga (dopo titolo, spacer e header)
      let kitColorIndex = 0;
      const kitBlockColors = [fidelityColors.white, fidelityColors.light];

      for (const kit of kitInviati) {
        const kitColor = kitBlockColors[kitColorIndex % kitBlockColors.length];
        const numFiles = (kit.files && kit.files.length > 0) ? kit.files.length : 1;

        // Riga titolo del kit con styling Istanta 2 GDO Suite
        const kitTitleRowExcel = sheet.getRow(currentRow);
        kitTitleRowExcel.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          const cellStyle: Partial<ExcelJS.Style> = {
            alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
            border: {
              top: { style: 'medium' },
              left: { style: 'thin' },
              bottom: { style: 'thin' },
              right: { style: 'thin' }
            }
          };

          if (colNumber === 1) {
            // Prima colonna del titolo del kit
            cellStyle.font = { bold: true, color: { argb: `FF${fidelityColors.white}` } };
            cellStyle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fidelityColors.accent1}` } };
            cellStyle.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
          } else {
            // Altre colonne del titolo del kit
            cellStyle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fidelityColors.accent1}` } };
          }

          cell.style = cellStyle;
        });

        // Imposta altezza dinamica per la riga del titolo del kit
        const kitTitleLength = kit.titolo.length;
        const estimatedHeight = Math.max(20, Math.min(60, kitTitleLength / 3)); // Altezza basata sulla lunghezza del titolo
        kitTitleRowExcel.height = estimatedHeight;

        currentRow++;

        // Righe dei file con alternanza di colori
        for (let i = 0; i < numFiles; i++) {
          const fileRowExcel = sheet.getRow(currentRow);
          let maxFileNameLength = 0;

          fileRowExcel.eachCell({ includeEmpty: true }, (cell, colNumber) => {
            const cellStyle: Partial<ExcelJS.Style> = {
              fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${kitColor}` } },
              alignment: {
                vertical: 'middle',
                horizontal: colNumber === 1 ? 'left' : 'center',
                wrapText: true
              },
              border: {
                top: { style: 'thin' },
                left: { style: 'thin' },
                bottom: { style: 'thin' },
                right: { style: 'thin' }
              }
            };

            // Evidenzia le celle con "1" (file presente)
            if (colNumber > 1 && cell.value === "1") {
              cellStyle.font = { bold: true, color: { argb: `FF${fidelityColors.primary}` } };
            }

            // Traccia la lunghezza del nome del file per calcolare l'altezza
            if (colNumber === 1 && cell.value) {
              maxFileNameLength = Math.max(maxFileNameLength, cell.value.toString().length);
            }

            cell.style = cellStyle;
          });

          // Imposta altezza dinamica per la riga del file
          const estimatedHeight = Math.max(18, Math.min(45, maxFileNameLength / 4)); // Altezza basata sulla lunghezza del nome file
          fileRowExcel.height = estimatedHeight;

          currentRow++;
        }

        kitColorIndex++;
      }

      // Aggiungi footer Istanta 2 GDO Suite
      const footerRow = currentRow + 1;
      const footerText = `Generato da Istanta 2 GDO Suite - Sistema di gestione promozioni e stampe - ${new Date().toLocaleString('it-IT')}`;
      sheet.getCell(footerRow, 1).value = footerText;
      sheet.mergeCells(footerRow, 1, footerRow, headerRow.length);

      const footerCellStyle: Partial<ExcelJS.Style> = {
        font: { italic: true, size: 10, color: { argb: `FF${fidelityColors.secondary}` } },
        alignment: { horizontal: 'center', vertical: 'middle' },
        fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${fidelityColors.light}` } },
        border: {
          top: { style: 'thin' },
          left: { style: 'medium' },
          bottom: { style: 'medium' },
          right: { style: 'medium' }
        }
      };
      sheet.getCell(footerRow, 1).style = footerCellStyle;

      // Imposta altezze delle righe per migliore presentazione
      sheet.getRow(1).height = 35; // Titolo principale - maggiore per il branding
      sheet.getRow(2).height = 5;  // Riga spaziatore
      sheet.getRow(3).height = 30; // Header - maggiore per leggibilità dei combo
      sheet.getRow(footerRow).height = 25; // Footer - maggiore per il testo del branding

      // Congela i pannelli per mantenere visibile l'header durante lo scroll
      // xSplit: 1 = congela la prima colonna, ySplit: 3 = congela le prime 3 righe
      sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 3 }];

      // Genera il buffer Excel
      const buffer = await workbook.xlsx.writeBuffer();

      /* --------------------------------------------------------------------------------------- */

      emit(`${socketId}_progress`, {
        fase: "creazione_excel",
        completato: true,
        message: "Report Excel completato"
      } as EmitProgressParams);

      const totalKit = kitInviati.length;
      const totalFiles = kitInviati.map(k => k.files ?? []).flat().length;

      // Verifica se tutti i kit sono stati inviati, anche in momenti differenti
      const promoKit = await this.kitRuntimeService.getAllKitRuntimeByIdPromo(idPromo);
      // Da inviare se almeno un tipo di export e' nel contratto, come in groupFilesByEquality e getVirtualDirectories
      const kitFiltered = promoKit.filter(kit => kitCompatibileConLaStampa(kit, tipiContratto));
      // Completo se ogni kit PUBBLICATO e' in un invio, precedente o di questo giro.
      // kit_guids contiene runtime_kit.id, che nei kit della promo e' guidId.
      const idInviati = new Set<string>([...(previouslySentKitIds ?? []), ...kitInviati.map(k => k.id)]);
      const allKitSent = idInviati.size > 0 && kitFiltered
        .filter(kit => kit.stato_lavorazione === STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO)
        .every(kit => idInviati.has(kit.guidId));

      // Senza kit inviati non c'e' nulla da registrare
      if (kitInviati.length > 0) {
        // Crea record invio
        // IMPORTANTE: Salva il buffer direttamente come Buffer, non come Uint8Array
        // per evitare problemi di conversione durante il recupero
        await OrdiniDiStampaInvii.create({
          idutente_ordinistampainvii: req.session.id_utente as string,
          idordinestampa_ordinistampainvii: idOrdineDiStampa,
          excel_ordinistampainvii: Buffer.from(buffer),
          report_ordinistampainvii: {
            total_files: totalFiles,
            total_kit: totalKit,
            file_problematici: fileProblematici(kitInviati),
            kit_guids: kitInviati.map(k => k.id),
            kit_falliti: kitFalliti.map(k => k.id)
          },
          segnalazione_ordinistampainvii: "",
          id_ordinistampainvii: uuidv4(),
          createdat: new Date(),
          updatedat: new Date()
        });

        // Crea attività
        await ServerUtils.CREA_ATTIVITA(
          req.session.id_utente as string,
          TIPO_ATTIVITA.INVIO_FILES_FTP,
          CATEGORIA_ATTIVITA.PUBBLICAZIONE,
          {
            id_promo: idPromo,
            file_totali: totalFiles,
            kit_totali: totalKit
          }
        );
      }

      // Dopo la registrazione dell'invio: FINITO non deve precedere il report
      statoFinale = allKitSent ? STATO_ORDINI_STAMPA.FINITO : statoPrecedente;

      let message = "Processo FTP completato con successo";
      if (kitFalliti.length > 0) {
        message = `${kitInviati.length > 0 ? "Invio completato con errori" : "Nessun kit inviato"}. Kit non inviati: ${erroriKit.join('; ')}`;
      } else if (kitInviati.length === 0) {
        message = "Nessun kit da inviare: i kit selezionati risultano già inviati o non pubblicati";
      }
      if (!bloccoAttuale) {
        message = `Invio interrotto: l'ordine è stato preso in carico da un altro invio. Kit inviati prima dell'interruzione: ${kitInviati.length}`;
      }
      esitoFinale = { esito: kitInviati.length > 0 && kitFalliti.length === 0 && bloccoAttuale !== null, message, totalFiles, totalKit };

    } catch (error: any) {
      console.error('Errore in processFTPPopOlimpo:', error);
      emit(`${socketId}_error`, {
        error: error.message || "Errore sconosciuto durante il processo FTP",
        esito: false
      } as EmitErrorParams);
    } finally {
      try {
        // Solo se il blocco e ancora di questo invio: uno piu recente non va sbloccato ne sovrascritto
        const [aggiornati] = bloccoAttuale
          ? await OrdiniDiStampa.update(
            { stato_ordinistampa: statoFinale },
            { where: { id_ordinistampa: idOrdineDiStampa, stato_ordinistampa: STATO_ORDINI_STAMPA.IN_INVIO, updatedat: bloccoAttuale } }
          )
          : [0];
        if (aggiornati !== 1) {
          log.warn(`Stato finale dell'ordine di stampa ${idOrdineDiStampa} non scritto: il blocco IN_INVIO non e piu di questo invio`);
        }
      } catch (error) {
        log.error(`Stato dell'ordine di stampa ${idOrdineDiStampa} non aggiornato a fine invio`, error);
      }
    }

    // Dopo l'aggiornamento dello stato: alla ricezione il client ricarica l'ordine
    if (esitoFinale) {
      emit(`${socketId}_complete`, esitoFinale);
    }
  }

  async getAllOrdiniDiStampaFiniti(): Promise<(OrdiniDiStampaResponseDTO & { nomePromo: string })[]> {
    try {
      // Query ottimizzata con JOIN per recuperare ordini finiti + promo
      const ordini = await OrdiniDiStampa.findAll({
        where: {
          stato_ordinistampa: STATO_ORDINI_STAMPA.FINITO
        },
        include: [{
          model: Promo,
          as: 'promo',
          attributes: ['nome_promo'], // Seleziona solo il campo necessario
          required: false // LEFT JOIN (include ordini anche senza promo)
        }],
        order: [['createdat', 'DESC']]
      });

      // Mappa ai DTO
      const mappedDTO: (OrdiniDiStampaResponseDTO & { nomePromo: string })[] = ordini.map(ordine => ({
        id: ordine.id_ordinistampa!,
        id_utente: ordine.idutente_ordinistampa!,
        id_promo: ordine.id_promo_ordinistampa!,
        stato: ordine.stato_ordinistampa!,
        data_di_conferma: ordine.data_di_conferma_ordinistampa!,
        createdat: ordine.createdat,
        updatedat: ordine.updatedat,
        nomePromo: (ordine as any).promo?.nome_promo || ''
      }));

      return mappedDTO;
    } catch (error) {
      log.error('Errore durante il recupero degli ordini finiti:', error);
      throw wrapDatabaseError(new Error("Errore durante il recupero degli ordini finiti"), {
        message: "Errore durante il recupero degli ordini finiti",
        operation: 'findAll',
        entity: 'OrdiniDiStampa',
        details: { error }
      });
    }
  }

  async creaOrdineDiStampa(data: OrdiniDiStampaAttributes): Promise<{ ordine: OrdiniDiStampaAttributes; creato: boolean }> {
    try {
      return await sequelize.transaction(async transaction => {
        // Tutte le creazioni per la stessa promo passano dalla stessa riga, anche da worker diversi.
        const promo = await Promo.findOne({
          where: { id_promo: data.id_promo_ordinistampa },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!promo) {
          throw new NotFoundError({ message: 'Promo non trovata', entityType: 'Promo', entityId: data.id_promo_ordinistampa });
        }
        const esistente = await OrdiniDiStampa.findOne({
          where: { id_promo_ordinistampa: promo.id_promo },
          order: [['createdat', 'ASC'], ['id_ordinistampa', 'ASC']],
          transaction,
        });
        if (esistente) return { ordine: esistente.dataValues, creato: false };

        const statiConclusi = [STATO_PROMO.VALIDA, STATO_PROMO.VALIDA_CON_ERRORI, STATO_PROMO.ARCHIVIATA, STATO_PROMO.ELIMINATA];
        if (statiConclusi.includes(promo.stato)) {
          throw new BusinessError({ message: 'La promo non è in corso', rule: 'Creazione ordine di stampa' });
        }
        const ordine = await OrdiniDiStampa.create(data, { transaction });
        return { ordine: ordine.dataValues, creato: true };
      });
    } catch (error) {
      if (error instanceof BusinessError || error instanceof NotFoundError) throw error;
      log.error('Errore durante la creazione dell\'ordine di stampa:', error);
      throw wrapDatabaseError(new Error("Errore durante la creazione dell'ordine di stampa"), {
        message: "Errore durante la creazione dell'ordine di stampa",
        operation: 'create',
        entity: 'OrdiniDiStampa',
        details: { data },
      });
    }
  }

  private async promoDellOrdine(idPromo: string): Promise<PromoAttributes> {
    const promo = await Promo.findOne({ where: { id_promo: idPromo } });
    if (!promo) throw new NotFoundError({ message: 'Promo non trovata', entityType: 'Promo', entityId: idPromo });
    return promo;
  }

  async getContrattoDellaPromo(idPromo: string): Promise<ContrattoTipografiaResponseDTO & { contratto: RootFileTree }> {
    const promo = await this.promoDellOrdine(idPromo);
    if (!promo.gdo) throw new BusinessError({ message: 'La promo non ha una GDO configurata', rule: 'Contratto tipografia della promo' });
    return this.getContrattoTipografia(promo.gdo);
  }

  async getPromoDaIdStampa(id: string): Promise<PromoResponseDTO & { nomeTipografia: string | null }> {
    try {
      const ordine = await OrdiniDiStampa.findByPk(id);
      if (!ordine) {
        throw new NotFoundError({
          message: "Ordine non trovato",
          entityType: 'OrdiniDiStampa',
          entityId: id
        });
      }
      const promo = await this.promoDellOrdine(ordine.id_promo_ordinistampa);
      const tipografie = promo.gdo ? await ContrattoTipografia.findAll({
        attributes: ['nome_contrattotipografia'],
        where: { id_gdo_contrattotipografia: promo.gdo },
        limit: 2,
      }) : [];
      const promoData: PromoResponseDTO & { nomeTipografia: string | null } = {
        id: promo.id_promo,
        nome: promo.nome_promo,
        data_registrazione: promo.data_registrazione,
        validita_dal: promo.validita_dal,
        validita_al: promo.validita_al,
        data_scadenza: promo.data_scadenza ? dayjs(promo.data_scadenza).toDate() : dayjs(promo.validita_al).toDate(),
        offset_visibilita: promo.offset_visibilita,
        stato: promo.stato,
        context: promo.context as any,
        gdo: promo.gdo,
        nomeTipografia: tipografie.length === 1 ? tipografie[0].nome_contrattotipografia : null,
      };
      return promoData;
    } catch (error) {
      log.error('Errore durante il recupero della promo:', error);
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw wrapDatabaseError(new Error("Errore durante il recupero della promo"), {
        message: "Errore durante il recupero della promo",
        operation: 'findByPk',
        entity: 'OrdiniDiStampa',
        details: { id },
      });
    }
  }

  async getContrattoTipografia(idGdo?: string): Promise<ContrattoTipografiaResponseDTO & { contratto: RootFileTree }> {
    try {
      const contratto = await ContrattoTipografia.findAll(idGdo === undefined
        ? undefined
        : { where: { id_gdo_contrattotipografia: idGdo }, limit: 2 });
      if (!contratto || contratto.length === 0) {
        throw new NotFoundError({
          message: "Contratto tipografia non trovato",
          entityType: 'ContrattoTipografia',
          entityId: "0"
        });
      }
      if (idGdo !== undefined && contratto.length !== 1) {
        throw new BusinessError({ message: 'La GDO ha più contratti tipografia. Configurane uno prima dell\'invio.', rule: 'Contratto tipografia della promo' });
      }
      const objContratto = contratto[0] as ContrattoTipografiaAttributes
      const objContrattoDTO: ContrattoTipografiaResponseDTO & { contratto: RootFileTree } = {
        id: objContratto.id_contrattotipografia as string,
        nome: objContratto.nome_contrattotipografia,
        tipi_export: objContratto.tipiexport_contrattotipografia,
        id_gdo: objContratto.id_gdo_contrattotipografia as string,
        contratto: objContratto.json_contrattotipografia,
        host_ftp: decryptOrRaw(objContratto.host_ftp_contrattotipografia),
        user_ftp: decryptOrRaw(objContratto.user_ftp_contrattotipografia),
        pwd_ftp: decryptOrRaw(objContratto.pwd_ftp_contrattotipografia),
        port_ftp: objContratto.port_ftp_contrattotipografia ?? undefined,
        createdat: objContratto.createdat,
        updatedat: objContratto.updatedat
      }
      return objContrattoDTO;
    } catch (error) {
      log.error('Errore durante il recupero del contratto tipografia:', error);
      if (error instanceof NotFoundError || error instanceof BusinessError) {
        throw error;
      }
      throw wrapDatabaseError(new Error("Errore durante il recupero del contratto tipografia"), {
        message: "Errore durante il recupero del contratto tipografia",
        operation: 'findOne',
        entity: 'ContrattoTipografia',
      });
    }
  }

  async getFileFromOlimpo(id: string): Promise<Buffer> {
    try {
      return await scaricaMaterialePdf(id);
    } catch (error: any) {
      if (error instanceof Error) {
        log.error('Errore durante il recupero del file da Olimpo:', error.message);
        throw wrapDatabaseError(new Error("Errore durante il recupero del file"), {
          message: "Errore durante il recupero del file",
          operation: 'get',
          entity: 'OlimpoAPI',
          details: { id },
        });
      } else {
        log.error('Errore sconosciuto durante il recupero del file da Olimpo:', error);
        throw wrapDatabaseError(new Error("Errore sconosciuto durante il recupero del file"), {
          message: "Errore sconosciuto durante il recupero del file",
          operation: 'get',
          entity: 'OlimpoAPI',
          details: { id, error },
        });
      }
    }
  }

  async getOrdineDiStampaById(idOrdineDiStampa: string): Promise<any> {
    try {
      const ordine = await OrdiniDiStampa.findByPk(idOrdineDiStampa);
      if (!ordine) {
        throw new NotFoundError({
          message: "Ordine non trovato",
          entityType: 'OrdiniDiStampa',
          entityId: idOrdineDiStampa
        });
      }
      return ordine;
    } catch (error) {
      log.error('Errore durante il recupero dell\'ordine:', error);
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw wrapDatabaseError(new Error("Errore durante il recupero dell'ordine"), {
        message: "Errore durante il recupero dell'ordine",
        operation: 'findByPk',
        entity: 'OrdiniDiStampa',
        details: { idOrdineDiStampa },
      });
    }
  }

  async getOrdiniInviiByOrdineStampa(idOrdineDiStampa: string): Promise<any> {
    try {
      const ordine = await OrdiniDiStampaInvii.findAll({
        attributes: { exclude: ['excel_ordinistampainvii'] },
        order: [['createdat', 'DESC']],
        where: {
          idordinestampa_ordinistampainvii: idOrdineDiStampa
        }
      });
      if (!ordine) {
        throw new NotFoundError({
          message: "Ordine non trovato",
          entityType: 'OrdiniDiStampa',
          entityId: idOrdineDiStampa
        });
      }
      return ordine;
    } catch (error) {
      log.error('Errore durante il recupero degli invii:', error);
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw wrapDatabaseError(new Error("Errore durante il recupero degli invii"), {
        message: "Errore durante il recupero degli invii",
        operation: 'findByPk',
        entity: 'OrdiniDiStampa',
        details: { idOrdineDiStampa },
      });
    }
  }

  async getExcelReportBuffer(idInvio: string): Promise<Buffer | null> {
    try {
      const invio = await OrdiniDiStampaInvii.findByPk(idInvio, {
        attributes: ['excel_ordinistampainvii']
      });

      if (!invio || !invio.excel_ordinistampainvii) {
        return null;
      }

      // Se excel_ordinistampainvii è già un Buffer, restituiscilo direttamente
      if (Buffer.isBuffer(invio.excel_ordinistampainvii)) {
        return invio.excel_ordinistampainvii;
      }

      // Se è una stringa base64, convertila in Buffer
      if (typeof invio.excel_ordinistampainvii === 'string') {
        return Buffer.from(invio.excel_ordinistampainvii, 'base64');
      }

      return null;
    } catch (error) {
      log.error('Errore durante il recupero del report Excel:', error);
      throw wrapDatabaseError(new Error("Errore durante il recupero del report Excel"), {
        message: "Errore durante il recupero del report Excel",
        operation: 'findByPk',
        entity: 'OrdiniDiStampaInvii',
        details: { idInvio },
      });
    }
  }

  /**
   * Avvia in background il raggruppamento dei file uguali dell'ordine, uno per ordine fra tutti i worker:
   * se ce n'e gia uno in corso (anche in un altro worker) restituisce il suo socketId senza avviarne un altro.
   */
  async groupFilesByEquality(params: {
    req: Request;
    idOrdineDiStampa: string;
    socketId: string;
  }): Promise<AvvioRaggruppamento> {
    const { req, idOrdineDiStampa, socketId } = params;
    const avvio = await this.registro.avvia<{ socketId: string }>({
      tipo: TIPO_LAVORO_RAGGRUPPAMENTO,
      chiave: idOrdineDiStampa,
      idUtente: (req.session?.id_utente as string) ?? null,
      avanzamento: { socketId },
    });
    if (!avvio.avviato) {
      return { socketId: avvio.lavoro.avanzamento?.socketId ?? socketId, giaInCorso: true, fine: Promise.resolve() };
    }
    return { socketId, giaInCorso: false, fine: this.eseguiRaggruppamento(req, idOrdineDiStampa, socketId, avvio.lavoro.id) };
  }

  /** Esito del raggruppamento nel registro; se non si riesce a salvarlo l'evento socket parte comunque. */
  private async concludiRaggruppamento(idLavoro: string, esito: { risultato?: GroupingJobState['result']; errore?: string }) {
    try {
      await this.registro.concludi(idLavoro, esito.errore ? STATO_LAVORO.ERRORE : STATO_LAVORO.COMPLETATO, esito);
    } catch (error) {
      log.error(`[groupFilesByEquality] esito non salvato nel registro dei lavori`, error);
    }
  }

  private async eseguiRaggruppamento(req: Request, idOrdineDiStampa: string, socketId: string, idLavoro: string): Promise<void> {
    // Avanzamento ed esito solo a chi ha avviato l'operazione.
    const emit = (event: string, data: unknown) => emitToClients(event, data, roomUtente(req.session.id_utente as string));
    // La chiamata a Olimpo puo durare: il battito dice agli altri worker che il raggruppamento e vivo
    const fermaBattito = mantieniVivo(this.registro, idLavoro);

    try {
      const ordine = await this.getOrdineById(idOrdineDiStampa);
      const contratto = await this.getContrattoDellaPromo(ordine.id_promo_ordinistampa);

      const kitRuntimePromo = await this.kitRuntimeService.getAllKitRuntimeByIdPromo(ordine.id_promo_ordinistampa) as any[];
      const kitPubblicatiCompatibili = kitRuntimePromo
        .filter((kit) => kit.stato_lavorazione === STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO)
        .filter(kit => kitCompatibileConLaStampa(kit, contratto.tipi_export ?? []));

      const previousInvii = await OrdiniDiStampaInvii.findAll({
        where: { idordinestampa_ordinistampainvii: idOrdineDiStampa }
      });

      const previouslySentKitIds = previousInvii
        .map((invio) => invio.report_ordinistampainvii?.kit_guids || [])
        .flat();

      const kitDisponibili = kitPubblicatiCompatibili.filter((kit) => !previouslySentKitIds.includes(kit.id));

      if (kitDisponibili.length === 0) {
        const emptyResult = { totalFiles: 0, analyzedFiles: 0, groupCount: 0, groups: [] as any[], unmatchedIds: [] as string[] };
        await this.concludiRaggruppamento(idLavoro, { risultato: emptyResult });
        emit(`${socketId}_result`, emptyResult);
        return;
      }

      const kitIds = kitDisponibili.map((kit) => kit.id);
      const allFiles = await FilesRuntime.findAll({
        where: { id_runtime: { [Op.in]: kitIds } },
        raw: true
      }) as unknown as FileItemKit[];

      const validFiles = (allFiles as any[]).filter((file) => !!file.id_olimpo_cloud);
      const idsForOlympus = validFiles
        .map((file) => file.id_olimpo_cloud)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);

      if (idsForOlympus.length === 0) {
        const emptyResult = { totalFiles: 0, analyzedFiles: 0, groupCount: 0, groups: [] as any[], unmatchedIds: [] as string[] };
        await this.concludiRaggruppamento(idLavoro, { risultato: emptyResult });
        emit(`${socketId}_result`, emptyResult);
        return;
      }

      const olympusResponse = await ServerUtils.sendToFICOApi<{
        esito: boolean;
        groups?: Array<{ groupId?: string; ids: string[] }>;
        unmatchedIds?: string[];
        nonPdfIds?: string[];
        error?: string;
      }>(
        req as Request,
        `${config.OLYMPUS_IP_ADDRESS}/materiali/groupPDFsByEquality`,
        "POST",
        { ids: idsForOlympus, socketId },
        undefined,
        undefined,
        // Confronta i PDF: lunga, ma e una lettura (POST solo per il corpo)
        { categoria: 'lunga', idempotente: true }
      );

      if (!olympusResponse.data?.esito) {
        throw new ExternalApiError({
          message: olympusResponse.data?.error || 'Olimpo ha restituito un errore durante il raggruppamento',
          service: 'Olympus',
          endpoint: '/materiali/groupPDFsByEquality',
        });
      }

      // Map OLYMPUS IDs back to file names and kit names
      const kitMap = new Map<string, any>();
      kitDisponibili.forEach((kit) => kitMap.set(kit.id, kit));

      const fileMap = new Map<string, any>();
      (validFiles as any[]).forEach((file) => {
        if (file.id_olimpo_cloud) {
          fileMap.set(file.id_olimpo_cloud, file);
        }
      });

      const groups = (olympusResponse.data.groups || []).map((group, index) => {
        const mappedFiles = group.ids
          .map((idOlimpo) => {
            const file = fileMap.get(idOlimpo);
            if (!file) return null;
            const kit = file.id_runtime ? kitMap.get(file.id_runtime) : null;
            return {
              id_olimpo_cloud: idOlimpo,
              nome: file.nome,
              id_runtime: file.id_runtime || '',
              nome_kit: kit?.titolo || '',
              tipo_export: file.tipo_export_codice || file.tipo_export,
              pages: file.pages
            };
          })
          .filter((file): file is NonNullable<typeof file> => !!file);

        return {
          groupId: group.groupId || `group-${index + 1}`,
          size: mappedFiles.length,
          files: mappedFiles
        };
      });

      const resultData = {
        totalFiles: idsForOlympus.length,
        analyzedFiles: idsForOlympus.length,
        groupCount: groups.length,
        groups,
        unmatchedIds: olympusResponse.data.unmatchedIds || []
      };

      // Prima l'esito nel registro, poi l'evento: chi rilegge lo stato dopo l'evento lo trova completato
      await this.concludiRaggruppamento(idLavoro, { risultato: resultData });
      emit(`${socketId}_result`, resultData);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Errore sconosciuto durante il raggruppamento';
      log.error(`[groupFilesByEquality] ${message}`);

      await this.concludiRaggruppamento(idLavoro, { errore: message });
      emit(`${socketId}_error`, {
        error: message,
        esito: false
      });
    } finally {
      fermaBattito();
    }
  }

  async getVirtualDirectories(params: {
    req: Request;
    idOrdineDiStampa: string;
  }): Promise<VirtualDirectory[]> {
    const { req, idOrdineDiStampa } = params;
    // Nessuna cache: una per processo non era condivisa fra i worker e non si invalidava dopo un invio,
    // mentre le directory cambiano con i kit gia inviati. Il client le chiede una volta per raggruppamento.
    // Recupero ordine
    const ordine = await this.getOrdineById(idOrdineDiStampa);
    if (!ordine) {
      throw new NotFoundError({
        message: "Ordine non trovato",
        entityType: 'OrdiniDiStampa',
        entityId: idOrdineDiStampa
      });
    }

    const idPromo = ordine.id_promo_ordinistampa;

    const promo = await this.promoDellOrdine(idPromo);
    if (!promo.gdo) throw new BusinessError({ message: 'La promo non ha una GDO configurata', rule: 'Contratto tipografia della promo' });
    const contrattoDTO = await this.getContrattoTipografia(promo.gdo);
    const contratto = contrattoDTO.contratto;

    // Recupero kit pubblicati compatibili con il contratto
    const kitRuntimePromo = await this.kitRuntimeService.getAllKitRuntimeByIdPromo(idPromo) as any[];
    const kitPubblicatiCompatibili = kitRuntimePromo
      .filter((kit) => kit.stato_lavorazione === STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO)
      .filter(kit => kitCompatibileConLaStampa(kit, contrattoDTO.tipi_export ?? []));

    // Recupero file per ogni kit (come processFTPPopOlimpo)
    await Promise.all(kitPubblicatiCompatibili.map(async (kit) => {
      kit.files = await FilesRuntime.findAll({
        where: { id_runtime: kit.id },
        raw: true
      }) as unknown as FileItemKit[];
    }));

    // Filtra kit già inviati
    const previousInvii = await OrdiniDiStampaInvii.findAll({
      where: { idordinestampa_ordinistampainvii: idOrdineDiStampa }
    });
    const previouslySentKitIds = previousInvii
      .map((invio) => invio.report_ordinistampainvii?.kit_guids || [])
      .flat();
    const kitDisponibili = kitPubblicatiCompatibili.filter((kit) => !previouslySentKitIds.includes(kit.id));

    // Recupero aree e canali, imposta codiceArea/codiceCanale (come processFTPPopOlimpo)
    const all_aree = await Area.findAll({ where: { id_gdo_aree: promo.gdo } });
    const all_canali = await Canale.findAll({ where: { id_gdo_canali: promo.gdo } });
    const canaliDTO: CanaleResponseDTO[] = all_canali.map(canale => ({
      id: canale.id_canali,
      codice: canale.codice_canali,
      nome: canale.nome_canali,
      id_gdo: canale.id_gdo_canali,
      updatedat: canale.updatedat
    }));

    const areeDTO: AreaResponseDTO[] = all_aree.map(area => ({
      id: area.id_aree,
      codice: area.codice_aree,
      nome: area.nome_aree,
      id_gdo: area.id_gdo_aree,
      updatedat: area.updatedat
    }));
    // Imposta codiceArea/codiceCanale e processa contratto per ogni kit (come processFTPPopOlimpo)
    for (const kit of kitDisponibili) {
      const foundArea = all_aree.find(a => a.id_aree === kit.id_area);
      const foundCanale = all_canali.find(c => c.id_canali === kit.id_canale);
      kit.codiceArea = foundArea?.codice_aree || "";
      kit.codiceCanale = foundCanale?.codice_canali || "";

      const contattoNonElaborato = structuredClone(contratto) as RootFileTree;
      const contrattoElaborato = await processaContrattoTipografiaGDO(
        contattoNonElaborato,
        { canali: canaliDTO, aree: areeDTO, promo, kit }
      );
      (kit as any).contrattoElaborato = contrattoElaborato;
    }

    const resultAPI = await ServerUtils.sendToFICOApi<{
      esito: boolean;
      directories?: VirtualDirectory[];
      error?: string;
    }>(
      req as Request,
      `${config.OLYMPUS_IP_ADDRESS}/ftp/getVirtualDirectories`,
      "POST",
      {
        kits: kitDisponibili
      },
      undefined,
      undefined,
      // Calcola le cartelle senza crearle: lettura (POST solo per il corpo)
      { categoria: 'lettura', idempotente: true }
    );

    if (!resultAPI.data?.esito) {
      throw new ExternalApiError({
        message: resultAPI.data?.error || 'Errore durante il recupero delle directory virtuali da Olympus',
        service: 'Olympus',
        endpoint: '/ftp/getVirtualDirectories',
      });
    }

    return resultAPI.data.directories ?? [];

  }

  async mergeGroupFiles(params: {
    idOrdineDiStampa: string;
    groupId: string;
    nome: string;
    virtualDir: string;
    files: Array<{
      id_olimpo_cloud: string;
      nome: string;
      id_runtime: string;
      nome_kit: string;
      tipo_export: string;
      pages?: number;
      meta_olimpo_cloud?: any;
    }>;
  }): Promise<any> {
    const { idOrdineDiStampa, groupId, nome, virtualDir, files } = params;

    if (!files || files.length === 0) {
      throw new BadRequestError({
        message: 'Nessun file specificato per il merge',
        details: { field: 'files' },
      });
    }

    const ordine = await this.getOrdineById(idOrdineDiStampa);
    if (!ordine) {
      throw new NotFoundError({
        message: "Ordine non trovato",
        entityType: 'OrdiniDiStampa',
        entityId: idOrdineDiStampa
      });
    }

    // Idempotency check: return existing merged doc if already merged
    const existingByGroupId = await FilesRuntime.findOne({
      where: {
        id_ordine_stampa: idOrdineDiStampa,
        is_merged_group: true,
        merged_group_id: groupId
      },
      raw: true
    });
    if (existingByGroupId) return existingByGroupId;

    // Fallback: check by set of file IDs (handles groupId instability across runs)
    const sortedFileIds = files.map(f => f.id_olimpo_cloud).sort();
    const existingByFiles = await FilesRuntime.findOne({
      where: {
        id_ordine_stampa: idOrdineDiStampa,
        is_merged_group: true,
        merged_file_ids: { [Op.contains]: sortedFileIds } as any
      },
      raw: true
    });
    if (existingByFiles) return existingByFiles;

    const representativeFile = files[0];
    const mergedFileId = uuidv4();

    const mergedDoc = await FilesRuntime.create({
      id: mergedFileId,
      nome: nome.trim() || `merged-${groupId}`,
      nome_originale: representativeFile.nome,
      id_runtime: representativeFile.id_runtime,
      id_olimpo_cloud: representativeFile.id_olimpo_cloud,
      tipo_export: representativeFile.tipo_export,
      pages: representativeFile.pages,
      meta_olimpo_cloud: representativeFile.meta_olimpo_cloud,
      is_merged_group: true,
      merged_group_id: groupId,
      merged_file_ids: files.map(f => f.id_olimpo_cloud),
      virtual_dir: virtualDir,
      id_ordine_stampa: idOrdineDiStampa
    } as any);

    return mergedDoc;
  }

  async getMergedFilesByOrdine(idOrdineDiStampa: string): Promise<MergedGroupFile[]> {
    const mergedDocs = await FilesRuntime.findAll({
      where: {
        id_ordine_stampa: idOrdineDiStampa,
        is_merged_group: true
      },
      raw: true
    });

    return mergedDocs as unknown as MergedGroupFile[];
  }

  async deleteMergedGroup(params: {
    idOrdineDiStampa: string;
    mergedFileId: string;
  }): Promise<boolean> {
    const { idOrdineDiStampa, mergedFileId } = params;

    const result = await FilesRuntime.destroy({
      where: {
        id: mergedFileId,
        id_ordine_stampa: idOrdineDiStampa,
        is_merged_group: true
      }
    });

    if (result === 0) {
      throw new NotFoundError({
        message: 'Merge group non trovato',
        entityType: 'FilesRuntime',
        entityId: mergedFileId
      });
    }

    return true;
  }
}
/**
 * Trasforma il valore di condition.value in base a field.
 */
function convertConditionValue(
  condition: FileTreeCondition,
  data: {
    canali: CanaleResponseDTO[];
    aree: AreaResponseDTO[];
    promo: PromoAttributes;
    kit: Pick<RUNTIME_KIT, 'guidArea' | 'guidCanale'>;
  }
): string {
  switch (condition.field) {
    case "canale": {
      const found = data.canali.find(canale => canale.id === condition.value);
      return found ? found.codice : condition.value;
    }
    case "area": {
      const found = data.aree.find(area => area.id === condition.value);
      return found ? found.codice : condition.value;
    }
    case "promo": {
      return data.promo.id_promo === condition.value ? data.promo.nome_promo : condition.value;
    }
    default:
      return condition.value;
  }
}

/**
 * Sostituisce i placeholder speciali in dirname.
 */
function replaceDirnamePlaceholders(
  dirname: string,
  data: {
    canali: CanaleResponseDTO[];
    aree: AreaResponseDTO[];
    promo: PromoAttributes;
    kit: Pick<RUNTIME_KIT, 'guidArea' | 'guidCanale'>;
  }
): string {
  switch (dirname) {
    case "{{promo}}":
      return data.promo.nome_promo;
    case "{{canale}}":
      return data.canali.find(c => c.id === data.kit.guidCanale)?.codice || "";
    case "{{area}}":
      return data.aree.find(a => a.id === data.kit.guidArea)?.codice || "";
    default:
      return dirname;
  }
}

/**
 * Funzione ricorsiva per processare un nodo e tutti i suoi figli.
 */
async function processSingleNode(
  node: FileTreeNode,
  data: {
    canali: CanaleResponseDTO[];
    aree: AreaResponseDTO[];
    promo: PromoAttributes;
    kit: Pick<RUNTIME_KIT, 'guidArea' | 'guidCanale'>;
  }
): Promise<FileTreeNode> {
  if (node.conditions && node.conditions.length > 0) {
    node.conditions = await Promise.all(
      node.conditions.map(async condition => {
        condition.value = convertConditionValue(condition, data);
        return condition;
      })
    );
  }

  if (node.on_respect_condition?.dirname) {
    node.on_respect_condition.dirname = await Promise.all(
      node.on_respect_condition.dirname.map(async dir => replaceDirnamePlaceholders(dir, data))
    );
  }

  if (node.on_error?.dirname) {
    node.on_error.dirname = await Promise.all(
      node.on_error.dirname.map(async dir => replaceDirnamePlaceholders(dir, data))
    );
  }

  if (node.fallback?.dirname) {
    node.fallback.dirname = replaceDirnamePlaceholders(node.fallback.dirname, data);
  }

  if (node.filetree && node.filetree.length > 0) {
    for (let i = 0; i < node.filetree.length; i++) {
      node.filetree[i] = await processSingleNode(node.filetree[i], data);
    }
  }

  return node;
}

/**
 * Processa l'intera struttura RootFileTree (DFS).
 */
export const processaContrattoTipografiaGDO = async (
  contratto: RootFileTree,
  data: {
    canali: CanaleResponseDTO[];
    aree: AreaResponseDTO[];
    promo: PromoAttributes;
    kit: Pick<RUNTIME_KIT, 'guidArea' | 'guidCanale'>;
  }
): Promise<RootFileTree> => {
  const processedNodes = await Promise.all(
    contratto.root_file_tree.map(node => processSingleNode(node, data))
  );
  contratto.root_file_tree = processedNodes;
  return contratto;
};
