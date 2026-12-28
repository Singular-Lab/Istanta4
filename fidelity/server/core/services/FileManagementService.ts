import archiver from 'archiver';
import dayjs from 'dayjs';
import { Request as ExpressRequest } from 'express';
import fs from 'fs';
import crypto from 'node:crypto';
import path from 'path';
import { Op } from 'sequelize';
import stream, { Readable, type Writable } from 'stream';
import unzipper from 'unzipper';
import { log } from '../logger';
import { v4 as uuidv4 } from 'uuid';
import { CATEGORIA_ATTIVITA, eExportCorreggo, EVENTI_WEBHOOK, EXPORT_DI_SISTEMA, HttpStatusCode, STATO_LAVORAZIONE_KIT_RUNTIME, STATO_LOG_FILE, STATO_PROMO, TIPO_ATTIVITA, TIPO_KIT_DESIGN } from '../../../lib/enums';
import { AppError, ApplicationError, BadRequestError, BusinessError, DatabaseError, DomainError, ErrorCodes, ExternalApiError, NotFoundError, wrapApiError, wrapAppError, wrapDatabaseError, wrapExternalError, wrapNotFoundError } from '../../../lib/errors';
import { destinatariPropagazione, MESSAGGIO_PILOTA_CAMBIATO, pilotaCambiato, propagazioneDa, riscriviMetaCorreggo } from '../../../lib/areeCanali/maschera';
import {
  FileItemKit,
  FileItemKitLog,
  FotoGruppoReferenze,
  ReferenzeIstanta
} from '../../../lib/types';
import config from '../config';
import { inviaFormDataAOlimpo, motivoFileNonScaricato, scaricaMaterialePdf } from '../http/olimpo';
import { urlOlimpo } from '../utils/urlOlimpo';
import type { TipiDiExportResponseDTO } from '../dto';
import { IAreaService } from '../interfaces/IAreaService';
import { ICanaleService } from '../interfaces/ICanaleService';
import type { IConfigService } from '../interfaces/IConfigService';
import { EsitoZipOlimpo, IFileManagementService, VoceZipOlimpo } from '../interfaces/IFileManagementService';
import type { IKitRuntimeService } from '../interfaces/IKitRuntimeService';
import type { ITipoExportService } from '../interfaces/ITipoExportService';
import type { IWebhookService } from '../interfaces/IWebhookService';
import { trovaConfigInstallazione } from './configPerGdo';
import { Area } from '../models/aree';
import { Canale } from '../models/canali';
import { FilesRuntime } from '../models/files_runtime';
import { FilesRuntimeLog, type FilesRuntimeLogAttributes } from '../models/files_runtime_log';
import { Promo } from '../models/promo';
import { Referenze } from '../models/referenze';
import { ReferenzeGruppo } from '../models/referenze_gruppo';
import { RuntimeKit, type RuntimeKitAttributes } from '../models/runtime_kit';
import { TipiDiExport } from '../models/tipi_di_export';
import type { IPromoRepository } from '../repositories/PromoRepository';
import { normalizePromoModel } from '../utils/PromoModelUtils';
import { ServerUtils } from '../utils/ServerUtils';
import { verificaRisposta } from '../utils/rispostaServizi';
import { TraduttoreReferenze } from '../utils/Translator';
import { sostituisciReferenzeKit } from './ReferenzeService';
import { kitMascheraPerId, vociAnagrafica, type KitMascheraConFigli } from './kitMaschera';

/** Download da Olimpo contemporanei per uno ZIP: senza limite un kit grande li apriva tutti insieme. */
export const DOWNLOAD_ZIP_IN_PARALLELO = 4;
/** Voce dello ZIP che elenca i file non scaricati. */
export const FILE_MANCANTI_ZIP = 'FILE_MANCANTI.txt';

/** Esegue `lavoro` su tutti gli elementi, al piu' `limite` alla volta. */
async function eseguiConLimite<T>(elementi: T[], limite: number, lavoro: (elemento: T) => Promise<void>): Promise<void> {
  let prossimo = 0;
  const esecutore = async () => {
    while (prossimo < elementi.length) {
      await lavoro(elementi[prossimo++]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, elementi.length) }, esecutore));
}

function testoFileMancanti(mancanti: Array<{ nome: string; motivo: string }>): string {
  return [
    'Questi file non sono stati inclusi nell\'archivio:',
    '',
    ...mancanti.map(({ nome, motivo }) => `- ${nome}: ${motivo}`),
    '',
  ].join('\r\n');
}

// Lo ZIP degli scarti arriva dal client e si decomprime in memoria: limiti contro gli zip bomb
const MAX_ENTRY_ZIP = 500;
const MAX_BYTE_ENTRY_ZIP = 50 * 1024 * 1024;
const MAX_BYTE_TOTALI_ZIP = 200 * 1024 * 1024;

/** Volantino della pagina Volantini e del visualizzatore WebPliant: un kit con i suoi PDF. */
interface VolantinoPdfKit {
  idCanale: string;
  idKit: string;
  idArea: string;
  nomeCanale: string;
  nomeArea: string;
  files_field: Array<{
    nome_file: string;
    id_olimpo_cloud: string;
    tipo_export: string;
    codice_tipiexport: string;
    idPromo: string;
    url: string;
    url_download: string;
  }>;
}

interface MatchedFile {
  originalFile: FileItemKit;
  newFile: {
    name: string;
    content: string; // base64
    type: string;
  }
}

/**
 * Il meta del materiale verso Olimpo (JsonMeta) e' un oggetto, come negli altri flussi. Da un form
 * multipart arriva come stringa JSON: si converte qui. Assente o vuoto vale {}; una stringa che non
 * e' JSON, o un JSON che non e' un oggetto, e' una richiesta da correggere (400) e non va a Olimpo.
 */
export function leggiMetaMateriale(meta: unknown): Record<string, unknown> {
  if (meta === undefined || meta === null || meta === '') return {};
  let valore: unknown = meta;
  if (typeof meta === 'string') {
    try {
      valore = JSON.parse(meta);
    } catch {
      throw new BadRequestError({ message: 'Il campo meta non e\' un JSON valido', details: { campo: 'meta' } });
    }
  }
  if (typeof valore !== 'object' || valore === null || Array.isArray(valore)) {
    throw new BadRequestError({ message: 'Il campo meta deve essere un oggetto JSON', details: { campo: 'meta' } });
  }
  return valore as Record<string, unknown>;
}

export class FileManagementService implements IFileManagementService {
  constructor(
    private readonly kitRuntimeService: IKitRuntimeService,
    private readonly tipoExportService: ITipoExportService,
    private readonly configService: IConfigService,
    private readonly areeService: IAreaService,
    private readonly canaliService: ICanaleService,
    private readonly webhookService: IWebhookService,
    private readonly promoRepository: IPromoRepository
  ) { }




  // ── Download ────────────────────────────────────────────────────────

  async downloadFilesAsZip(files: FileItemKit[]): Promise<Buffer> {
    return this.creaZipDaOlimpo(files.map(file => ({ file, nome: file.nome })));
  }

  async downloadPromoFilesAsZip(files: FileItemKit[], promoName: string): Promise<Buffer> {
    const filesByKit: { [kitName: string]: FileItemKit[] } = {};
    files.forEach(file => {
      const kitName = file.nome_kit || 'Kit Senza Nome';
      if (!filesByKit[kitName]) {
        filesByKit[kitName] = [];
      }
      filesByKit[kitName].push(file);
    });

    // Una cartella per kit; il nome del file perde il suffisso della lavorazione
    const voci = Object.entries(filesByKit).flatMap(([kitName, kitFiles]) => {
      const folderName = kitName.replace(/[<>:"/\\|?*]/g, '_');
      return kitFiles.map(file => ({ file, nome: `${folderName}/${file.nome.split(' (Lavorazione:')[0]}` }));
    });
    log.info('ZIP della promo', { promo: promoName, file: files.length, kit: Object.keys(filesByKit).length });
    return this.creaZipDaOlimpo(voci);
  }

  /** ZIP dei PDF di Olimpo in memoria, per chi risponde con un Buffer. */
  private async creaZipDaOlimpo(voci: VoceZipOlimpo[]): Promise<Buffer> {
    const parti: Buffer[] = [];
    const uscita = new stream.PassThrough();
    uscita.on('data', (parte: Buffer) => parti.push(parte));
    const letto = new Promise<void>((resolve) => uscita.on('end', () => resolve()));
    await this.scriviZipDaOlimpo(voci, uscita);
    await letto;
    return Buffer.concat(parti);
  }

  /**
   * Scrive in `destinazione` (un Buffer in memoria, la risposta HTTP...) lo ZIP dei PDF di Olimpo.
   * Al piu' DOWNLOAD_ZIP_IN_PARALLELO download alla volta, e ogni esecutore aspetta che il suo
   * file sia scritto nell'archivio prima di scaricarne un altro: in memoria restano pochi file.
   * I file che non arrivano non spariscono in silenzio: li elenca FILE_MANCANTI_ZIP.
   * Si risolve quando la destinazione ha ricevuto tutto l'archivio. Se l'archivio o la
   * destinazione si rompono (per esempio il browser chiude la connessione) i download che restano
   * non partono, l'archivio si interrompe senza chiudere la destinazione e la promessa viene
   * rifiutata: chi l'ha aperta decide come chiuderla.
   */
  async scriviZipDaOlimpo(voci: VoceZipOlimpo[], destinazione: Writable): Promise<EsitoZipOlimpo> {
    const archive = archiver('zip', {
      zlib: { level: 9 }
    });
    let fallito = false;
    const inAttesaDiScrittura = new Set<() => void>();
    const completato = new Promise<void>((resolve, reject) => {
      archive.on('error', reject);
      destinazione.on('error', reject);
      destinazione.on('finish', () => resolve());
      // Dopo 'finish' non cambia niente; prima vuol dire che la destinazione e' stata chiusa
      destinazione.on('close', () => reject(new Error('Destinazione dello ZIP chiusa prima della fine dell\'archivio')));
      archive.pipe(destinazione);
    });
    // Archivio o destinazione rotti: i download che restano non partono piu', chi aspetta la
    // scrittura della propria voce si sblocca e l'archivio si ferma senza chiudere la destinazione
    completato.catch(() => {
      fallito = true;
      for (const sblocca of inAttesaDiScrittura) sblocca();
      inAttesaDiScrittura.clear();
      archive.unpipe(destinazione);
      archive.abort();
    });

    // archiver chiama la callback della voce quando l'ha scritta (o non ha potuto farlo)
    const aggiungi = (contenuto: Buffer | string, nome: string) => new Promise<void>((resolve) => {
      if (fallito) {
        resolve();
        return;
      }
      const scritta = () => {
        inAttesaDiScrittura.delete(scritta);
        resolve();
      };
      inAttesaDiScrittura.add(scritta);
      const voce: archiver.EntryData & { callback: () => void } = { name: nome, callback: scritta };
      archive.append(contenuto, voce);
    });

    const mancanti: Array<{ nome: string; motivo: string }> = [];
    await eseguiConLimite(voci, DOWNLOAD_ZIP_IN_PARALLELO, async ({ file, nome }) => {
      if (fallito) return;
      if (!file.id_olimpo_cloud) {
        mancanti.push({ nome, motivo: 'file non presente su Olimpo' });
        log.warn('File senza id Olimpo escluso dallo ZIP', { nome });
        return;
      }
      let contenuto: Buffer;
      try {
        contenuto = await scaricaMaterialePdf(file.id_olimpo_cloud);
      } catch (error) {
        const motivo = motivoFileNonScaricato(error);
        mancanti.push({ nome, motivo });
        log.warn('File non scaricato da Olimpo, escluso dallo ZIP', { nome, idOlimpo: file.id_olimpo_cloud, motivo, errore: (error as Error)?.message });
        return;
      }
      await aggiungi(contenuto, nome);
    });

    if (mancanti.length > 0 && !fallito) {
      await aggiungi(testoFileMancanti(mancanti), FILE_MANCANTI_ZIP);
    }
    // L'esito arriva da completato: fine della destinazione, o 'error' dell'archivio o della destinazione
    if (!fallito) archive.finalize().catch(() => undefined);
    await completato;
    log.info('ZIP creato', { file: voci.length, mancanti: mancanti.length });
    return { file: voci.length - mancanti.length, mancanti: mancanti.length };
  }

  public async processRejectedZip(zipBuffer: Buffer, rejectedFiles: FileItemKit[]): Promise<MatchedFile[]> {
    const bufferStream = Readable.from(zipBuffer);
    const matchedFiles: MatchedFile[] = [];
    const nomiElaborati = new Set<string>();
    let numeroEntry = 0;
    let byteTotali = 0;

    //@ts-ignore
    const unzipped = bufferStream.pipe(unzipper.Parse({ forceStream: true }));
    //@ts-ignore
    for await (const entry of unzipped) {
      if (++numeroEntry > MAX_ENTRY_ZIP) {
        throw new BadRequestError({ message: `Lo ZIP contiene più di ${MAX_ENTRY_ZIP} file.` });
      }
      const filePath = entry.path;
      const fileName = path.basename(filePath);

      // Uno stesso nome ripetuto nello ZIP (es. in cartelle diverse) si elabora una volta sola
      const originalFile = nomiElaborati.has(fileName) ? undefined : rejectedFiles.find(rf => rf.nome === fileName);

      if (originalFile) {
        nomiElaborati.add(fileName);
        const chunks: Buffer[] = [];
        let byteEntry = 0;
        // Le dimensioni dichiarate nello ZIP non sono affidabili: si contano i byte letti
        for await (const chunk of entry) {
          byteEntry += chunk.length;
          byteTotali += chunk.length;
          if (byteEntry > MAX_BYTE_ENTRY_ZIP) {
            throw new BadRequestError({ message: `Il file ${fileName} nello ZIP supera i ${MAX_BYTE_ENTRY_ZIP / 1024 / 1024} MB.` });
          }
          if (byteTotali > MAX_BYTE_TOTALI_ZIP) {
            throw new BadRequestError({ message: `Il contenuto dello ZIP supera i ${MAX_BYTE_TOTALI_ZIP / 1024 / 1024} MB.` });
          }
          chunks.push(chunk);
        }
        const fileContent = Buffer.concat(chunks);

        matchedFiles.push({
          originalFile,
          newFile: {
            name: fileName,
            content: fileContent.toString('base64'),
            type: 'application/pdf',
          }
        });
      } else {
        entry.autodrain();
      }
    }

    return matchedFiles;
  }


  // ── Retrieval ───────────────────────────────────────────────────────

  async getAllFiles(id: string): Promise<any> {
    try {
      const kit = await this.kitRuntimeService.getKitRuntimeById(id);
      const files = await this.kitRuntimeService.getFilesRuntimeByIdKitRuntime(id);

      if (!kit) {
        throw wrapNotFoundError(new Error("Kit non trovato"), {
          message: "Kit non trovato",
          entityType: "KitRuntime",
          entityId: id
        });
      }

      if (!files) {
        throw wrapNotFoundError(new Error("Kit senza file"), {
          message: "Kit senza file",
          entityType: "KitRuntime",
          entityId: id
        });
      }

      const filesArray = await Promise.all(files.map(async (f: FileItemKit) => {
        return {
          id: f.id_olimpo_cloud ?? '',
          nome: f.nome,
          url: urlOlimpo('/materiali/getThumbnailMaterialePdfs', { id: f.id_olimpo_cloud }),
          url_download: urlOlimpo('/materiali/getMaterialePDF', { id: f.id_olimpo_cloud }),
          id_olimpo_cloud: f.id_olimpo_cloud,
          direttive: f.direttive,
          nome_originale: f.nome_originale,
          isOptional: f.isOptional,
          tipo_export: f.tipo_export
        };
      }));

      return {
        titolo: kit.titolo,
        files: filesArray
      };
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il recupero dei file"), {
        message: "Errore durante il recupero dei file",
        operation: 'get',
        entity: 'KitRuntime',
        details: { error }
      });
    }
  }

  async getAllFilesDocumentale(page: number = 0, pageSize: number = 0, filters: {
    idArea?: string;
    idCanale?: string;
    idTipoExport?: string;
    idFormato?: string;
    idPuntoVendita?: string;
    idLavorazione?: string;
    idCombinazione?: string;
    nome?: string;
  }, metadataFilter?: { field: string; value: string }): Promise<any> {
    try {
      let allKit = await this.kitRuntimeService.getAllCombinazioniRuntimeFilters({
        idArea: filters.idArea,
        idCanale: filters.idCanale,
        idTipoExport: filters.idTipoExport,
        idFormato: filters.idFormato,
        idPv: filters.idPuntoVendita,
        idLavorazione: filters.idLavorazione,
        idCombinazione: filters.idCombinazione,
        nome: filters.nome
      });
      const correggoTipoExport = (await this.tipoExportService.getAllTipiExport()).find((t) => eExportCorreggo(t.nome));
      allKit = allKit.filter((kit) => kit.tipo === TIPO_KIT_DESIGN.AUTOMATICO);

      const configApp = await trovaConfigInstallazione({ raw: true });
      const data_fields_files = configApp?.webpliant?.data_fields_files || [];

      const promoMap = new Map<string, { id: string; nome: string; validita_dal: any; validita_al: any; stato: string; kits: { id: string; nome: string; files: any[] }[] }>();

      for (const kit of allKit) {
        const kitId = (kit as any).id ?? (kit as any).guidId;
        let files = await this.kitRuntimeService.getFilesRuntimeByIdKitRuntimeFilters({
          id_runtime: kitId,
        });

        if (correggoTipoExport) {
          files = files.filter((f) => f.tipo_export !== correggoTipoExport.id);
        }

        let mappedFiles = files.map((f: FileItemKit) => ({
          id: f.id_olimpo_cloud ?? '',
          nome: f.nome,
          nome_originale: f.nome_originale,
          url: urlOlimpo('/materiali/getThumbnailMaterialePdfs', { id: f.id_olimpo_cloud }),
          url_download: urlOlimpo('/materiali/getMaterialePDF', { id: f.id_olimpo_cloud }),
          id_olimpo_cloud: f.id_olimpo_cloud,
          direttive: f.direttive,
          isOptional: f.isOptional,
          tipo_export: f.tipo_export,
          tipo_export_codice: f.tipo_export_codice,
          meta_olimpo_cloud: f.meta_olimpo_cloud,
          pages: f.pages
        }));

        // Filtro metadata
        if (metadataFilter?.field && metadataFilter?.value) {
          const searchValue = metadataFilter.value.toLowerCase();
          mappedFiles = mappedFiles.filter((file) => {
            if (!file.meta_olimpo_cloud) return false;
            const meta = file.meta_olimpo_cloud as Record<string, any>;
            const parts = metadataFilter.field.split('.');
            let fieldValue: any = meta;
            for (const part of parts) {
              if (fieldValue == null || typeof fieldValue !== 'object') return false;
              fieldValue = fieldValue[part];
            }
            if (fieldValue && typeof fieldValue === 'object' && fieldValue.content !== undefined) {
              fieldValue = fieldValue.content;
            }
            if (typeof fieldValue !== 'string') return false;
            return fieldValue.toLowerCase().includes(searchValue);
          });
        }

        // Filtro nome
        if (filters.nome) {
          const searchTerm = filters.nome.toLowerCase();
          mappedFiles = mappedFiles.filter((file) =>
            file.nome.toLowerCase().includes(searchTerm) ||
            (data_fields_files?.some((field: string) =>
              (file.meta_olimpo_cloud?.[field]?.toLowerCase() || '').includes(searchTerm)
            ) ?? false)
          );
        }

        if (mappedFiles.length === 0) continue;

        const promoId = (kit as any).id_promo ?? (kit as any).idPromo;
        if (!promoMap.has(promoId)) {
          try {
            const promoInfo = await this.getPromoInfo(promoId);
            promoMap.set(promoId, {
              id: promoId,
              nome: promoInfo.nome,
              validita_dal: promoInfo.validita_dal,
              validita_al: promoInfo.validita_al,
              stato: promoInfo.stato,
              kits: []
            });
          } catch {
            promoMap.set(promoId, {
              id: promoId,
              nome: '',
              validita_dal: '',
              validita_al: '',
              stato: '',
              kits: []
            });
          }
        }

        promoMap.get(promoId)!.kits.push({
          id: kitId,
          nome: kit.titolo,
          files: mappedFiles
        });
      }

      const promos = Array.from(promoMap.values());
      const totalFiles = promos.reduce((acc, p) => acc + p.kits.reduce((a, k) => a + k.files.length, 0), 0);

      return {
        totalItems: totalFiles,
        totalPages: pageSize > 0 ? Math.ceil(totalFiles / pageSize) : 1,
        currentPage: page,
        pageSize: pageSize > 0 ? pageSize : totalFiles,
        promos
      };
    } catch (error: any) {
      throw wrapDatabaseError(new Error(`Errore durante il recupero dei file documentale ${error.message}`), {
        message: `Errore durante il recupero dei file documentale ${error.message}`,
        operation: 'get',
        entity: 'KitRuntime',
        details: { error }
      });
    }
  }

  //ALERT: questa funzione è identica a getAllFilesDocumentale ma filtra per kit MANUALI
  async getAllContenutiDigitali(page: number = 0, pageSize: number = 0, filters: {
    idArea?: string;
    idCanale?: string;
    idTipoExport?: string;
    idFormato?: string;
    idPuntoVendita?: string;
    idLavorazione?: string;
    idCombinazione?: string;
    nome?: string;
  }, metadataFilter?: { field: string; value: string }): Promise<any> {
    try {
      // Il nome non restringe i kit: con il titolo del kit in AND i file cercati per nome non si trovavano
      let allKit = await this.kitRuntimeService.getAllCombinazioniRuntimeFilters({
        idArea: filters.idArea,
        idCanale: filters.idCanale,
        idTipoExport: filters.idTipoExport,
        idFormato: filters.idFormato,
        idPv: filters.idPuntoVendita,
        idLavorazione: filters.idLavorazione,
        idCombinazione: filters.idCombinazione,
      });
      const correggoTipoExport = (await this.tipoExportService.getAllTipiExport()).find((t) => eExportCorreggo(t.nome));
      allKit = allKit.filter((kit) => kit.tipo === TIPO_KIT_DESIGN.MANUALE);

      const configApp = await trovaConfigInstallazione({ raw: true });
      const data_fields_files = configApp?.webpliant?.data_fields_files || [];

      const promoMap = new Map<string, { id: string; nome: string; validita_dal: any; validita_al: any; stato: string; kits: { id: string; nome: string; files: any[] }[] }>();

      for (const kit of allKit) {
        const kitId = (kit as any).id ?? (kit as any).guidId;
        let files = await this.kitRuntimeService.getFilesRuntimeByIdKitRuntimeFilters({
          id_runtime: kitId,
        });

        if (correggoTipoExport) {
          files = files.filter((f) => f.tipo_export !== correggoTipoExport.id);
        }

        let mappedFiles = files.map((f: FileItemKit) => ({
          id: f.id_olimpo_cloud ?? '',
          nome: f.nome,
          nome_originale: f.nome_originale,
          url: urlOlimpo('/materiali/getThumbnailMaterialePdfs', { id: f.id_olimpo_cloud }),
          url_download: urlOlimpo('/materiali/getMaterialePDF', { id: f.id_olimpo_cloud }),
          id_olimpo_cloud: f.id_olimpo_cloud,
          direttive: f.direttive,
          pages: f.pages,
          isOptional: f.isOptional,
          tipo_export: f.tipo_export,
          tipo_export_codice: f.tipo_export_codice,
          meta_olimpo_cloud: f.meta_olimpo_cloud,
        }));

        // Filtro metadata
        if (metadataFilter?.field && metadataFilter?.value) {
          const searchValue = metadataFilter.value.toLowerCase();
          mappedFiles = mappedFiles.filter((file) => {
            if (!file.meta_olimpo_cloud) return false;
            const meta = file.meta_olimpo_cloud as Record<string, any>;
            const parts = metadataFilter.field.split('.');
            let fieldValue: any = meta;
            for (const part of parts) {
              if (fieldValue == null || typeof fieldValue !== 'object') return false;
              fieldValue = fieldValue[part];
            }
            if (fieldValue && typeof fieldValue === 'object' && fieldValue.content !== undefined) {
              fieldValue = fieldValue.content;
            }
            if (typeof fieldValue !== 'string') return false;
            return fieldValue.toLowerCase().includes(searchValue);
          });
        }

        // Filtro nome: il file corrisponde per nome, per i campi meta configurati o per il titolo del suo kit
        if (filters.nome) {
          const searchTerm = filters.nome.toLowerCase();
          const contiene = (valore: unknown) => {
            const testo = typeof valore === 'string' ? valore : (valore as { content?: unknown } | null | undefined)?.content;
            return typeof testo === 'string' && testo.toLowerCase().includes(searchTerm);
          };
          if (!contiene(kit.titolo)) {
            mappedFiles = mappedFiles.filter((file) =>
              contiene(file.nome) ||
              (data_fields_files?.some((field: string) => contiene(file.meta_olimpo_cloud?.[field])) ?? false)
            );
          }
        }

        if (mappedFiles.length === 0) continue;

        const promoId = (kit as any).id_promo ?? (kit as any).idPromo;
        if (!promoMap.has(promoId)) {
          try {
            const promoInfo = await this.getPromoInfo(promoId);
            promoMap.set(promoId, {
              id: promoId,
              nome: promoInfo.nome,
              validita_dal: promoInfo.validita_dal,
              validita_al: promoInfo.validita_al,
              stato: promoInfo.stato,
              kits: []
            });
          } catch {
            promoMap.set(promoId, {
              id: promoId,
              nome: '',
              validita_dal: '',
              validita_al: '',
              stato: '',
              kits: []
            });
          }
        }

        promoMap.get(promoId)!.kits.push({
          id: kitId,
          nome: kit.titolo,
          files: mappedFiles
        });
      }

      const promos = Array.from(promoMap.values());
      const totalFiles = promos.reduce((acc, p) => acc + p.kits.reduce((a, k) => a + k.files.length, 0), 0);

      return {
        totalItems: totalFiles,
        totalPages: pageSize > 0 ? Math.ceil(totalFiles / pageSize) : 1,
        currentPage: page,
        pageSize: pageSize > 0 ? pageSize : totalFiles,
        promos
      };
    } catch (error: any) {
      throw wrapDatabaseError(new Error(`Errore durante il recupero dei contenuti digitali ${error.message}`), {
        message: `Errore durante il recupero dei contenuti digitali ${error.message}`,
        operation: 'get',
        entity: 'KitRuntime',
        details: { error }
      });
    }
  }

  async getProprietaMetaFilesRuntime(idKitRuntime: string): Promise<string[]> {
    try {
      const resultCreazioneCombinazioneDesign = await FilesRuntime.findAll({
        where: { id_runtime: idKitRuntime },
        raw: true
      }) as unknown as FileItemKit[];
      const metaProprieta: string[] = [];
      await Promise.all(resultCreazioneCombinazioneDesign.map(async (item) => {
        Object.keys(item?.meta_olimpo_cloud ?? {}).forEach((key) => {
          if (!metaProprieta.includes(key)) {
            metaProprieta.push(key);
          }
        });
      }));
      return metaProprieta;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il recupero delle proprietà meta dei file runtime"), {
        message: "Errore durante il recupero delle proprietà meta dei file runtime",
        operation: 'get',
        entity: 'FilesRuntime',
        details: { error }
      });
    }
  }

  async getAllCombinazioniRuntimePDFWebPliant(idArea: string, idCanale: string, idsKitDesign: string[], idsTipiDiExport: string[]): Promise<VolantinoPdfKit[]> {
    try {
      if (!idsTipiDiExport || idsTipiDiExport.length === 0) {
        return [];
      }
      const whereClause: any = {
        id_area: idArea,
        id_canale: idCanale,
        // Il visualizzatore WebPliant mostra solo volantini pubblicati
        stato_lavorazione: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO,
      };

      if (idsKitDesign && idsKitDesign.length > 0) {
        whereClause.id_design = { [Op.in]: idsKitDesign };
      }

      const [combinazioni, tipiExport] = await Promise.all([
        RuntimeKit.findAll({ where: whereClause, raw: true }),
        TipiDiExport.findAll({ where: { id_tipiexport: { [Op.in]: idsTipiDiExport } }, raw: true }),
      ]);

      // Solo i kit che prevedono almeno uno dei tipi di export richiesti
      const filteredCombinazioni = combinazioni.filter((c) =>
        (c.tipi_di_export_in_kit || []).some((tipo) => idsTipiDiExport.includes(tipo.tipo_di_export_guid_id))
      );

      return await this.componiVolantiniPdf(filteredCombinazioni, tipiExport);
    } catch (error) {
      throw new DatabaseError({
        message: "Errore durante il recupero delle combinazioni runtime PDF per WebPliant",
        operation: 'get',
        entity: 'KitRunTime',
        cause: error instanceof Error ? error : undefined
      });
    }
  }

  /**
   * Un elemento per kit, con i suoi file dei tipi di export indicati. Esclude i kit di promo
   * eliminate e quelli senza file; promo, file, aree e canali si leggono in blocco, non per kit.
   */
  private async componiVolantiniPdf(
    kits: Array<Pick<RuntimeKitAttributes, 'id' | 'id_area' | 'id_canale' | 'id_promo'>>,
    tipiExport: Array<{ id_tipiexport: string; codice_tipiexport: string }>
  ): Promise<VolantinoPdfKit[]> {
    if (kits.length === 0 || tipiExport.length === 0) {
      return [];
    }

    // Una promo eliminata (o cancellata del tutto) non ha piu' volantini da mostrare
    const idsPromo = [...new Set(kits.map(k => k.id_promo).filter(Boolean))];
    if (idsPromo.length === 0) {
      return [];
    }
    const promoAttive = await Promo.findAll({
      where: { id_promo: { [Op.in]: idsPromo }, stato: { [Op.ne]: STATO_PROMO.ELIMINATA } },
      attributes: ['id_promo'],
      raw: true
    });
    const idsPromoAttive = new Set(promoAttive.map(p => p.id_promo));
    const kitVisibili = kits.filter(k => idsPromoAttive.has(k.id_promo));
    if (kitVisibili.length === 0) {
      return [];
    }

    const codicePerTipo = new Map(tipiExport.map(t => [t.id_tipiexport, t.codice_tipiexport]));
    const [files, aree, canali] = await Promise.all([
      FilesRuntime.findAll({
        where: {
          id_runtime: { [Op.in]: kitVisibili.map(k => k.id) },
          tipo_export: { [Op.in]: [...codicePerTipo.keys()] }
        },
        raw: true
      }),
      Area.findAll({ where: { id_aree: { [Op.in]: [...new Set(kitVisibili.map(k => k.id_area))] } }, raw: true }),
      Canale.findAll({ where: { id_canali: { [Op.in]: [...new Set(kitVisibili.map(k => k.id_canale))] } }, raw: true }),
    ]);

    const nomePerArea = new Map(aree.map(a => [a.id_aree, a.nome_aree]));
    const nomePerCanale = new Map(canali.map(c => [c.id_canali, c.nome_canali]));
    const filesPerKit = new Map<string, typeof files>();
    for (const file of files) {
      // Senza id Olimpo non c'e' un PDF da mostrare
      if (!file.id_runtime || !file.id_olimpo_cloud) continue;
      filesPerKit.set(file.id_runtime, [...(filesPerKit.get(file.id_runtime) ?? []), file]);
    }

    return kitVisibili.flatMap((kit): VolantinoPdfKit[] => {
      const filesKit = filesPerKit.get(kit.id) ?? [];
      if (filesKit.length === 0) {
        return [];
      }
      const nomeCanale = nomePerCanale.get(kit.id_canale);
      if (nomeCanale === undefined) {
        // Un canale cancellato esclude solo il suo kit, non svuota tutto l'elenco
        log.warn('Volantini PDF: canale del kit non trovato, kit escluso', { idKit: kit.id, idCanale: kit.id_canale });
        return [];
      }
      return [{
        idCanale: kit.id_canale,
        idKit: kit.id,
        idArea: kit.id_area,
        nomeCanale,
        nomeArea: nomePerArea.get(kit.id_area) ?? '',
        files_field: filesKit.map(file => ({
          nome_file: file.nome,
          id_olimpo_cloud: file.id_olimpo_cloud,
          tipo_export: file.tipo_export,
          codice_tipiexport: codicePerTipo.get(file.tipo_export) ?? '',
          idPromo: kit.id_promo,
          url: urlOlimpo('/materiali/getThumbnailMaterialePdfs', { id: file.id_olimpo_cloud }),
          url_download: urlOlimpo('/materiali/getMaterialePDF', { id: file.id_olimpo_cloud })
        }))
      }];
    });
  }

  async getContenutoDigitali(): Promise<any> {
    try {
      const oggettoArrayMisto: {
        fileRuntimeMateriali: FileItemKit[],
        fotoDiGruppo: FotoGruppoReferenze[],
      } = {
        fileRuntimeMateriali: [],
        fotoDiGruppo: []
      }

      const fileRuntimeMateriali = await FilesRuntime.findAll({
        where: { tipo_export: "DIG" },
        raw: true
      }) as unknown as FileItemKit[];
      const fotoDiGruppo = await ReferenzeGruppo.findAll({ raw: true }) as unknown as FotoGruppoReferenze[];

      oggettoArrayMisto.fileRuntimeMateriali = fileRuntimeMateriali;
      oggettoArrayMisto.fotoDiGruppo = fotoDiGruppo;

      return oggettoArrayMisto;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il recupero dei contenuti digitali"), {
        message: "Errore durante il recupero dei contenuti digitali",
        operation: 'get',
        entity: 'FileItemKit',
        details: { error }
      });
    }
  }

  // ── Upload ──────────────────────────────────────────────────────────

  async uploadMateriale(file: Express.Multer.File, data: any, req: ExpressRequest): Promise<any> {
    try {
      const { guidKitRuntime, tipoExport, nomeFile, meta } = data;
      // nomeFile arriva dal client ed e' solo il nome logico verso Olimpo e DB: su disco si legge
      // il temporaneo di multer (nome univoco), cosi due upload con lo stesso nome non si sovrascrivono.
      const fileResolve = path.basename(String(nomeFile));

      const file_extension = path.extname(file.originalname);
      const tipoDiExportModel = await this.tipoExportService.getTipoExportById(tipoExport);
      if (!tipoDiExportModel) {
        throw wrapNotFoundError(new Error("Tipo di export non trovato"), {
          message: "Tipo di export non trovato",
          entityType: "TipoExport",
          entityId: tipoExport
        });
      }

      const codiceExport = tipoDiExportModel.codice;

      if (file_extension === ".pdf" && codiceExport !== "WEB") {
        // Prima di contattare Olimpo: un meta non valido o un kit chiuso non devono lasciare un materiale orfano
        const metaMateriale = leggiMetaMateriale(meta);
        const kitRuntime = await this.kitRuntimeService.getKitRuntimeById(guidKitRuntime);
        if (!kitRuntime) {
          throw wrapNotFoundError(new Error("Kit runtime non trovato"), {
            message: "Kit runtime non trovato",
            entityType: "KitRuntime",
            entityId: guidKitRuntime
          });
        }
        if (kitRuntime.stato_lavorazione !== STATO_LAVORAZIONE_KIT_RUNTIME.IN_LAVORAZIONE) {
          // Regola di business, non un guasto: l'operatore deve leggere il motivo
          throw new ApplicationError({
            name: 'KitNonInLavorazioneError',
            code: 'KIT_RUNTIME_NON_IN_LAVORAZIONE',
            message: `Il kit non e' in lavorazione (stato: ${kitRuntime.stato_lavorazione}): non si possono caricare materiali`,
            httpStatus: HttpStatusCode.CONFLICT,
            details: { guidKitRuntime, stato: kitRuntime.stato_lavorazione },
          });
        }
        const formData = new FormData();
        const fileBuffer = await fs.promises.readFile(file.path);
        const fileBlob = new Blob([new Uint8Array(fileBuffer)], { type: 'application/pdf' });
        const hash = crypto.createHash('md5').update(fileBuffer).digest('hex');

        formData.append("file", fileBlob, fileResolve);
        formData.append("json_meta_materiale", JSON.stringify({
          Id: "",
          FileHash: hash,
          FileName: fileResolve,
          JsonMeta: metaMateriale
        }));

        // Tempo massimo degli upload: senza, un Olimpo bloccato tiene aperta la richiesta (e il temporaneo) all'infinito
        const result = await inviaFormDataAOlimpo<{
          esito: boolean,
          error: string,
          content: {
            id: string,
            file_name: string,
            json_meta: string
          }
        }>(
          '/materiali/uploadMateriale',
          formData,
          req.headers.authorization
        );

        if (!result.data.esito) {
          throw wrapApiError(new Error("Errore durante il caricamento del materiale"), {
            message: result.data.error,
            service: 'OLYMPUS',
            endpoint: '/materiali/uploadMateriale'
          });
        }
        const files = await this.kitRuntimeService.getFilesRuntimeByIdKitRuntime(guidKitRuntime);
        if (!files) {
          throw wrapNotFoundError(new Error("Kit non trovato"), {
            message: "Kit non trovato",
            entityType: "KitRuntime",
            entityId: guidKitRuntime
          });
        }

        const fileCercatoPerNome = files.find(f => f.nome == fileResolve);
        const ricercaPerId = files.find(f => f.id_olimpo_cloud == result.data.content.id);

        let newFile: FileItemKit = {
          id: '',
          id_runtime: '',
          direttive: '',
          nome: '',
          nome_originale: '',
          isOptional: false,
          meta_olimpo_cloud: undefined,
          tipo_export: '',
          tipo_export_codice: ''
        };

        let isNewFile = false;
        if (!fileCercatoPerNome && !ricercaPerId) {
          newFile = {
            id: uuidv4(),
            id_runtime: guidKitRuntime,
            id_olimpo_cloud: result.data.content.id,
            nome_originale: result.data.content.file_name,
            nome: fileResolve,
            tipo_export: tipoExport,
            direttive: "",
            isOptional: false,
            meta_olimpo_cloud: result.data.content.json_meta,
            tipo_export_codice: tipoDiExportModel.codice
          };
          isNewFile = true;
          files.push(newFile);
        } else if (fileCercatoPerNome && !ricercaPerId) {
          const index = files.indexOf(fileCercatoPerNome);
          files[index].id_olimpo_cloud = result.data.content.id;
          newFile = files[index];
        } else if (!fileCercatoPerNome && ricercaPerId) {
          const index = files.indexOf(ricercaPerId);
          files[index].nome = fileResolve;
          newFile = files[index];
        } else if (fileCercatoPerNome && ricercaPerId) {
          const index = files.indexOf(fileCercatoPerNome);
          files[index].id_olimpo_cloud = result.data.content.id;
          newFile = files[index];
        }

        if (isNewFile) {
          await this.kitRuntimeService.insertNewFileRuntime(newFile);
        } else {
          await this.kitRuntimeService.updateSingleFileRuntime(newFile);
        }
        const existLog = await this.kitRuntimeService.getFileRunTimeLogByNomeFileEIdKitRuntime(fileResolve, guidKitRuntime);
        const log: FileItemKitLog = {
          id: uuidv4(),
          guid_kit_runtime: guidKitRuntime,
          nome_file: fileResolve,
          data_registrazione: new Date(),
          versione: existLog ? existLog.versione + 1 : 0,
          logs: existLog?.logs,
          stato: STATO_LOG_FILE.IN_ATTESA
        }
        await this.kitRuntimeService.insertNewFileRuntimeLog(log);
      } else if ((file_extension === ".json" || file_extension === ".webpliant") && codiceExport === "WEB") {
        const fileString = await fs.promises.readFile(file.path, 'utf8');
        const fileJson: ReferenzeIstanta[] = JSON.parse(fileString);

        const kit = await this.kitRuntimeService.getKitRuntimeById(guidKitRuntime);
        if (!kit) {
          throw wrapNotFoundError(new Error("Kit non trovato"), {
            message: "Kit non trovato",
            entityType: "KitRuntime",
            entityId: guidKitRuntime
          });
        }

        await Promise.all(fileJson.map(async (referenza) => {
          referenza.id = uuidv4();
          referenza.guidIdKitRuntime = guidKitRuntime;
        }));

        const result = await sostituisciReferenzeKit(guidKitRuntime, fileJson);
        const log: FileItemKitLog = {
          id: uuidv4(),
          guid_kit_runtime: guidKitRuntime,
          nome_file: "main.json",
          data_registrazione: new Date(),
          versione: 1,
          logs: undefined,
          stato: STATO_LOG_FILE.IN_ATTESA
        }
        await this.kitRuntimeService.insertNewFileRuntimeLog(log);
        return result;
      } else {
        // Accettati: PDF per i tipi di export diversi da WEB, .json o .webpliant per WEB
        throw new BadRequestError({
          message: codiceExport === 'WEB'
            ? `Tipo di file non supportato per il tipo di export WEB: serve un file .json o .webpliant, ricevuto "${file_extension || 'senza estensione'}"`
            : `Tipo di file non supportato per il tipo di export ${codiceExport}: serve un PDF, ricevuto "${file_extension || 'senza estensione'}"`,
          details: { estensione: file_extension, tipoExport: codiceExport },
        });
      }
    } catch (error) {
      // Errori gia' classificati (richiesta non valida, regola di business, Olimpo, DB, non trovato) passano cosi' come sono
      if (error instanceof AppError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante l'upload del materiale"), {
          message: "Errore durante l'upload del materiale",
          operation: 'upload',
          entity: 'Materiale',
          details: { error }
        });
      }
    } finally {
      // Il temporaneo di multer non serve piu, comunque sia andata; un errore di pulizia non cambia l'esito
      await fs.promises.rm(file.path, { force: true })
        .catch((errore) => log.warn('Temporaneo di uploadMateriale non rimosso', { path: file.path, errore }));
    }
  }

  async uploadKitManuali(idPromo: string, idKit: string, files: Express.Multer.File[], metadata: any, req: ExpressRequest): Promise<any> {
    try {
      if (files.length === 0) {
        const getKit = await this.kitRuntimeService.getKitManualeDaId(idKit);
        return await this.kitRuntimeService.creaKitRuntimeManuale(idPromo, getKit);
      }

      const fileDataArray = await Promise.all(files.map(async (file, index) => {
        const fileBuffer = await fs.promises.readFile(file.path);
        return {
          id: uuidv4(),
          originalIndex: index,
          nome: metadata[index].nome,
          direttive: metadata[index].direttive,
          isOptional: metadata[index].isOptional,
          file: fileBuffer,
        };
      }));

      const uploadResults = await Promise.allSettled(fileDataArray.map(async (fileData) => {
        const formData = new FormData();
        const blobParts = new Uint8Array(fileData.file);
        const fileBlob = new Blob([blobParts], { type: 'application/pdf' });
        const hash = await crypto.createHash('md5').update(fileData.file).digest('hex');

        formData.append("file", fileBlob, path.basename(fileData.nome));
        formData.append("json_meta_materiale", JSON.stringify({
          Id: "",
          FileHash: hash,
          FileName: fileData.nome,
          JsonMeta: {
            direttive: fileData.direttive,
            isOptional: fileData.isOptional,
          }
        }));

        const result = await ServerUtils.sendToFicoApiAxiosUpload<{
          content: {
            id: string,
            file_name: string,
            json_meta: string
          }, esito: boolean, error: string
        }>(
          req,
          `${config.OLYMPUS_IP_ADDRESS}/materiali/uploadMateriale`,
          formData
        );

        return {
          uploadResult: result,
          originalFileData: fileData
        };
      }));

      const newFilesToSave: FileItemKit[] = uploadResults.map((result, index) => {
        if (result.status === 'fulfilled') {
          const { uploadResult, originalFileData } = result.value;
          const jsonMeta = typeof uploadResult.data.content.json_meta === "string" ?
            JSON.parse(uploadResult.data.content.json_meta) :
            uploadResult.data.content.json_meta;

          return {
            id: originalFileData.id,
            id_runtime: idKit,
            id_olimpo_cloud: uploadResult.data.content.id,
            nome_originale: uploadResult.data.content.file_name,
            nome: originalFileData.nome,
            direttive: originalFileData.direttive,
            isOptional: originalFileData.isOptional,
            tipo_export: metadata[originalFileData.originalIndex].tipo_export,
            meta_olimpo_cloud: jsonMeta,
            tipo_export_codice: metadata[originalFileData.originalIndex].tipo_export_codice,
            error: undefined,
          };
        } else {
          const originalFileData = fileDataArray[index];
          return {
            id: originalFileData.id,
            id_runtime: idKit,
            id_olimpo_cloud: '',
            nome_originale: '',
            nome: '',
            direttive: '',
            isOptional: false,
            tipo_export: metadata[originalFileData.originalIndex].tipo_export,
            meta_olimpo_cloud: {},
            tipo_export_codice: metadata[originalFileData.originalIndex].tipo_export_codice,
            error: result.reason?.message || 'Upload failed',
          };
        }
      });

      const logs: (FileItemKitLog | null)[] = uploadResults.map((result, index) => {
        if (result.status === 'fulfilled') {
          return {
            id: uuidv4(),
            guid_kit_runtime: idKit,
            nome_file: metadata[index].nome,
            data_registrazione: new Date(),
            azione: 'Upload',
            utente: req.session.id_utente as string,
            versione: 1,
            log: undefined,
            stato: STATO_LOG_FILE.IN_ATTESA
          }
        } else {
          return null;
        }
      });
      await Promise.all(logs.map(async (log) => {
        console.log(log);
        if (log) {
          await this.kitRuntimeService.insertNewFileRuntimeLog(log);
        }
      }));

      // Pulisci i file temporanei
      await Promise.all(files.map(async (file) => {
        try {
          await fs.promises.rm(file.path);
        } catch (cleanupError) {
          console.warn(`Errore nella pulizia del file ${file.path}:`, cleanupError);
        }
      }));

      const kit = await this.kitRuntimeService.getKitRuntimeById(idKit);
      if (!kit) {
        throw new NotFoundError({
          message: "Kit non trovato",
          entityType: "KitRuntime",
          entityId: idKit
        });
      }

      // Salva solo i file uploadati con successo
      const datiFileDaSalvare = newFilesToSave.filter((f) => f.error == undefined && f.id_olimpo_cloud !== "");
      await Promise.all(datiFileDaSalvare.map(async (f) => {
        await this.kitRuntimeService.insertNewFileRuntime(f);
      }));

      if (metadata.id_utente) {
        await ServerUtils.CREA_ATTIVITA(
          metadata.id_utente,
          TIPO_ATTIVITA.UPLOAD_FILE_MANUALE,
          CATEGORIA_ATTIVITA.PRODUZIONE,
          { ...kit }
        );
      }

      return newFilesToSave;
    } catch (error) {
      // Assicurati di pulire i file anche in caso di errore
      try {
        await Promise.all(files.map(async (file) => {
          await fs.promises.rm(file.path);
        }));
      } catch (cleanupError) {
        console.warn('Errore nella pulizia dei file dopo errore:', cleanupError);
      }

      if (error instanceof DatabaseError) {
        throw error;
      } else if (error instanceof NotFoundError) {
        throw error;
      } else if (error instanceof ExternalApiError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante l'upload dei kit manuali"), {
          message: "Errore durante l'upload dei kit manuali",
          operation: 'upload',
          entity: 'KitRuntime',
          details: { error }
        });
      }
    }
  }

  async replaceFileKitRuntime(idFile: string, file: Express.Multer.File, req: ExpressRequest): Promise<any> {
    try {
      // 1. Find the file to be replaced
      const fileToReplace = await FilesRuntime.findOne({
        where: {
          id: idFile,
          id_runtime: { [Op.ne]: null }
        },
        raw: true
      });
      if (!fileToReplace) {
        throw new NotFoundError({ message: `File con id ${idFile} non trovato.`, entityType: 'FilesRuntime' });
      }

      // 2. Upload the new file to Olimpo
      const formData = new FormData();
      const blobParts = new Uint8Array(file.buffer);
      const fileBlob = new Blob([blobParts], { type: file.mimetype });
      const hash = await crypto.createHash('md5').update(file.buffer).digest('hex');

      formData.append("file", fileBlob, path.basename(file.originalname));
      formData.append("json_meta_materiale", JSON.stringify({
        Id: "",
        FileHash: hash,
        FileName: file.originalname,
        // Il materiale sostituito conserva il meta del file del kit (es. i dataFields usati nei filtri)
        JsonMeta: fileToReplace.meta_olimpo_cloud ?? {
          direttive: "",
          isOptional: false,
        }
      }));

      const olimpusResponseAxios = await ServerUtils.sendToFicoApiAxiosUpload<{
        content: {
          id: string,
          file_name: string,
          json_meta: string
        }, esito: boolean, error: string
      }>(
        req,
        `${config.OLYMPUS_IP_ADDRESS}/materiali/uploadMateriale`,
        formData
      );
      const olimpusResponse = olimpusResponseAxios.data;

      if (!olimpusResponse?.esito || !olimpusResponse.content?.id) {
        throw new ExternalApiError({
          message: 'Errore durante il caricamento del nuovo file su Olimpus.',
          service: 'OLYMPUS',
          endpoint: '/materiali/uploadMateriale',
          details: { error: olimpusResponse?.error }
        });
      }

      // Il file del kit deve puntare al nuovo materiale, non solo il log
      await FilesRuntime.update(
        { id_olimpo_cloud: olimpusResponse.content.id },
        { where: { id: idFile } }
      );

      // Il log e' legato al nome del file nel kit, non al nome del file caricato in sostituzione
      const nomeFileKit = fileToReplace.nome ?? file.originalname;
      const lastLog = await FilesRuntimeLog.findOne({
        where: {
          id_kit_runtime: fileToReplace.id_runtime,
          nome_file: nomeFileKit
        },
        order: [['versione', 'DESC']],
        raw: true
      });

      const newVersion = lastLog ? lastLog.versione + 1 : 1;

      const log: FileItemKitLog = {
        id: uuidv4(),
        guid_kit_runtime: fileToReplace.id_runtime as string,
        nome_file: nomeFileKit,
        data_registrazione: new Date(),
        versione: newVersion,
        logs: [
          ...(lastLog?.logs || []),
          {
            azione: 'Upload',
            messaggio: `Sostituito con ${file.originalname}`,
            data_notifica: new Date(),
            utente_notifica: req.session.id_utente as string,
          }
        ] as any,
        stato: STATO_LOG_FILE.ACCETTATO
      }
      if (lastLog != undefined) {
        await FilesRuntimeLog.update(
          { logs: log.logs, stato: STATO_LOG_FILE.ACCETTATO },
          { where: { id: lastLog.id } }
        );
      } else {
        await FilesRuntimeLog.create({ ...log, id_kit_runtime: log.guid_kit_runtime } as any);
      }

    } catch (error) {
      console.error('Errore in replaceFileKitRuntime:', error);
      if (error instanceof AppError) {
        throw error;
      }
      throw new DatabaseError({ message: 'Errore non previsto durante la sostituzione del file.', cause: error instanceof Error ? error : undefined, operation: 'update', entity: 'FilesRuntime' });
    }
  }

  async uploadForzatoImmaginiOlimpo(file: Express.Multer.File, guidId: string, req: ExpressRequest): Promise<any> {
    try {
      if (!file) {
        throw wrapNotFoundError(new Error("Nessun file caricato"), {
          message: "Nessun file caricato",
          entityType: "File",
          entityId: guidId
        });
      }
      const formData = new FormData();
      const blobParts = new Uint8Array(file.buffer);
      const blob = new Blob([blobParts], { type: file.mimetype });
      formData.append('file', blob, file.originalname);
      formData.append('id', guidId);

      // Credenziali Olimpo dal passaporto dell'utente in sessione, non da dati del client
      const result = await ServerUtils.sendToFicoApiAxiosUpload<any>(
        req,
        `${config.OLYMPUS_IP_ADDRESS}/foto/updateFotoPathWeb`,
        formData
      );

      if (!result.data?.esito) {
        throw wrapApiError(new Error("Errore durante il caricamento dell'immagine"), {
          message: result.data?.error,
          service: 'OLYMPUS',
          endpoint: '/foto/updateFotoPathWeb'
        });
      }

      return result.data;
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw error;
      } else if (error instanceof NotFoundError) {
        throw error;
      } else if (error instanceof ExternalApiError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante il caricamento dell'immagine"), {
          message: "Errore durante il caricamento dell'immagine",
          operation: 'upload',
          entity: 'Foto',
          details: { error }
        });
      }
    }
  }

  async updateImmagineReferenza(file: Express.Multer.File, data: any, req: ExpressRequest): Promise<any> {
    try {
      const { guidId, guidIdReferenza } = data;
      if (!file) {
        throw wrapNotFoundError(new Error("Nessun file caricato"), {
          message: "Nessun file caricato",
          entityType: "File",
          entityId: guidId
        });
      }

      const formData = new FormData();
      const blobParts = new Uint8Array(file.buffer);
      const blob = new Blob([blobParts], { type: file.mimetype });
      formData.append('file', blob, file.originalname);
      formData.append('id', guidId);

      // Il client non manda credenziali: si usa il passaporto Olimpo dell'utente in sessione
      const result = await ServerUtils.sendToFicoApiAxiosUpload<any>(
        req,
        `${config.OLYMPUS_IP_ADDRESS}/foto/updateFotoPathWeb`,
        formData
      );

      if (!result.data?.esito) {
        throw wrapApiError(new Error("Errore durante il caricamento dell'immagine"), {
          message: result.data?.error,
          service: 'OLYMPUS',
          endpoint: '/foto/updateFotoPathWeb'
        });
      }

      const guidIdFoto = result.data.guidId;
      const getRef = await this.getReferenzaById(guidIdReferenza);
      if (!getRef) {
        throw wrapNotFoundError(new Error("Referenza non trovata"), {
          message: "Referenza non trovata",
          entityType: "Referenza",
          entityId: guidIdReferenza
        });
      }

      const nuovaRef: ReferenzeIstanta = {
        ...getRef,
        foto: [guidIdFoto],
      };

      const resultUpdate = await this.updateReferenza(guidIdReferenza, nuovaRef);
      if (!resultUpdate) {
        throw wrapDatabaseError(new Error("Errore durante l'aggiornamento della referenza"), {
          message: "Errore durante l'aggiornamento della referenza",
          operation: 'update',
          entity: 'Referenza',
        });
      }

      return result.data;
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw error;
      } else if (error instanceof NotFoundError) {
        throw error;
      } else if (error instanceof ExternalApiError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante l'aggiornamento dell'immagine referenza"), {
          message: "Errore durante l'aggiornamento dell'immagine referenza",
          operation: 'update',
          entity: 'Referenza',
        });
      }
    }
  }

  async updateImmagineGruppoReferenza(file: Express.Multer.File, data: any, req: ExpressRequest): Promise<any> {
    try {
      const { guidId, idArea, idCanale } = data;
      if (!file) {
        throw wrapNotFoundError(new Error("Nessun file caricato"), {
          message: "Nessun file caricato",
          entityType: "File",
          entityId: guidId
        });
      }

      const formData = new FormData();
      const blobParts = new Uint8Array(file.buffer);
      const blob = new Blob([blobParts], { type: file.mimetype });
      formData.append('file', blob, file.originalname);
      formData.append('id', "");

      // Il client non manda credenziali: si usa il passaporto Olimpo dell'utente in sessione
      const result = await ServerUtils.sendToFicoApiAxiosUpload<any>(
        req,
        `${config.OLYMPUS_IP_ADDRESS}/foto/updateFotoPathWeb`,
        formData
      );

      if (!result.data?.esito) {
        throw wrapApiError(new Error("Errore durante il caricamento dell'immagine"), {
          message: result.data?.error,
          service: 'OLYMPUS',
          endpoint: '/foto/updateFotoPathWeb'
        });
      }

      const guidIdFoto = result.data.guidId;
      const getRef = await this.getReferenzaById(guidId);
      if (!getRef) {
        throw wrapNotFoundError(new Error("Referenza non trovata"), {
          message: "Referenza non trovata",
          entityType: "Referenza",
          entityId: guidId
        });
      }
      // getReferenzaById restituisce la riga PG grezza: i campi sono in data_fields
      const codiceReferenza = (getRef as any).data_fields?.codice_referenza ?? getRef.dataFields?.codice_referenza;

      let findFotoGruppoAlreadyExist = await ReferenzeGruppo.findOne({
        where: {
          codice_referenza: codiceReferenza,
          id_area: idArea,
          id_canale: idCanale
        },
        raw: true
      }) as unknown as FotoGruppoReferenze;

      if (!findFotoGruppoAlreadyExist) {
        findFotoGruppoAlreadyExist = await ReferenzeGruppo.findOne({
          where: {
            codice_referenza: codiceReferenza,
            [Op.or]: [
              { id_area: null },
              { id_area: "" },
              { id_canale: null },
              { id_canale: "" }
            ]
          },
          raw: true
        }) as unknown as FotoGruppoReferenze;
      }

      if (findFotoGruppoAlreadyExist) {
        const newFotoGruppo: any = {
          guid_id_olympo: guidIdFoto,
          ...(idArea !== "" && { id_area: idArea }),
          ...(idCanale !== "" && { id_canale: idCanale }),
        };

        // Solo la riga trovata: per codice si toccherebbero le foto di tutte le aree e i canali
        const [righeAggiornate] = await ReferenzeGruppo.update(newFotoGruppo, {
          where: { id: findFotoGruppoAlreadyExist.id }
        });

        if (righeAggiornate === 0) {
          throw wrapDatabaseError(new Error("Errore durante l'aggiornamento della referenza"), {
            message: "Errore durante l'aggiornamento della referenza",
            operation: 'update',
            entity: 'Referenza',
          });
        }

        const nuovaRef: ReferenzeIstanta = {
          ...getRef,
          fotoGruppo: guidIdFoto,
        };

        const resultUpdateReferenza = await this.updateReferenza(guidId, nuovaRef);
        if (!resultUpdateReferenza) {
          throw wrapDatabaseError(new Error("Errore durante l'aggiornamento della referenza"), {
            message: "Errore durante l'aggiornamento della referenza",
            operation: 'update',
            entity: 'Referenza',
          });
        }
      } else {
        const newFotoGruppo: any = {
          guid_id_olympo: guidIdFoto,
          codice_referenza: codiceReferenza as string,
          id: uuidv4(),
          id_area: idArea,
          id_canale: idCanale,
        };

        const resultInsert = await ReferenzeGruppo.create(newFotoGruppo);
        if (!resultInsert) {
          throw wrapDatabaseError(new Error("Errore durante l'aggiornamento della referenza"), {
            message: "Errore durante l'aggiornamento della referenza",
            operation: 'update',
            entity: 'Referenza',
          });
        }

        const nuovaRef: ReferenzeIstanta = {
          ...getRef,
          fotoGruppo: guidIdFoto,
        };

        const resultUpdateReferenza = await this.updateReferenza(guidId, nuovaRef);
        if (!resultUpdateReferenza) {
          throw wrapDatabaseError(new Error("Errore durante l'aggiornamento della referenza"), {
            message: "Errore durante l'aggiornamento della referenza",
            operation: 'update',
            entity: 'Referenza',
          });
        }
      }

      return result.data;
    } catch (error) {
      if (error instanceof DatabaseError) {
        throw error;
      } else if (error instanceof NotFoundError) {
        throw error;
      } else if (error instanceof ExternalApiError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante l'aggiornamento dell'immagine gruppo referenza"), {
          message: "Errore durante l'aggiornamento dell'immagine gruppo referenza",
          operation: 'update',
          entity: 'Referenza',
          details: { error }
        });
      }
    }
  }

  async invioMaterialeAdFP(
    guidKitRuntime: string,
    tipoExport: string,
    nomeFile: string,
    meta: any,
    file: Express.Multer.File,
    req: ExpressRequest,
    // TASK-2a519749 (contratto §7): solo per un kit maschera; per un runtime normale si ignorano
    opzioniMaschera: { propagazione?: unknown; guidPilotaAtteso?: unknown } = {},
  ): Promise<any> {
    try {
      if (!file) {
        throw new BadRequestError({ message: "File del materiale mancante" });
      }
      const fileExtension = path.extname(file.originalname).toLowerCase();

      // Get export type
      const tipoDiExportModel = await this.tipoExportService.getTipoExportById(tipoExport);
      if (!tipoDiExportModel) {
        throw wrapNotFoundError(new Error("Tipo di export non trovato"), {
          message: "Tipo di export non trovato",
          entityType: "TipoExport",
          entityId: tipoExport
        });
      }
      // TASK-7761b5e1: Correggo si riconosce dal nome del tipo di export, non dal codice (nome della
      // joboption): vedi smistaMateriale

      // TASK-2a519749: Istanta manda il materiale di un kit maschera con l'id del kit maschera, che non
      // riceve nulla: il materiale va ai figli. Per un runtime normale il percorso e' quello di sempre.
      const kitMaschera = await kitMascheraPerId(guidKitRuntime);
      if (kitMaschera) {
        return await this.invioMaterialeKitMaschera(kitMaschera, opzioniMaschera, file, fileExtension, nomeFile, meta, tipoExport, tipoDiExportModel, req);
      }

      return await this.smistaMateriale(file, fileExtension, nomeFile, meta, guidKitRuntime, tipoExport, tipoDiExportModel, req);

    } catch (error) {
      if (error instanceof ExternalApiError) {
        throw error;
      }
      if (error instanceof AppError) {
        throw error;
      }
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw wrapDatabaseError(error.message, {
        message: "Errore durante l'invio del materiale",
        operation: 'update',
        entity: 'FileItemKit',
        details: { error }
      });
    } finally {
      // force: un temporaneo gia' spostato o rimosso non deve coprire l'errore vero.
      // Senza file (richiesta incompleta) non c'e' nulla da rimuovere.
      if (file?.path) {
        await fs.promises.rm(file.path, { force: true });
      }
    }
  }

  // ── Private helpers ─────────────────────────────────────────────────

  /** Il ramo di invioMaterialeAdFP per il tipo di file e di export (PDF, VOL, WEB, Correggo). */
  private async smistaMateriale(
    file: Express.Multer.File,
    fileExtension: string,
    nomeFile: string,
    meta: unknown,
    guidKitRuntime: string,
    tipoExport: string,
    tipoDiExportModel: TipiDiExportResponseDTO,
    req: ExpressRequest,
  ): Promise<unknown> {
    const codiceExport = tipoDiExportModel.codice;
    const nomeExport = tipoDiExportModel.nome;
    if (this.isPdfForStandardExport(fileExtension, codiceExport, nomeExport)) {
      return await this.handlePdfUpload(file, nomeFile, meta, guidKitRuntime, tipoExport, tipoDiExportModel, req);
    }
    else if (this.isVolFile(fileExtension, codiceExport)) {
      return await this.handleVOLUpload(file, meta, guidKitRuntime, tipoExport, tipoDiExportModel, req)
    }
    else if (this.isWebpliantFile(fileExtension, codiceExport)) {
      return await this.handleWebpliantUpload(file, nomeFile, guidKitRuntime);
    }
    else if (this.isCorreggoPackFile(nomeExport)) {
      return await this.handleCorreggoPackUpload(file, nomeFile, meta, guidKitRuntime, tipoExport, tipoDiExportModel, req);
    }
    else {
      throw new BadRequestError({
        message: `Tipo di file '${fileExtension}' non supportato per il codice export '${codiceExport}'`,
      });
    }
  }

  /**
   * TASK-2a519749 (contratto §7): il materiale di un kit maschera va ai destinatari (il pilota, o
   * tutti i figli vivi), ognuno con il ramo di sempre e il suo guid. I rami consumano il file: ogni
   * destinatario ne riceve una copia, e il temporaneo originale si cancella una volta sola alla fine
   * (finally di invioMaterialeAdFP). Per Correggo il meta di ogni copia porta il guid e le sigle del
   * destinatario. Restituisce l'esito del primo destinatario (il pilota, se riceve).
   */
  private async invioMaterialeKitMaschera(
    kit: KitMascheraConFigli,
    opzioni: { propagazione?: unknown; guidPilotaAtteso?: unknown },
    file: Express.Multer.File,
    fileExtension: string,
    nomeFile: string,
    meta: unknown,
    tipoExport: string,
    tipoDiExportModel: TipiDiExportResponseDTO,
    req: ExpressRequest,
  ): Promise<unknown> {
    if (pilotaCambiato(opzioni.guidPilotaAtteso, kit.idPilota)) {
      throw new DomainError({
        name: 'BusinessError',
        message: MESSAGGIO_PILOTA_CAMBIATO,
        code: ErrorCodes.BUSINESS_RULE_VIOLATION,
        httpStatus: HttpStatusCode.CONFLICT,
        details: { idKitMaschera: kit.id, guidPilotaAtteso: opzioni.guidPilotaAtteso, idPilota: kit.idPilota },
      });
    }
    const propagazione = propagazioneDa(opzioni.propagazione);
    const destinatari = destinatariPropagazione(kit, propagazione);
    if (destinatari.length === 0) {
      throw new BusinessError({ message: 'Il kit maschera non ha kit figli che possano ricevere il materiale.', rule: 'Il materiale di un kit maschera va ai figli vivi' });
    }

    // Correggo: sigle dei destinatari e del pilota, con cui Istanta ha scritto il titolo del meta
    const ramoCorreggo = !this.isPdfForStandardExport(fileExtension, tipoDiExportModel.codice, tipoDiExportModel.nome)
      && !this.isVolFile(fileExtension, tipoDiExportModel.codice)
      && !this.isWebpliantFile(fileExtension, tipoDiExportModel.codice)
      && this.isCorreggoPackFile(tipoDiExportModel.nome);
    const figlioDi = (id: string) => kit.figli.find(f => f.guidIdRuntime === id);
    const voci = ramoCorreggo
      ? await vociAnagrafica([...new Set(kit.figli.map(f => f.guidCanale))], [...new Set(kit.figli.map(f => f.guidArea))])
      : null;
    const sigle = (id: string) => {
      const figlio = figlioDi(id);
      return {
        siglaCanale: (figlio && voci?.canali.get(figlio.guidCanale)?.codice) ?? '',
        siglaArea: (figlio && voci?.aree.get(figlio.guidArea)?.codice) ?? '',
      };
    };

    log.info('Materiale di un kit maschera: smistato ai figli', {
      idKitMaschera: kit.id, propagazione, destinatari, tipoExport, nomeFile,
    });
    const copie: string[] = [];
    try {
      let primoEsito: unknown;
      for (const [indice, destinatario] of destinatari.entries()) {
        const copia = `${file.path}.maschera-${indice}`;
        await fs.promises.copyFile(file.path, copia);
        copie.push(copia);
        const metaDestinatario = ramoCorreggo
          ? riscriviMetaCorreggo(meta, { guidIdRuntime: destinatario, ...sigle(destinatario) }, sigle(kit.idPilota))
          : meta;
        const esito = await this.smistaMateriale({ ...file, path: copia }, fileExtension, nomeFile, metaDestinatario, destinatario, tipoExport, tipoDiExportModel, req);
        if (indice === 0) primoEsito = esito;
      }
      return primoEsito;
    } finally {
      // I rami rimuovono la propria copia; quelle rimaste dopo un errore si tolgono qui
      await Promise.all(copie.map(copia => fs.promises.rm(copia, { force: true })));
    }
  }

  private isPdfForStandardExport(fileExtension: string, codiceExport: string, nomeExport: string): boolean {
    return fileExtension === ".pdf" && codiceExport !== "WEB" && !eExportCorreggo(nomeExport) && codiceExport !== EXPORT_DI_SISTEMA.VOL;
  }

  private isVolFile(fileExtension: string, codiceExport: string): boolean {
    return fileExtension === ".pdf" && codiceExport === EXPORT_DI_SISTEMA.VOL
  }

  private isWebpliantFile(fileExtension: string, codiceExport: string): boolean {
    return (fileExtension === ".json" || fileExtension === ".webpliant") && codiceExport === "WEB";
  }

  private isCorreggoPackFile(nomeExport: string): boolean {
    return eExportCorreggo(nomeExport);
  }

  private isValidReferenzeIstantaMeta(meta: any): boolean {
    try {
      const parsed = typeof meta === 'string' ? JSON.parse(meta) : meta;
      return Array.isArray(parsed) &&
        parsed.length > 0 &&
        parsed[0].dataFields !== undefined;
    } catch {
      return false;
    }
  }

  private async extractDataFieldsFromMeta(meta: any): Promise<Record<string, any>> {
    if (!this.isValidReferenzeIstantaMeta(meta)) {
      return {};
    }

    try {
      const referenza: ReferenzeIstanta[] = typeof meta === 'string' ? JSON.parse(meta) : meta;
      const configWebpliant = await this.configService.getConfigWebPliantFromVolantino();
      const cfg = configWebpliant.data_fields_refs;
      const ref = referenza[0];
      const dataFields = TraduttoreReferenze.traduci_data_fields(ref.dataFields, cfg);

      if (Array.isArray(ref.groupElements) && ref.groupElements.length) {
        for (let j = 0; j < ref.groupElements.length; j++) {
          ref.groupElements[j] = TraduttoreReferenze.traduci_data_fields(ref.groupElements[j], cfg);
        }
      }

      return dataFields;
    } catch {
      return {};
    }
  }

  private async savePdfToOlympusAndFP(
    file: Express.Multer.File,
    nomeFile: string,
    dataFields: Record<string, any>,
    guidKitRuntime: string,
    tipoExport: string,
    tipoDiExportModel: TipiDiExportResponseDTO,
    req: ExpressRequest
  ): Promise<{ content: any; esito: boolean; error: string; olympusId: string; pages: number }> {
    const fileBuffer = await fs.promises.readFile(file.path);
    const hash = crypto.createHash('md5').update(fileBuffer).digest('hex');

    const formData = new FormData();
    const blobParts = new Uint8Array(fileBuffer);
    const fileBlob = new Blob([blobParts], { type: 'application/pdf' });
    formData.append("file", fileBlob, nomeFile);
    formData.append("json_meta_materiale", JSON.stringify({
      Id: "",
      FileHash: hash,
      FileName: nomeFile,
      JsonMeta: dataFields
    }));

    const result = await inviaFormDataAOlimpo<{
      esito: boolean,
      error: string,
      content: {
        id: string,
        id_path_materiali: string,
        file_name: string,
        md5: string,
        original_name: string,
        json_meta: any,
        pagine: number
      }
    }>(
      '/materiali/uploadMateriale',
      formData,
      req.headers["authorization"]
    );

    if (!result.data.esito) {
      throw wrapExternalError(new Error("Errore durante l'invio del materiale a Olympus"), {
        message: "Errore durante l'invio del materiale a Olympus",
        details: { response: result.data },
      });
    }

    // Salva/aggiorna in FP
    let files = await this.kitRuntimeService.getFilesRuntimeByIdKitRuntime(guidKitRuntime);
    if (!files) {
      files = [];
    }

    const fileCercatoPerNome = files.find(f => f.nome === nomeFile);
    // Usa l'id esistente se stiamo aggiornando, altrimenti genera un nuovo UUID
    const fileId = fileCercatoPerNome?.id ?? uuidv4();
    const newFile: FileItemKit = {
      id: fileId,
      id_runtime: guidKitRuntime,
      id_olimpo_cloud: result.data.content.id,
      nome_originale: result.data.content.file_name,
      nome: nomeFile,
      tipo_export: tipoExport,
      direttive: "",
      isOptional: false,
      meta_olimpo_cloud: dataFields,
      tipo_export_codice: tipoDiExportModel.codice,
      pages: result.data.content.pagine
    };

    // Gestione log
    const findIfIsLog = await FilesRuntimeLog.findOne({
      where: {
        id_kit_runtime: guidKitRuntime,
        nome_file: nomeFile
      },
      raw: true
    });
    /*
      FIXME: Lo facciamo per previnire la doppia creazione del log per correggo
      questa è un correzione temporanea e va risolta correttamente la disposizione
      di queste funzioni che sono confusionarie.
    */
    if (!eExportCorreggo(tipoDiExportModel.nome)) {
      if (findIfIsLog != undefined && findIfIsLog != null) {
        const updatedLogs = [
          // Normalizza data_notifica: dal DB arriva come stringa ISO (JSONB), il validator richiede Date
          ...(findIfIsLog.logs || []).map((l) => ({
            ...l,
            data_notifica: l.data_notifica ? new Date(l.data_notifica) : undefined
          })),
          {
            messaggio: `File "${nomeFile}" caricato correttamente per l'export "${tipoDiExportModel.codice}".`,
            data_notifica: new Date(),
            azione: "Upload" as const,
          }
        ];
        await FilesRuntimeLog.update(
          {
            versione: (findIfIsLog.versione ?? 0) + 1,
            logs: updatedLogs
          },
          { where: { id: findIfIsLog.id } }
        );
      } else {
        const nowStr = dayjs().format('DD/MM/YYYY HH:mm:ss');
        const logFileRuntime: FilesRuntimeLogAttributes = {
          id: uuidv4(),
          id_kit_runtime: guidKitRuntime,
          nome_file: nomeFile,
          data_registrazione: new Date(),
          versione: 1,
          stato: STATO_LOG_FILE.IN_ATTESA,
          logs: [
            {
              messaggio: `File "${nomeFile}" caricato correttamente per l'export "${tipoDiExportModel.codice}". Data: ${nowStr}`,
              data_notifica: new Date(),
              azione: "Upload",
            }
          ],
          createdAt: new Date(),
          updatedAt: new Date()
        };
        await FilesRuntimeLog.create({ ...logFileRuntime });
      }
    }

    // Insert o update del file
    let saveResult;
    if (!fileCercatoPerNome) {
      saveResult = await this.kitRuntimeService.insertNewFileRuntime(newFile);
    } else {
      saveResult = await this.kitRuntimeService.updateSingleFileRuntime(newFile);
    }

    return {
      content: saveResult,
      esito: true,
      error: "",
      olympusId: result.data.content.id,
      pages: result.data.content.pagine
    };
  }

  private async handlePdfUpload(
    file: Express.Multer.File,
    nomeFile: string,
    meta: any,
    guidKitRuntime: string,
    tipoExport: string,
    tipoDiExportModel: TipiDiExportResponseDTO,
    req: ExpressRequest
  ): Promise<any> {
    if (!this.isValidReferenzeIstantaMeta(meta)) {
      throw wrapAppError(new Error("Meta non valido per export standard"), {
        message: "Il meta deve essere un array di ReferenzeIstanta per questo tipo di export",
      });
    }

    const dataFields = await this.extractDataFieldsFromMeta(meta);
    return await this.savePdfToOlympusAndFP(
      file,
      nomeFile,
      dataFields,
      guidKitRuntime,
      tipoExport,
      tipoDiExportModel,
      req
    );
  }

  private async handleWebpliantUpload(
    file: Express.Multer.File,
    nomeFile: string,
    guidKitRuntime: string
  ): Promise<any> {
    const fileBuffer = await fs.promises.readFile(file.path);
    const fileString = fileBuffer.toString();
    const fileJson: ReferenzeIstanta[] = JSON.parse(fileString);

    const kit = await this.kitRuntimeService.getKitRuntimeById(guidKitRuntime);
    if (!kit) {
      throw wrapNotFoundError(new Error("Kit non trovato"), {
        message: "Kit non trovato",
        entityType: "KitRuntime",
        entityId: guidKitRuntime,
      });
    }

    await Promise.all(fileJson.map(async (referenza) => {
      referenza.id = uuidv4();
      referenza.guidIdKitRuntime = guidKitRuntime;
    }));

    const result = await sostituisciReferenzeKit(guidKitRuntime, fileJson);
    await fs.promises.unlink(file.path);

    return result;
  }

  private async handleCorreggoPackUpload(
    file: Express.Multer.File,
    nomeFile: string,
    meta: any,
    guidKitRuntime: string,
    tipoExport: string,
    tipoDiExportModel: TipiDiExportResponseDTO,
    req: ExpressRequest
  ): Promise<any> {
    try {
      // STEP 1: Salvataggio su Olympus e FP
      const dataFields = await this.extractDataFieldsFromMeta(meta);

      const olympusResult = await this.savePdfToOlympusAndFP(
        file,
        nomeFile,
        dataFields,
        guidKitRuntime,
        tipoExport,
        tipoDiExportModel,
        req
      );

      // STEP 2: Creazione e invio .pack a Correggo
      const pdfBuffer = await fs.promises.readFile(file.path);

      const headerJson = typeof meta === 'string' ? meta : JSON.stringify(meta);
      const headerBuffer = Buffer.from(headerJson, 'utf-8');

      const headerLength = headerBuffer.length;
      const pdfLength = pdfBuffer.length;

      const totalSize = 4 + headerLength + 4 + pdfLength;
      const packBuffer = Buffer.alloc(totalSize);
      let offset = 0;
      packBuffer.writeUInt32BE(headerLength, offset);
      offset += 4;
      headerBuffer.copy(packBuffer, offset);
      offset += headerLength;
      packBuffer.writeUInt32BE(pdfLength, offset);
      offset += 4;
      pdfBuffer.copy(packBuffer, offset);

      const packFileName = `${path.basename(file.originalname, path.extname(file.originalname))}.pack`;

      const correggoFormData = new FormData();
      correggoFormData.append('file', new Blob([packBuffer]), packFileName);

      const endpoint = `${config.CORREGGO_IP_ADDRESS}/UploadVolFromFP.ashx`;
      const rispostaCorreggo = await ServerUtils.sendToFICOApi<{ result: string; errorDetails: string }>(
        req,
        endpoint,
        'POST',
        correggoFormData,
        { Authorization: req.headers.authorization as string },
        undefined,
        { categoria: 'lunga' }
      );
      // TASK-d0adc1d8: la risposta del servizio Correggo torna a Istanta, e da li' al Plugin, cosi' com'e'
      // arrivata: anche quella di un servizio diverso da Correggo4. L'invio e' riuscito con result 'ok'
      // (Correggo4) o result true (un Correggo esterno, che manda anche versione e link).
      const rispostaServizio = this.rispostaDelServizio(rispostaCorreggo);
      try {
        verificaRisposta(rispostaCorreggo, 'CORREGGO', '/UploadVolFromFP.ashx', (d) => d?.result === 'ok' || d?.result === true);
      } catch (errore) {
        if (errore instanceof ExternalApiError && rispostaServizio !== undefined) {
          throw new ExternalApiError({
            message: errore.message,
            service: 'CORREGGO',
            endpoint: '/UploadVolFromFP.ashx',
            statusCode: errore.details?.statusCode as number | undefined,
            details: { ...errore.details, rispostaServizio },
            cause: errore.cause,
          });
        }
        throw errore;
      }

      await fs.promises.unlink(file.path);

      await ServerUtils.CREA_ATTIVITA(
        null,
        TIPO_ATTIVITA.INVIO_FILE_CORREGGO,
        CATEGORIA_ATTIVITA.PUBBLICAZIONE,
        {
          nome_file: packFileName,
          id_kit_runtime: guidKitRuntime,
          tipo_export: tipoExport,
          codice_tipo_export: tipoDiExportModel.codice,
          id_olimpo_cloud: olympusResult.olympusId,
          meta
        }
      );

      // Aggiorna il log per indicare l'invio a Correggo
      const existingLogs = await FilesRuntimeLog.findAll({
        where: { id_kit_runtime: guidKitRuntime, nome_file: nomeFile },
        raw: true
      }) as FilesRuntimeLogAttributes[];
      let maxVersion = 0;
      if (existingLogs && existingLogs.length > 0) {
        maxVersion = Math.max(...existingLogs.map(log => log.versione ?? 0));
      }
      const existingLog = existingLogs?.find(log => (log.versione ?? 0) === maxVersion);

      if (existingLog) {
        const updatedLogs = [
          // Normalizza data_notifica: dal DB arriva come stringa ISO (JSONB), il validator richiede Date
          ...(existingLog.logs || []).map((l: any) => ({
            ...l,
            data_notifica: l.data_notifica ? new Date(l.data_notifica) : undefined
          })),
          {
            messaggio: 'File inviato a Correggo',
            data_notifica: new Date(),
            azione: 'Upload' as const,
            utente_notifica: 'system',
            dettagli_aggiuntivi: {
              nome_file: packFileName,
              id_olimpo_cloud: olympusResult.olympusId,
              tipo_export: tipoExport,
              tipo_export_codice: tipoDiExportModel.codice
            }
          }
        ];
        await FilesRuntimeLog.update(
          {
            logs: updatedLogs,
            stato: STATO_LOG_FILE.IN_ATTESA_DI_CORREGGO,
            versione: (existingLog.versione ?? 0) + 1,
          },
          { where: { id: existingLog.id }, validate: false }
        );
      }

      return {
        esito: true,
        error: '',
        content: {
          nome_file: packFileName,
          olympus_id: olympusResult.olympusId,
          pages: olympusResult.pages
        },
        rispostaServizio
      };

    } catch (error) {
      if (error instanceof ExternalApiError) throw error;
      throw wrapAppError(new Error("Errore gestione upload Correggo"), {
        message: 'Errore gestione upload Correggo',
        details: { error },
      });
    }
  }

  /**
   * TASK-d0adc1d8: il corpo con cui il servizio Correggo ha risposto, da restituire cosi' com'e'.
   * Con un errore HTTP il corpo non JSON resta in statusText. undefined se il servizio non ha
   * risposto (status 0: rete, timeout, passaporto) o se ha risposto senza corpo.
   */
  private rispostaDelServizio(risposta: { data: unknown; status: number | string; statusText?: string }): unknown {
    if (typeof risposta.status !== 'number' || risposta.status === 0) return undefined;
    if (risposta.data !== undefined && risposta.data !== null && risposta.data !== '') return risposta.data;
    const httpOk = risposta.status >= 200 && risposta.status < 300;
    return !httpOk && risposta.statusText ? risposta.statusText : undefined;
  }

  private async handleVOLUpload(
    file: Express.Multer.File,
    meta: any,
    guidKitRuntime: string,
    tipoExport: string,
    tipoDiExportModel: any,
    req: ExpressRequest
  ) {
    try {
      if (guidKitRuntime == null || guidKitRuntime == undefined || guidKitRuntime == "") {
        throw new BadRequestError({
          message: "il guid del kit nella chiamata è vuoto",
          details: { field: 'guidKitRuntime' },
        });
      }
      const runtimekit = await this.kitRuntimeService.getKitRuntimeById(guidKitRuntime);
      const runtimekitPg = runtimekit as any; // campi PG snake_case (id_promo, tipi_di_export_in_kit, ...)
      const runtimekitPerWebhook = await this.kitRuntimeService.getKitRuntimeByIdPerWebhook(guidKitRuntime);
      let referenze: ReferenzeIstanta[] = [];
      referenze = JSON.parse(meta);
      const nomeFile = file.originalname; // su disco il file ha un nome univoco, questo e' il nome logico
      const fileBuffer = await fs.promises.readFile(file.path);
      const hash = crypto.createHash('md5').update(fileBuffer).digest('hex');

      const formData = new FormData();
      const blobParts = new Uint8Array(fileBuffer);
      const fileBlob = new Blob([blobParts], { type: 'application/pdf' });
      formData.append("file", fileBlob, nomeFile);
      formData.append("json_meta_materiale", JSON.stringify({
        Id: "",
        FileHash: hash,
        FileName: nomeFile,
        JsonMeta: {}
      }));

      const result = await inviaFormDataAOlimpo<{
        esito: boolean,
        error: string,
        content: {
          id: string,
          id_path_materiali: string,
          file_name: string,
          md5: string,
          original_name: string,
          json_meta: any,
          pagine: number
        }
      }>(
        '/materiali/uploadMateriale',
        formData,
        req.headers["authorization"]
      );

      if (!result.data.esito) {
        throw wrapExternalError(new Error("Errore durante l'invio del materiale"), {
          message: "Errore durante l'invio del materiale",
          details: { response: result.data },
        });
      }

      let files = await this.kitRuntimeService.getFilesRuntimeByIdKitRuntime(guidKitRuntime);
      if (!files) {
        files = [];
      }

      const fileCercatoPerNome = files.find(f => f.nome === nomeFile);
      // Usa l'id esistente se stiamo aggiornando, altrimenti genera un nuovo UUID
      const fileId = fileCercatoPerNome?.id ?? uuidv4();
      const newFile: FileItemKit = {
        id: fileId,
        id_runtime: guidKitRuntime,
        id_olimpo_cloud: result.data.content.id,
        nome_originale: result.data.content.file_name,
        nome: nomeFile,
        tipo_export: tipoExport,
        direttive: "",
        isOptional: false,
        meta_olimpo_cloud: {},
        tipo_export_codice: tipoDiExportModel.codice,
        pages: result.data.content.pagine
      };

      const findIfIsLog = await FilesRuntimeLog.findOne({
        where: {
          id_kit_runtime: guidKitRuntime,
          nome_file: nomeFile
        },
        raw: true
      });

      if (findIfIsLog != null) {
        const updatedLogs = [
          // Normalizza data_notifica: dal DB arriva come stringa ISO (JSONB), il validator richiede Date
          ...(findIfIsLog?.logs || []).map((l) => ({
            ...l,
            data_notifica: l.data_notifica ? new Date(l.data_notifica) : undefined
          })),
          {
            messaggio: `File "${nomeFile}" caricato correttamente per l'export "${tipoDiExportModel.codice}".`,
            data_notifica: new Date(),
            azione: "Upload" as const,
          }
        ];
        await FilesRuntimeLog.update(
          {
            versione: (findIfIsLog?.versione ?? 0) + 1,
            logs: updatedLogs
          },
          { where: { id: findIfIsLog?.id }, validate: false }
        );
      } else {
        const nowStr = dayjs().format('DD/MM/YYYY HH:mm:ss');

        const logFileRuntime: FileItemKitLog = {
          id: uuidv4(),
          guid_kit_runtime: guidKitRuntime,
          nome_file: nomeFile,
          data_registrazione: new Date(),
          versione: 1,
          stato: STATO_LOG_FILE.IN_ATTESA,
          logs: [
            {
              messaggio: `File "${nomeFile}" caricato correttamente per l'export "${tipoDiExportModel.codice}". Data: ${nowStr}`,
              data_notifica: new Date(),
              azione: "Upload",
            }
          ]
        }
        await FilesRuntimeLog.create({ ...logFileRuntime, id_kit_runtime: logFileRuntime.guid_kit_runtime } as any);
      }
      //INIZIO
      const configWebpliant = await this.configService.getConfigWebPliantFromVolantino();
      const cfg = configWebpliant.data_fields_refs
      for (let i = 0; i < referenze.length; i++) {
        const ref = referenze[i];
        const dataFields = TraduttoreReferenze.traduci_data_fields(ref.dataFields, cfg);
        const compiledFields = TraduttoreReferenze.traduci_compiled_fields(ref.compiledFields, cfg);
        const deletedFields = TraduttoreReferenze.traduci_deleted_fields(ref.deletedFields, cfg);

        if (Array.isArray(ref.groupElements) && ref.groupElements.length) {
          for (let j = 0; j < ref.groupElements.length; j++) {
            ref.groupElements[j] = TraduttoreReferenze.traduci_data_fields(ref.groupElements[j], cfg);
          }
        }

        Object.assign(ref, {
          dataFields,
          compiledFields,
          deletedFields,
          guidIdKitRuntime: guidKitRuntime,
          createdAt: new Date(),
          updatedAt: new Date(),
          idPromo: runtimekitPg.idPromo,
          /* hack:
            qui lo facciamo perché il dato che arriva nel meta delle referenza
            ha una diciatura diversa dal modello sequelize, quindi facendo cosi
            creiamo una struttura ridondante ma per il momento funziona.
          */
          id: uuidv4(),
          // snake_case fields required by the Sequelize Referenze model
          data_fields: dataFields,
          compiled_fields: compiledFields,
          deleted_fields: deletedFields,
          id_runtime_kit: guidKitRuntime,
          id_promo: runtimekitPg.idPromo,
          codice_box: ref.codiceBox ?? '',
          foto_extra: ref.fotoExtra ?? [],
          group_elements: ref.groupElements ?? [],
          w_page: (ref as any).wPage,
          h_page: (ref as any).hPage,
          perc_ingombro: (ref as any).percIngombro,
          aspect_ratio: (ref as any).aspectRatio,
        });
      }
      await sostituisciReferenzeKit(guidKitRuntime, referenze);
      // Il webhook annuncia referenze gia salvate: parte solo dopo la sostituzione riuscita
      if (runtimekitPg.tipiDiExportInKit && runtimekitPg.tipiDiExportInKit.some((tipo: any) =>
        tipo.useWebhook && (tipo.webhookEvents === EVENTI_WEBHOOK.KIT_MATERIALE_ARRIVATO || tipo.webhookEvents === 'all'))) {
        try {
          await this.webhookService.scatenaEvento({
            evento: EVENTI_WEBHOOK.KIT_MATERIALE_ARRIVATO,
            dati: {
              referenze,
              kit: runtimekitPerWebhook
            },
            meta: {
              user_id: req.session.id_utente as string,
              source: 'webpliant',
              request_id: uuidv4()
            }
          });
        } catch (webhookError) {
          console.error("Errore durante l'invio del webhook:", webhookError);
        }
      }
      //FINE
      await fs.promises.unlink(file.path);
      if (!fileCercatoPerNome) {
        const result = await this.kitRuntimeService.insertNewFileRuntime(newFile);
        return { content: result, esito: true, error: "" };
      } else {
        const resultUpdate = await this.kitRuntimeService.updateSingleFileRuntime(newFile);
        return { content: resultUpdate, esito: true, error: "" };
      }
    } catch (error: any) {
      throw wrapAppError(error.message, {
        message: error.message,
        details: { error },
      });
    }
  }

  // ── PostgreSQL direct access helpers ────────────────────────────────

  private async getPromoInfo(id: string): Promise<{ nome: string; validita_dal: any; validita_al: any; stato: string }> {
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
      nome: promoValues.nome_promo,
      validita_dal: promoValues.validita_dal,
      validita_al: promoValues.validita_al,
      stato: promoValues.stato,
    };
  }

  private async getReferenzaById(id: string): Promise<ReferenzeIstanta> {
    try {
      const result = await Referenze.findOne({ where: { id }, raw: true });
      return result as unknown as ReferenzeIstanta;
    } catch (error: any) {
      throw wrapDatabaseError(new Error("Errore durante il recupero della referenza"), {
        message: "Errore durante il recupero della referenza",
        operation: 'findOne',
        entity: 'ReferenzeIstanta',
        details: { error }
      });
    }
  }

  private async updateReferenza(id: string, data: ReferenzeIstanta): Promise<any> {
    try {
      const result = await Referenze.update(data as any, { where: { id } });
      return result;
    } catch (error: any) {
      throw wrapDatabaseError(new Error("Errore durante l'aggiornamento della referenza"), {
        message: "Errore durante l'aggiornamento della referenza",
        operation: 'updateOne',
        entity: 'ReferenzeIstanta',
        details: { error }
      });
    }
  }
}
