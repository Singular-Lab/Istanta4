import { createHmac } from 'node:crypto';
import { HttpStatusCode } from '../../../../lib/enums';
import { ApplicationError, BadRequestError, NotFoundError } from '../../../../lib/errors';
import type { ImmagineCaricata } from '../../../../lib/sitoWeb/tipi';
import config from '../../config';
import { idGdoCliente } from '../configPerGdo';

/** Quello che le richieste della pagina Sito web hanno in comune: gli errori e le immagini caricate dalla GDO. */

export const richiestaNonValida = (message: string) => new BadRequestError({ message });

/** Lancia il problema trovato dal validatore, se c'e': dopo, il corpo ha la forma del suo tipo. */
export function richiedi(problema: string | null): void {
  if (problema) throw richiestaNonValida(problema);
}

const conflitto = (code: string, message: string) => new ApplicationError({ name: 'SitoWebConflitto', code, message, httpStatus: HttpStatusCode.CONFLICT });

export const versioneSuperata = () =>
  conflitto('SITO_WEB_VERSIONE_SUPERATA', 'Il sito web è stato modificato nel frattempo. Ricarica la pagina e ripeti la modifica.');

/** Con un codice suo: qui non ha salvato un'altra persona, e riprovare senza ripetere la scelta non basta. */
export const capitoloSuperato = () =>
  conflitto('SITO_WEB_CAPITOLO_SUPERATO', 'Il volantino è stato letto di nuovo nel frattempo e una sezione che hai nascosto o limitato non c\'è più. Controlla le sezioni e ripeti la scelta.');

/** Un blocco spostato fra una promozione e tutte, deciso a meta': riprovare non basta, quindi non e' un conflitto. */
export const bloccoSpostato = (message: string) => new ApplicationError({
  name: 'SitoWebBloccoSpostato', code: 'SITO_WEB_BLOCCO_SPOSTATO', message, httpStatus: HttpStatusCode.UNPROCESSABLE_ENTITY,
});

/**
 * L'id pubblico di un'immagine caricata, ricavato dal guid di Olimpo e dalla GDO del cliente: dice da solo,
 * senza una tabella, che l'immagine e' passata da caricaImmagine, e non fa risalire al guid.
 */
export async function idImmagine(guid: string): Promise<string> {
  const firma = createHmac('sha256', config.SESSION_SECRET).update(`sito-web-immagine:${await idGdoCliente() ?? ''}:${guid}`).digest('hex');
  return firma.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');
}

/** Uno stile o una regia usano solo le immagini caricate da qui, mai un altro file di Olimpo. */
export async function richiediImmaginiCaricate(immagini: readonly ImmagineCaricata[]): Promise<void> {
  for (const { id, guid } of immagini) {
    if (id !== await idImmagine(guid)) {
      throw new NotFoundError({ message: "Un'immagine non è fra quelle caricate per il sito: caricala di nuovo.", entityType: 'sito_web', entityId: id });
    }
  }
}
