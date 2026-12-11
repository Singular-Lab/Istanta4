import { ABSOLUTE_PATH_TYPE } from '@enums/enums';
import { Colorize } from '@lib/colorize';
import { HttpException, HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import * as fs from 'fs';
import * as path from 'path';
import { validate as isUUID } from 'uuid';
import { AbsolutePaths } from './models/absolute_path.model';
import { Foto, FotoAttributes } from './models/foto.model';
import { Video } from './models/video.model';
// import { Formati } from './models/formati.model';
// di al compilatore di ignorare l'errore di importazione
// @ts-ignore

/** Le cartelle di absolute_paths senza le quali Olimpo non puo' accettare richieste. */
export const CARTELLE_OBBLIGATORIE: readonly string[] = [
  ABSOLUTE_PATH_TYPE.WEB,
  ABSOLUTE_PATH_TYPE.ARCHIVIO,
  ABSOLUTE_PATH_TYPE.VIDEO,
  ABSOLUTE_PATH_TYPE.MATERIALI,
];

/**
 * Percorso del file `nomeFile` dentro `cartella`, oppure null se il nome non e' un nome di file
 * semplice: vuoto, con un separatore di cartella (/ o \), con il carattere nullo, "." o "..",
 * oppure tale che il percorso risultante esca dalla cartella.
 */
export function percorsoNellaCartella(cartella: string, nomeFile: unknown): string | null {
  if (typeof nomeFile !== 'string' || nomeFile === '' || nomeFile === '.' || nomeFile === '..') return null;
  if (/[/\\\0]/.test(nomeFile)) return null;
  const radice = path.resolve(cartella);
  const percorso = path.resolve(radice, nomeFile);
  const relativo = path.relative(radice, percorso);
  if (relativo === '' || relativo === '..' || relativo.startsWith(`..${path.sep}`) || path.isAbsolute(relativo)) return null;
  return percorso;
}

@Injectable()
export class OlimpoService implements OnModuleInit {
  private PATH_WEB_ASSOLUTO: string;
  private PATH_ARCHIVIO_ASSOLUTO: string;
  private PATH_VIDEO_ASSOLUTO: string;
  /** Le cartelle attive di absolute_paths lette all'avvio, per tipo e per id (spec olimpo/processi-in-produzione). */
  private cartellePerTipo = new Map<string, AbsolutePaths>();
  private cartellePerId = new Map<string, AbsolutePaths>();

  constructor(
    @InjectModel(Foto) private readonly fotoModel: typeof Foto,
    @InjectModel(Video) private readonly videoModel: typeof Video,
    @InjectModel(AbsolutePaths)
    private readonly absolutePathsModel: typeof AbsolutePaths,
    // @InjectModel(Formati) private readonly formatiModel: typeof Formati,
  ) { }

  /**
   * Prima che il processo accetti richieste: le cartelle si leggevano nel costruttore senza await, e un
   * processo poteva rispondere con le cartelle ancora undefined (o morire per la promise non gestita).
   */
  async onModuleInit(): Promise<void> {
    await this.caricaCartelle();
  }

  /**
   * Legge una volta le cartelle attive di absolute_paths e le tiene per tutta la vita del processo.
   * Se manca una delle CARTELLE_OBBLIGATORIE lancia un errore che ferma l'avvio, con l'elenco.
   */
  async caricaCartelle(): Promise<void> {
    const righe = await this.absolutePathsModel.findAll({ where: { active: true } });
    const perTipo = new Map<string, AbsolutePaths>();
    const perId = new Map<string, AbsolutePaths>();
    for (const riga of righe) {
      if (!perTipo.has(riga.tipo)) perTipo.set(riga.tipo, riga);
      perId.set(riga.id, riga);
    }
    const mancanti = CARTELLE_OBBLIGATORIE.filter((tipo) => !perTipo.get(tipo)?.path);
    if (mancanti.length > 0) {
      throw new Error(`absolute_paths: mancano le cartelle attive ${mancanti.join(', ')}: Olimpo non puo' accettare richieste`);
    }
    this.cartellePerTipo = perTipo;
    this.cartellePerId = perId;
    this.PATH_WEB_ASSOLUTO = perTipo.get(ABSOLUTE_PATH_TYPE.WEB).path;
    this.PATH_ARCHIVIO_ASSOLUTO = perTipo.get(ABSOLUTE_PATH_TYPE.ARCHIVIO).path;
    this.PATH_VIDEO_ASSOLUTO = perTipo.get(ABSOLUTE_PATH_TYPE.VIDEO).path;
  }


  async creaFotoRecord(foto: Foto): Promise<Foto> {
    try {
      return await this.fotoModel.create(foto.toJSON());
    } catch (error) {
      console.error(error);
    }
  }

  async checkFileExistFromMD5(md5: string): Promise<Foto> {
    try {
      const existFileFromMD5 = await this.fotoModel.findOne({ where: { md5 } });
      if (!existFileFromMD5) {
        return null;
      }
      return existFileFromMD5;
    } catch (error) {
      console.error(error);
    }
  }

  // async rimuoviSfondoBianco(input: Uint8Array, threshold: number): Promise<Uint8Array> {
  //   return  wasmModule.remove_white_bg_wasm(input, threshold);
  // }


  async getAbsoluteFilePathFromId(id: string): Promise<string> {
    const inMemoria = this.cartellePerId.get(id);
    if (inMemoria) return inMemoria.path;
    try {
      // Niente sync() qui: la tabella la crea synchronize all'avvio, e una DDL a ogni richiesta pesa
      const absolutePath = await this.absolutePathsModel.findOne({
        where: { id: id },
      });
      if (!absolutePath) {
        throw new HttpException(
          `Absolute path for id ${id} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      return absolutePath.path;
    } catch (error) {
      console.error(error);
    }
  }
  /** La cartella attiva del tipo: quella letta all'avvio, altrimenti dal database. */
  async getAbsolutePathFromType(type: string): Promise<AbsolutePaths> {
    const inMemoria = this.cartellePerTipo.get(type);
    if (inMemoria) return inMemoria;
    try {
      const absolutePath = await this.absolutePathsModel.findOne({
        where: { tipo: type, active: true },
      });
      if (!absolutePath) {
        throw new HttpException(
          `Absolute path for type ${type} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      return absolutePath;
    } catch (error) {
      console.error(error);
    }
  }
  async getPathFotoArchivioFromID(id: string): Promise<string> {
    try {
      const foto = await this.fotoModel.findOne({ where: { id: id }, plain: true });
      if (!foto) {
        throw new HttpException(
          `Foto with id ${id} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      const pathAssoluto = await this.getAbsoluteFilePathFromId(
        foto.id_path_archivio,
      );
      if (!pathAssoluto) {
        throw new HttpException(
          `Absolute path for id ${foto.id_path_archivio} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      const pathCompleto = path.join(pathAssoluto, foto.file_name);
      return pathCompleto;
    } catch (error) {
      console.error(error);
      throw new HttpException(
        `Error getting path for id ${id}`,
        HttpStatus.INTERNAL_SERVER_ERROR, {
        cause: error
      });
    }
  }

  async getPathVideoFromID(id: string): Promise<string> {
    try {
      const video = await this.videoModel.findOne({ where: { id: id } });
      if (!video) {
        throw new HttpException(
          `Video with id ${id} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      const pathAssoluto = this.PATH_VIDEO_ASSOLUTO;
      if (!pathAssoluto) {
        throw new HttpException(
          `Absolute path for id ${video.id_path_video} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      const pathCompleto = path.join(pathAssoluto, video.file_name);
      return pathCompleto;
    } catch (error) {
      console.error(error);
      throw new HttpException(
        `Error getting path for id ${id}`,
        HttpStatus.INTERNAL_SERVER_ERROR, {
        cause: error
      });
    }
  }

  async getPathFotoWebFromID(id: string, perfomante?: boolean): Promise<string> {
    try {
      const foto = await this.fotoModel.findOne({ where: { id: id } });
      if (!foto) {
        throw new HttpException(
          `Foto with id ${id} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      const pathAssoluto = await this.getAbsoluteFilePathFromId(
        foto.id_path_web,
      );
      // const pathAssoluto = this.PATH_WEB_ASSOLUTO;
      if (!pathAssoluto) {
        throw new HttpException(
          `Absolute path for id ${foto.id_path_web} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      if (perfomante) {
        return path.join(pathAssoluto, foto.file_name_web_performante);
      } else {
        return path.join(pathAssoluto, foto.file_name_web);
      }
    } catch (error) {
      console.error(error);
      throw error;
    }
  }


  /**
   * Percorso di una foto della cartella web indicata per nome di file (guidIdDiretto di
   * getThumbNailOnDemand). Spec archiviazione-recupero-materiali, "Miniatura per nome di file
   * limitata alla cartella web": il nome arriva dalla richiesta, anche senza login, quindi deve
   * restare un nome semplice dentro la cartella web; altrimenti 400, prima di toccare il disco.
   */
  async getPathFotoWebFromFilename(fileName: string): Promise<string> {
    const pathAssoluto = this.PATH_WEB_ASSOLUTO;
    if (!pathAssoluto) {
      throw new HttpException(
        `Absolute path for id not found`,
        HttpStatus.NOT_FOUND,
      );
    }
    const percorso = percorsoNellaCartella(pathAssoluto, fileName);
    if (!percorso) {
      throw new HttpException('Nome del file non valido', HttpStatus.BAD_REQUEST);
    }
    return percorso;
  }

  async provaArray(): Promise<FileDataINDD[]> {
    try {
      const resultQuery = await this.fotoModel.findAll();
      const fileData: FileDataINDD[] = [];

      for (const foto of resultQuery) {
        const pathArchivio = await this.getPathFotoArchivioFromID(foto.id);
        const size = fs.readFileSync(pathArchivio).byteLength;
        fileData.push({
          id: foto.id,
          filename: foto.file_name,
          size: size,
          md5: foto.md5,
        });
      }
      return fileData;
    } catch (error) {
      console.error(error);
      throw error; // Rilancia l'errore per una migliore gestione degli errori
    }
  }
  async getInfoFotoEPathFromId(idFotoRecord: string) {
    try {
      // Verifica se l'ID è un UUID valido
      if (!isUUID(idFotoRecord)) {
        console.log(Colorize.bgRed(`ID: ${idFotoRecord}`));
        throw new HttpException('Invalid UUID format', HttpStatus.BAD_REQUEST);
      }
      else {
        console.log(Colorize.bgCyan(`ID: ${idFotoRecord}`));
      }

      const resultIntoFotoEPathFromId = await this.fotoModel.findByPk(idFotoRecord, { plain: true });
      if (resultIntoFotoEPathFromId != null) {
        const pathAssoluto = await this.getPathFotoArchivioFromID(resultIntoFotoEPathFromId.id);
        console.warn({
          path_completo: path.join(pathAssoluto),
          hash: resultIntoFotoEPathFromId.md5,
        });
        return {
          path_completo: path.join(pathAssoluto),
          hash: resultIntoFotoEPathFromId.md5,
        };
      } else {
        throw new HttpException('Nessuna foto corrisponde a questo id', HttpStatus.NOT_FOUND);
      }
    } catch (error) {
      console.error(error);
      throw error;
    }
  }
  async updateFotoRecord(foto: Foto | FotoAttributes): Promise<boolean> {
    try {

      const updateData = foto instanceof Foto ? foto.toJSON() : foto;

      // Verifica che l'ID sia valido
      if (!updateData.id) {
        console.error(Colorize.bgRed('ID mancante per aggiornamento foto'));
        return false;
      }

      // Verifica che il record esista prima dell'aggiornamento
      const existingRecord = await this.fotoModel.findByPk(updateData.id, { plain: true });
      if (!existingRecord) {
        console.error(Colorize.bgYellow(`Record non trovato per ID: ${updateData.id}`));
        return false;
      }

      // Esegui l'aggiornamento
      const result = await this.fotoModel.update(updateData, {
        where: { id: updateData.id },
        returning: true // Restituisce i record aggiornati (supportato da PostgreSQL)
      });
      const updatedCount = result[0];

      if (updatedCount === 0) {
        console.error(Colorize.bgRed(`Nessun record aggiornato per ID: ${updateData.id}`));
        return false;
      }

      console.log(Colorize.bgGreen(`Aggiornati ${updatedCount} record per ID: ${updateData.id}`));
      return true;
    } catch (error) {
      console.error(Colorize.bgRed('Errore durante updateFotoRecord:'), error);
      throw error; // Rilancia l'errore per gestirlo nel chiamante
    }
  }
  async getFotoFromId(id: string): Promise<Foto> {
    try {
      const foto = await this.fotoModel.findOne({ where: { id: id } });
      if (!foto) {
        throw new HttpException(
          `Foto with id ${id} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      return foto;
    }
    catch (error) {

      console.error(error);
      return null;
    }
  }

  async getAllFoto(): Promise<Foto[]> {
    try {
      return await this.fotoModel.findAll();
    }
    catch (error) {
      console.error(error);
    }
  }
  async getFotoFromNomeFileEWebPathid(nomeFile: string, idWebPath: string): Promise<Foto> {
    try {
      const foto = await this.fotoModel.findOne({
        where: { file_name_web: nomeFile, id_path_web: idWebPath },
      });
      if (!foto) {
        throw new HttpException(
          `Foto with file name ${nomeFile} not found`,
          HttpStatus.NOT_FOUND,
        );
      }
      return foto;
    } catch (error) {
      console.error(error);
    }
  }

  // async getFormati(): Promise<Formati[]> {
  //   return await this.formatiModel.findAll();
  // }
}



interface FileDataINDD {
  id: string;
  filename: string;
  size: number;
  md5: string;
}
