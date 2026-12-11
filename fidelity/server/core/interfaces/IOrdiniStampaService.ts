import { Request } from 'express';
import { STATO_ORDINI_STAMPA } from '../../../lib/enums';
import { MergedGroupFile, OrdiniDiStampaAttributes, VirtualDirectory } from '../../../lib/types';
import { ContrattoTipografiaResponseDTO, type OrdiniDiStampaResponseDTO, type PromoResponseDTO } from '../dto';
import type { AvvioRaggruppamento, GroupingJobState, PrenotazioneInvio } from '../services/OrdiniStampaService';

export interface IOrdiniStampaService {
    creaOrdineStampa(data: {
        idPromo: string;
    }): Promise<OrdiniDiStampaAttributes>;
    getOrdineById(id: string): Promise<OrdiniDiStampaAttributes>;
    updateStatoOrdineStampa(id: string, stato: STATO_ORDINI_STAMPA): Promise<OrdiniDiStampaAttributes>;

    deleteOrdineStampa(id: string): Promise<boolean>;

    getAllOrdiniDiStampaInCorso(): Promise<OrdiniDiStampaResponseDTO[]>;
    /** Blocca l'ordine in IN_INVIO; il blocco restituito va passato a processFTPPopOlimpo. */
    prenotaInvio(idOrdineDiStampa: string): Promise<PrenotazioneInvio>;
    processFTPPopOlimpo(params: {
        req: Request;
        idOrdineDiStampa: string;
        kitIds: Record<string, boolean>;
        socketId: string;
        statoPrecedente: STATO_ORDINI_STAMPA;
        bloccoInvio: Date;
    }): Promise<void>;
    getAllOrdiniDiStampaFiniti(): Promise<(OrdiniDiStampaResponseDTO & { nomePromo: string })[]>;
    creaOrdineDiStampa(data: OrdiniDiStampaAttributes): Promise<{ ordine: OrdiniDiStampaAttributes; creato: boolean }>;
    getPromoDaIdStampa(id: string): Promise<PromoResponseDTO & { nomeTipografia: string | null }>;
    getContrattoTipografia(): Promise<ContrattoTipografiaResponseDTO>;
    getContrattoDellaPromo(idPromo: string): Promise<ContrattoTipografiaResponseDTO>;

    getFileFromOlimpo(id: string): Promise<Buffer>;
    getOrdineDiStampaById(idOrdineDiStampa: string): Promise<any>;
    getOrdiniInviiByOrdineStampa(idOrdineDiStampa: string): Promise<any>;
    getExcelReportBuffer(idInvio: string): Promise<Buffer | null>;
    /** Avvia il raggruppamento, uno per ordine fra tutti i worker; se c'e gia restituisce il suo socketId. */
    groupFilesByEquality(params: {
        req: Request;
        idOrdineDiStampa: string;
        socketId: string;
    }): Promise<AvvioRaggruppamento>;
    getGroupingStatus(idOrdineDiStampa: string): Promise<GroupingJobState | null>;
    getVirtualDirectories(params: {
        req: Request;
        idOrdineDiStampa: string;
    }): Promise<VirtualDirectory[]>;
    mergeGroupFiles(params: {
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
    }): Promise<any>;
    getMergedFilesByOrdine(idOrdineDiStampa: string): Promise<MergedGroupFile[]>;
    deleteMergedGroup(params: {
        idOrdineDiStampa: string;
        mergedFileId: string;
    }): Promise<boolean>;
}
