import { Request as ExpressRequest } from 'express';
import { STATO_PROMO } from '../../../lib/enums';
import { DataWebPliant, DimensioneVisibilitaPromo, IndesignPluginExport, MenaboLayoutDivisioneSalvata, MenaboLayoutSalvato, SaveMenaboLayoutRequest } from '../../../lib/types';
import { CreatePromoDTO, PromoResponseDTO, UpdatePromoDTO, VerificaArchivioDTO } from '../dto';
export interface IPromoService {
  // Basic CRUD operations
  createPromo(data: Partial<CreatePromoDTO>): Promise<PromoResponseDTO>;
  getPromoById(id: string): Promise<PromoResponseDTO>;
  updatePromo(id: string, data: Partial<UpdatePromoDTO>): Promise<PromoResponseDTO>;
  /** Rifiuta con BadRequestError un nome nuovo gia' usato da un'altra promo non eliminata. */
  verificaRinomina(promo: Pick<PromoResponseDTO, 'id' | 'nome'>, nome: string): Promise<void>;
  deletePromo(id: string): Promise<boolean>;
  getAllPromo(): Promise<PromoResponseDTO[]>;
  /** Promo della vista "Promozioni in corso", dalla piu' recente: GET /api/promo/in-corso. */
  getPromoInCorso(): Promise<PromoResponseDTO[]>;
  getCurrentPromoCount(): Promise<number>;
  contaPromoSenzaOrdineDiStampa(): Promise<number>;
  getPromoSenzaOrdineDiStampa(): Promise<PromoResponseDTO[]>;
  getAllPromoStorico(): Promise<PromoResponseDTO[]>;
  getAllPromoTimeline(): Promise<PromoResponseDTO[]>;

  // Promo management
  deleteNonPermanentePromo(id: string): Promise<boolean>;
  riportaInLavorazionePromo(id: string): Promise<boolean>;
  updateStatoPromo(idPromo: string, stato: STATO_PROMO): Promise<boolean>;
  inizioNuovaLavorazione(data: {
    titolo: string,
    dataDiScadenza: string,
    dataDiInizio: string,
    dataDiFine: string,
    offsetVisibilita: number,
    context: any,
    meta?: unknown
  }, idGDO: string, req: ExpressRequest): Promise<PromoResponseDTO>;
  getVisibilitaOpzioni(): DimensioneVisibilitaPromo[];
  getContestoPerNuovaLavorazione(req: ExpressRequest): Promise<any>;
  get_contesto_per_importazione(req: ExpressRequest, guidId?: string): Promise<any>;
  /** Contesti di importazione di piu' promo dell'archivio storico: per promo il contesto o il motivo. */
  contestiImportazione(req: ExpressRequest, guidIds: string[]): Promise<Array<{ guidId: string; contesto?: unknown; errore?: string }>>;
  creaInizioLavorazione(data: CreatePromoDTO): Promise<PromoResponseDTO>;

  // Filtered / paginated
  getAllPromoFiltered(params: {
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
  }>;

  // Utility operations
  prendiPromoDaDB(idPromo: string): Promise<PromoResponseDTO>;
  getPromozioniInCorsoPerDashboard(): Promise<{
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
  }[]>;
  getPromoByNome(nome: string): Promise<PromoResponseDTO>
  /** Promo omonime e loro tracciati (con MD5) per i nomi dell'archivio storico: sola lettura. */
  verificaArchivio(nomi: string[]): Promise<VerificaArchivioDTO[]>;
  getDatoPerMenabo(idPromo: string, canale?: string, req?: ExpressRequest): Promise<any>;
  getMenaboLayout(idPromo: string): Promise<MenaboLayoutSalvato | null>;
  saveMenaboLayout(idPromo: string, payload: SaveMenaboLayoutRequest): Promise<MenaboLayoutSalvato>;
  generateMenaboExcel(layout: MenaboLayoutDivisioneSalvata): Promise<Buffer>;
  generateIndesignPluginJson(layout: MenaboLayoutDivisioneSalvata): Promise<IndesignPluginExport>;
}
