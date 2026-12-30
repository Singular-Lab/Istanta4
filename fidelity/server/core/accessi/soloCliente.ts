import type { Response } from 'express';
import { idGdoCliente } from '../services/configPerGdo';

/**
 * Un'installazione con un cliente mostra solo la sua GDO, a tutti i ruoli e anche con il sito web spento.
 * null quando non c'e' niente da restringere: senza cliente, con la GDO del cliente non ancora nel database
 * (un'installazione nuova resterebbe senza elenchi) e per le chiamate di servizio, che ricevono le risposte
 * di sempre.
 */
export const clienteDaMostrare = async (res: Response): Promise<string | null> => {
  const daServizio = res.locals.authVia === 'bearer' || res.locals.authVia === 'internal';
  return daServizio ? null : idGdoCliente();
};

/** Gli id delle GDO sono salvati anche come testo libero (workspace, promozioni): maiuscole e minuscole non contano. */
export const stessaGdo = (idGdo: string | null | undefined, cliente: string): boolean =>
  idGdo?.toLowerCase() === cliente.toLowerCase();

/** Le sole voci della GDO del cliente; tutte quando non c'e' niente da restringere. */
export const soloDelCliente = async <T>(
  res: Response,
  voci: T[],
  gdoDella: (voce: T) => string | null | undefined
): Promise<T[]> => {
  const cliente = await clienteDaMostrare(res);
  return cliente ? voci.filter(voce => stessaGdo(gdoDella(voce), cliente)) : voci;
};
