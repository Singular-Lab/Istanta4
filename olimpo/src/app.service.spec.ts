import { HttpException, HttpStatus } from '@nestjs/common';
import * as path from 'path';
import { OlimpoService, percorsoNellaCartella } from './app.service';

/*
 * Le cartelle di absolute_paths lette prima che il processo accetti richieste
 * (spec olimpo/processi-in-produzione). Prima si leggevano nel costruttore senza await e con una
 * DDL (sync) a ogni chiamata: un processo poteva rispondere con le cartelle undefined.
 */

const riga = (tipo: string, active = true) => ({ id: `id-${tipo}`, tipo, path: `/dati/${tipo.toLowerCase()}`, active });

const servizioCon = (righe: Array<ReturnType<typeof riga>>) => {
  const absolutePathsModel = {
    findAll: jest.fn(async ({ where }: { where: { active: boolean } }) => righe.filter((r) => r.active === where.active)),
    findOne: jest.fn(async ({ where }: { where: { tipo?: string; id?: string } }) =>
      righe.find((r) => r.active && (r.tipo === where.tipo || r.id === where.id)) ?? null
    ),
    sync: jest.fn(),
  };
  const servizio = new OlimpoService({} as any, {} as any, absolutePathsModel as any);
  return { servizio, absolutePathsModel };
};

describe('OlimpoService: cartelle di absolute_paths', () => {
  const TUTTE = ['WEB', 'ARCHIVIO', 'VIDEO', 'MATERIALI'].map((tipo) => riga(tipo));

  it('le legge una volta all\'avvio e poi le restituisce senza toccare il database', async () => {
    const { servizio, absolutePathsModel } = servizioCon(TUTTE);

    await servizio.onModuleInit();
    const web = await servizio.getAbsolutePathFromType('WEB');
    const materiali = await servizio.getAbsolutePathFromType('MATERIALI');
    const archivio = await servizio.getAbsoluteFilePathFromId('id-ARCHIVIO');

    expect(web.path).toBe('/dati/web');
    expect(materiali.path).toBe('/dati/materiali');
    expect(archivio).toBe('/dati/archivio');
    expect(absolutePathsModel.findAll).toHaveBeenCalledTimes(1);
    expect(absolutePathsModel.findOne).not.toHaveBeenCalled();
    expect(absolutePathsModel.sync).not.toHaveBeenCalled();
  });

  it('se manca una cartella obbligatoria ferma l\'avvio dicendo quali mancano', async () => {
    const { servizio } = servizioCon([riga('WEB'), riga('ARCHIVIO'), riga('VIDEO', false)]);

    await expect(servizio.onModuleInit()).rejects.toThrow('absolute_paths: mancano le cartelle attive VIDEO, MATERIALI');
  });

  it('un tipo non letto all\'avvio si cerca nel database, senza sync', async () => {
    const { servizio, absolutePathsModel } = servizioCon([...TUTTE, riga('ALTRO')]);

    const altro = await servizio.getAbsolutePathFromType('ALTRO');

    expect(altro.path).toBe('/dati/altro');
    expect(absolutePathsModel.findOne).toHaveBeenCalledTimes(1);
    expect(absolutePathsModel.sync).not.toHaveBeenCalled();
  });
});

/*
 * Le letture delle foto a ogni richiesta (getThumbNailOnDemand, getFotoOnDemand, getInfoMassivo...).
 * Prima ognuna faceva anche una DDL sync() sul database; le tabelle le crea synchronize all'avvio.
 */
describe('OlimpoService: letture delle foto senza sync', () => {
  const TUTTE = ['WEB', 'ARCHIVIO', 'VIDEO', 'MATERIALI'].map((tipo) => riga(tipo));
  const FOTO = { id: 'f1', id_path_web: 'id-WEB', id_path_archivio: 'id-ARCHIVIO', file_name: 'foto.tif', file_name_web: 'foto.webp', file_name_web_performante: 'foto_p.webp', md5: 'abc' };

  const servizio = async () => {
    const fotoModel = {
      findOne: jest.fn(async ({ where }: { where: { id?: string } }) => (where.id === FOTO.id ? FOTO : null)),
      findAll: jest.fn(async () => [FOTO]),
      sync: jest.fn(),
    };
    const videoModel = { findOne: jest.fn(async () => ({ id: 'v1', file_name: 'video.mp4' })), sync: jest.fn() };
    const absolutePathsModel = {
      findAll: jest.fn(async () => TUTTE),
      findOne: jest.fn(async () => null),
      sync: jest.fn(),
    };
    const olimpo = new OlimpoService(fotoModel as any, videoModel as any, absolutePathsModel as any);
    await olimpo.onModuleInit();
    return { olimpo, fotoModel, videoModel };
  };

  it('trova i percorsi di foto e video con le sole query, senza sync', async () => {
    const { olimpo, fotoModel, videoModel } = await servizio();

    expect(await olimpo.getPathFotoWebFromID('f1')).toBe('/dati/web/foto.webp');
    expect(await olimpo.getPathFotoWebFromID('f1', true)).toBe('/dati/web/foto_p.webp');
    expect(await olimpo.getPathFotoArchivioFromID('f1')).toBe('/dati/archivio/foto.tif');
    expect(await olimpo.getFotoFromId('f1')).toEqual(FOTO);
    expect(await olimpo.getPathVideoFromID('v1')).toBe('/dati/video/video.mp4');

    expect(fotoModel.sync).not.toHaveBeenCalled();
    expect(videoModel.sync).not.toHaveBeenCalled();
  });
});

/*
 * Miniatura per nome di file (guidIdDiretto di getThumbNailOnDemand): spec
 * archiviazione-recupero-materiali, "Miniatura per nome di file limitata alla cartella web".
 * Il nome arriva dalla richiesta, anche senza login: deve restare dentro la cartella web.
 */
describe('percorsoNellaCartella', () => {
  const CARTELLA = path.resolve('/dati/web');

  it.each(['abc.webp', '3f2a1c4e-8b7d-4e21-9a6f-0c5b2d7e9f10.png', 'nome con spazi.jpg', '..foto.webp', 'foto..webp'])(
    'accetta il nome di file semplice %p',
    (nome) => {
      expect(percorsoNellaCartella(CARTELLA, nome)).toBe(path.join(CARTELLA, nome));
    },
  );

  it.each([
    ['la cartella superiore', '..'],
    ['la cartella stessa', '.'],
    ['un nome vuoto', ''],
    ['un percorso che risale', '../../archivio/foto.jpg'],
    ['un percorso che risale con la barra rovesciata', '..\\..\\archivio\\foto.jpg'],
    ['una sottocartella', 'sotto/foto.webp'],
    ['un percorso assoluto', '/etc/passwd'],
    ['il carattere nullo', 'foto.webp\0.png'],
    ['un valore che non è un testo', ['foto.webp']],
  ])('rifiuta %s', (_caso, nome) => {
    expect(percorsoNellaCartella(CARTELLA, nome)).toBeNull();
  });
});

describe('OlimpoService.getPathFotoWebFromFilename', () => {
  const TUTTE = ['WEB', 'ARCHIVIO', 'VIDEO', 'MATERIALI'].map((tipo) => riga(tipo));

  const servizio = async () => {
    const absolutePathsModel = { findAll: jest.fn(async () => TUTTE), findOne: jest.fn(async () => null), sync: jest.fn() };
    const olimpo = new OlimpoService({} as any, {} as any, absolutePathsModel as any);
    await olimpo.onModuleInit();
    return olimpo;
  };

  it('restituisce il percorso del file nella cartella web', async () => {
    const olimpo = await servizio();

    expect(await olimpo.getPathFotoWebFromFilename('abc.webp')).toBe(path.resolve('/dati/web', 'abc.webp'));
  });

  it('un nome che esce dalla cartella web è una richiesta non valida', async () => {
    const olimpo = await servizio();

    const errore = await olimpo.getPathFotoWebFromFilename('../archivio/foto.tif').catch((e: unknown) => e);

    expect(errore).toBeInstanceOf(HttpException);
    expect((errore as HttpException).getStatus()).toBe(HttpStatus.BAD_REQUEST);
  });
});
