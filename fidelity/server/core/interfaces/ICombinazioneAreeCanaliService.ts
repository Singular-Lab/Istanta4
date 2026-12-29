
import { CombinazioneCanaleAreaResponseDTO } from '../dto';

export interface ICombinazioneAreeCanaliService {
  getAllCombinazioniForGDO(idGDO: string): Promise<CombinazioneCanaleAreaResponseDTO[]>;
  /** La GDO di una combinazione esistente, null se la combinazione non c'e'. */
  getGdoDellaCombinazione(guidID: string): Promise<string | null>;
  createCombinazione(data: {
    guidID: string,
    guidIDCanale: string,
    guidIDArea: string,
    enabled: boolean,
    idGDO: string
  }): Promise<CombinazioneCanaleAreaResponseDTO>;

  getAllCombinazioniForGDOReworked(idGDO: string): Promise<{
    id: string;
    sigla_combinazione: string;
    stato_combinazione: string;
    id_canale: string;
    id_area?: string;
    nome_canale?: string;
    nome_area?: string;
    codice_canale?: string;
    codice_area?: string;
  }[]>;
  deleteCombinazione(guidID: string): Promise<boolean>;

  // Materialized View Operations
}
