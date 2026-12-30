import { SitoWebGdo } from '../../models/sito_web_gdo';
import { giornoDiRoma } from '../../utils/visibilitaWebpliant';
import { idGdoCliente } from '../configPerGdo';

/**
 * L'interruttore del sito web delle offerte, uno solo per tutti. Il sito e' della GDO del cliente
 * dell'installazione: senza cliente (CLIENT_ID vuoto o "default"), per un'altra GDO o senza data di
 * avvio e' spento, e pubblicazione, kit e vecchio WebPliant restano come prima.
 */

const dataDiAvvio = async (idGdo: string | null): Promise<string | null> => {
  if (!idGdo || idGdo !== await idGdoCliente()) return null;
  const riga = await SitoWebGdo.findByPk(idGdo, { attributes: ['data_avvio'], raw: true });
  return riga?.data_avvio ?? null;
};

/** Il sito ha una data di avvio, anche futura: nascono edizioni e indirizzi. */
export const sitoConfigurato = async (idGdo: string | null): Promise<boolean> =>
  (await dataDiAvvio(idGdo)) !== null;

/** La data di avvio e' arrivata, sul giorno di Roma: il sito mostra le offerte e il vecchio editor si ferma. */
export const sitoInLinea = async (idGdo: string | null): Promise<boolean> => {
  const avvio = await dataDiAvvio(idGdo);
  return avvio !== null && avvio <= giornoDiRoma(new Date());
};

/** Il giorno di apertura, se il sito e' configurato e deve ancora aprire. */
export const aperturaDelSito = async (idGdo: string | null): Promise<string | null> => {
  const avvio = await dataDiAvvio(idGdo);
  return avvio !== null && avvio > giornoDiRoma(new Date()) ? avvio : null;
};
