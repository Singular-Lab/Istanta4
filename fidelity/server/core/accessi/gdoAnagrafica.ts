import type { Request, Response } from 'express';
import type { TIPO_UTENTI } from '../../../lib/enums';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../../lib/errors';
import { idGdoCliente } from '../services/configPerGdo';
import { gdoOperativaPerRichiesta, operaPerPiuGdo } from './contestoAccesso';

/**
 * La GDO di aree, canali e combinazioni: una regola sola per le tre voci, in lettura e in scrittura.
 */

const operaPerPiuGdoLaRichiesta = (req: Request): boolean => operaPerPiuGdo(req.session?.tipo_utente as TIPO_UTENTI | undefined);

/**
 * GDO su cui lavora la richiesta. Superadmin e Agenzia possono indicarla; se non la indicano e non ne
 * hanno una propria vale quella del cliente, come nelle Impostazioni. null: l'utente non ha una GDO.
 */
export const gdoAnagraficaPerRichiesta = async (req: Request, res: Response, gdoRichiesta?: unknown): Promise<string | null> => {
  const idGdo = await gdoOperativaPerRichiesta(req, res, gdoRichiesta);
  if (idGdo) return idGdo;
  return operaPerPiuGdoLaRichiesta(req) ? idGdoCliente() : null;
};

/**
 * GDO del sito web delle offerte. Con un cliente nell'installazione e' sempre la sua, per tutti i ruoli, e
 * chiederne un'altra vale come chiedere una GDO che non esiste. Senza cliente, gdoAnagraficaPerRichiesta.
 */
export const gdoDelSito = async (req: Request, res: Response, gdoRichiesta?: unknown): Promise<string | null> => {
  const cliente = await idGdoCliente();
  if (!cliente) return gdoAnagraficaPerRichiesta(req, res, gdoRichiesta);
  if (typeof gdoRichiesta === 'string' && gdoRichiesta !== '' && gdoRichiesta.toLowerCase() !== cliente.toLowerCase()) {
    throw new NotFoundError({ message: 'GDO non trovata.', entityType: 'gdo', entityId: gdoRichiesta });
  }
  return cliente;
};

/** Come gdoDelSito, per le rotte che senza una GDO non hanno niente da rispondere. */
export const gdoDelSitoObbligatoria = async (req: Request, res: Response, gdoRichiesta?: unknown): Promise<string> => {
  const idGdo = await gdoDelSito(req, res, gdoRichiesta);
  if (!idGdo) throw new BadRequestError({ message: 'Nessuna GDO per il sito web: il tuo utente non è associato a nessuna GDO.' });
  return idGdo;
};

/**
 * GDO con cui salvare una voce, da stabilire prima di scrivere su Istanta: se manca, l'errore non deve
 * lasciare la voce solo di la'. Una voce esistente conserva la sua GDO, qualunque cosa arrivi nella
 * richiesta, e un utente che lavora per una sola GDO non modifica le voci di un'altra.
 */
export const gdoPerSalvataggio = async (
  req: Request,
  res: Response,
  { richiesta, esistente }: { richiesta?: unknown; esistente?: string | null }
): Promise<string> => {
  if (esistente) {
    const daServizio = res.locals?.authVia === 'bearer' || res.locals?.authVia === 'internal';
    if (!daServizio && !operaPerPiuGdoLaRichiesta(req)) {
      const propria = await gdoOperativaPerRichiesta(req, res);
      if (propria?.toLowerCase() !== esistente.toLowerCase()) {
        throw new ForbiddenError({ message: 'Non puoi modificare aree, canali o combinazioni di un\'altra GDO.' });
      }
    }
    return esistente;
  }

  const idGdo = await gdoAnagraficaPerRichiesta(req, res, richiesta);
  if (!idGdo) {
    throw new BadRequestError({ message: 'GDO non specificata: il tuo utente non è associato a nessuna GDO.' });
  }
  return idGdo;
};
