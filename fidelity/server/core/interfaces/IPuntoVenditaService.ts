import { PuntoVenditaResponseDTO } from '../dto';
import {
  CreateDispositivoPuntoVenditaDTO,
  DispositivoPuntoVenditaResponseDTO,
  PuntiVenditaPaginatedResponseDTO,
  UpdateDispositivoPuntoVenditaDTO,
  VolantinoAttivoDTO
} from '../dto/PuntoVenditaDTO';
import { DispositivoMetadata } from '../models/punto_vendita/dispositivi_punto_vendita';
import type { ContestoImportPuntiVendita } from '../services/importPuntiVendita';
import type { PuntoVenditaTextInput } from '../utils/puntoVenditaNormalization';

import type { STATO_PROMO } from '../../../lib/enums';

/** Quali volantini del PV: le promo degli stati indicati e, se c'e', con la validita' nell'intervallo di giorni AAAA-MM-GG. */
export interface OpzioniVolantiniPuntoVendita {
  statiPromo: readonly STATO_PROMO[];
  intervallo?: { dal: string | null; al: string | null };
}

export interface IPuntoVenditaService {
  // CRUD Operations
  getAllPuntiVendita(): Promise<PuntoVenditaResponseDTO[]>;
  getPuntoVenditaById(id: string): Promise<PuntoVenditaResponseDTO | null>;
  createPuntoVendita(data: Partial<PuntoVenditaResponseDTO>): Promise<PuntoVenditaResponseDTO>;
  updatePuntoVendita(id: string, data: Partial<PuntoVenditaResponseDTO>): Promise<PuntoVenditaResponseDTO | null>;
  deletePuntoVendita(id: string): Promise<boolean>;
  getContestoImport(idGdo: string): Promise<ContestoImportPuntiVendita>;

  // Dispositivi punto vendita
  getAllDispositiviPuntoVendita(id_pv: string): Promise<DispositivoPuntoVenditaResponseDTO[]>;
  getDispositivoById(id: string): Promise<DispositivoPuntoVenditaResponseDTO | null>;
  createDispositivo(data: CreateDispositivoPuntoVenditaDTO): Promise<DispositivoPuntoVenditaResponseDTO>;
  updateDispositivo(id: string, data: UpdateDispositivoPuntoVenditaDTO): Promise<DispositivoPuntoVenditaResponseDTO | null>;
  deleteDispositivo(id: string): Promise<boolean>;
  getDispositivoByToken(token: string): Promise<DispositivoPuntoVenditaResponseDTO | null>;
  deviceHeartbeat(token: string, metadata?: DispositivoMetadata): Promise<boolean>;
  regenerateDeviceToken(id: string): Promise<string | null>;


  // Business Operations
  getPuntiVenditaByGDOId(gdoId: string): Promise<PuntoVenditaResponseDTO[]>;
  getPuntiVenditaByAreaId(areaId: string): Promise<PuntoVenditaResponseDTO[]>;
  getPuntiVenditaByRegione(regione: string): Promise<PuntoVenditaResponseDTO[]>;
  getPuntiVenditaByProvincia(provincia: string): Promise<PuntoVenditaResponseDTO[]>;
  getPuntiVenditaByCitta(citta: string): Promise<PuntoVenditaResponseDTO[]>;
  searchPuntiVendita(query: string): Promise<PuntoVenditaResponseDTO[]>;
  getPuntiVenditaByFilters(filters: {
    gdoId?: string;
    areaId?: string;
    canaleId?: string;
    regione?: string;
    provincia?: string;
    citta?: string;
  }): Promise<PuntoVenditaResponseDTO[]>;
  getAllPuntiVenditaFromIdGDO(idGDO: string): Promise<PuntoVenditaResponseDTO[]>;
  getPuntiVenditaForPlugin(idGdo: string | undefined, idArea: string, idCanale: string): Promise<PuntoVenditaResponseDTO[]>;
  checkPuntiVenditaForPlugin(idGdo: string | undefined, idArea: string, idCanale: string, items: PuntoVenditaTextInput[]): Promise<{
    results: Array<{
      input: PuntoVenditaTextInput;
      stato: 'present' | 'missing' | 'possibleDuplicate';
      puntoVendita?: PuntoVenditaResponseDTO;
    }>;
    presenti: Array<{ input: PuntoVenditaTextInput; puntoVendita: PuntoVenditaResponseDTO }>;
    mancanti: PuntoVenditaTextInput[];
    possibiliDuplicati: Array<{ input: PuntoVenditaTextInput; puntoVendita: PuntoVenditaResponseDTO }>;
  }>;

  // Paginated Operations
  getAllPuntiVenditaPaginated(params: {
    idGDO: string;
    page?: number;
    pageSize?: number;
    search?: string;
    sortBy?: 'nome' | 'citta' | 'cap' | 'createdat';
    sortDirection?: 'asc' | 'desc';
    hasCoordinate?: boolean;
    idCombinazioneCanaleArea?: string;
  }): Promise<PuntiVenditaPaginatedResponseDTO>;

  getVolantiniAttivi(idPv: string): Promise<VolantinoAttivoDTO[]>;

  /** I volantini della combinazione del PV nelle promo degli stati indicati e, se c'e', nell'intervallo. */
  getVolantini(idPv: string, opzioni: OpzioniVolantiniPuntoVendita): Promise<VolantinoAttivoDTO[]>;

}
