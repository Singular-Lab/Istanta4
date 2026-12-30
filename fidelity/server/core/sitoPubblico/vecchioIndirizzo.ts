import type { RequestHandler, Response } from 'express';
import { HttpStatusCode } from '../../../lib/enums';
import { isUuid, percorsoIndirizzo } from '../../../lib/sitoWeb/percorsi';
import { log } from '../logger';
import { haAvutoEdizioni, trovaIndirizzo } from '../repositories/SitoPubblicoRepository';
import { idGdoCliente } from '../services/configPerGdo';
import { sitoInLinea } from '../services/sitoWeb/interruttore';
import { limitePagineSito } from './pagine';

/** I parametri dell'editor e delle sue prove: quelle pagine restano dove sono. */
const DELL_EDITOR = ['isEditor', 'debug', 'date', 'dataSelezionata'];

interface Volantino {
  idGdo: string;
  idCanale: string;
  idArea: string;
}

/** Il volantino chiesto, o null se deve rispondere la pagina di sempre: editor, id non validi, sito non in linea. */
async function volantinoChiesto(richiesta: string): Promise<Volantino | null> {
  const parametri = new URL(richiesta, 'http://sito.local').searchParams;
  const [idCanale, idArea] = [parametri.get('idCanale'), parametri.get('idArea')];
  if (DELL_EDITOR.some(parametro => parametri.has(parametro)) || !isUuid(idCanale) || !isUuid(idArea)) return null;
  const idGdo = await idGdoCliente();
  return idGdo && await sitoInLinea(idGdo) ? { idGdo, idCanale, idArea } : null;
}

/** L'indirizzo stabile di quell'insegna e area, o null se non ha mai avuto un'edizione. */
async function indirizzoNuovo({ idGdo, idCanale, idArea }: Volantino): Promise<string | null> {
  const indirizzo = await trovaIndirizzo(idGdo, { idCanale, idArea });
  return indirizzo && await haAvutoEdizioni(idGdo, idCanale, idArea) ? percorsoIndirizzo(indirizzo.percorso) : null;
}

/** Il controllo, o null se fallisce: il vecchio indirizzo risponde sempre. */
const oppureNiente = <T>(controllo: Promise<T | null>): Promise<T | null> => controllo.catch((errore: unknown) => {
  log.warn('Sito delle offerte: vecchio indirizzo non rimandato', { motivo: (errore as Error).message });
  return null;
});

const seInLinea: RequestHandler = async (req, res, next) => {
  res.locals.volantinoChiesto = await oppureNiente(volantinoChiesto(req.originalUrl));
  next(res.locals.volantinoChiesto ? undefined : 'route');
};

const rimanda: RequestHandler = async (_req, res: Response, next) => {
  const nuovo = await oppureNiente(indirizzoNuovo(res.locals.volantinoChiesto as Volantino));
  if (nuovo === null) return next();
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(HttpStatusCode.FOUND, nuovo);
};

/**
 * Il vecchio volantino pubblico (GET e HEAD di /webpliant/volantino), quello dei QR gia' stampati, quando
 * il sito delle offerte e' in linea: rimanda (302) all'indirizzo stabile della sua insegna e area, se hanno
 * avuto almeno un'edizione, anche con il volantino ritirato. In ogni altro caso, anche se il controllo
 * fallisce, risponde la pagina di sempre. server.ts lo monta prima del limite e del rendering WebPliant;
 * con il sito in linea conta nel limite delle sue pagine, con il sito spento in nessuno.
 */
export const rimandaVecchioIndirizzo: RequestHandler[] = [seInLinea, limitePagineSito, rimanda];
