import type { RequestHandler } from 'express';
import { HttpStatusCode } from '../../../lib/enums';
import { isUuid, percorsoIndirizzo, RADICE_SITO } from '../../../lib/sitoWeb/percorsi';
import { log } from '../logger';
import { haAvutoEdizioni, trovaIndirizzo } from '../repositories/SitoPubblicoRepository';
import { idGdoCliente } from '../services/configPerGdo';
import { sitoInLinea } from '../services/sitoWeb/interruttore';
import { inviaMessaggio, limitePagineSito } from './pagine';

/** Tutto cio' che era pubblico del vecchio WebPliant: volantino, ricette, ricerca, lista e lettore di codici. */
export const PERCORSI_VECCHIO_WEBPLIANT = ['/webpliant', /^\/webpliant\//i];

/** Dove rimanda un vecchio indirizzo, o null se il sito delle offerte non e' in linea. */
async function indirizzoNuovo(richiesta: string): Promise<string | null> {
  const idGdo = await idGdoCliente();
  if (!idGdo || !await sitoInLinea(idGdo)) return null;
  const parametri = new URL(richiesta, 'http://sito.local').searchParams;
  const [idCanale, idArea] = [parametri.get('idCanale'), parametri.get('idArea')];
  if (!isUuid(idCanale) || !isUuid(idArea)) return RADICE_SITO;
  const indirizzo = await trovaIndirizzo(idGdo, { idCanale, idArea });
  return indirizzo && await haAvutoEdizioni(idGdo, idCanale, idArea) ? percorsoIndirizzo(indirizzo.percorso) : RADICE_SITO;
}

const rispondi: RequestHandler = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const nuovo = await indirizzoNuovo(req.originalUrl);
    if (nuovo !== null) return res.redirect(HttpStatusCode.FOUND, nuovo);
    res.status(HttpStatusCode.GONE);
    inviaMessaggio(res, 'Questo volantino non è più disponibile.');
  } catch (errore) {
    // Un guasto passa: un 410 direbbe ai motori di ricerca che la pagina non torna
    log.warn('Vecchio indirizzo WebPliant: sito delle offerte non letto', { motivo: (errore as Error).message });
    res.status(HttpStatusCode.SERVICE_UNAVAILABLE);
    inviaMessaggio(res, 'Il volantino non è raggiungibile. Riprova fra qualche minuto.');
  }
};

/**
 * I vecchi indirizzi pubblici del WebPliant (GET e HEAD di /webpliant e di cio' che sta sotto), quelli dei QR
 * gia' stampati. Il vecchio volantino non esiste piu': con il sito delle offerte in linea rimandano (302)
 * all'indirizzo stabile della loro insegna e area, se hanno avuto almeno un'edizione, e altrimenti all'ingresso
 * del sito. Senza sito in linea rispondono 410, senza leggere ne' mostrare dati. Contano nel limite per IP
 * delle pagine del sito.
 */
export const rispondiVecchioIndirizzo: RequestHandler[] = [limitePagineSito, rispondi];
