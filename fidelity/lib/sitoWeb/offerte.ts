import type { MeccanicaRegola, OrdineOfferte, RegolaOfferte } from './regia/tipi';
import type { CalcolaValidita, OffertaPubblica, UnitaPrezzo } from './tipi';

/** Le date proprie di un'offerta nel giorno; senza date proprie vale quella del volantino, che chi chiama ha già guardato. */
export const validitaOfferta: CalcolaValidita = ({ dal, al }, giorno) => {
  if (dal !== null && giorno < dal) return 'futura';
  return al !== null && giorno > al ? 'terminata' : 'valida';
};

const HA_MECCANICA: Readonly<Record<MeccanicaRegola, (offerta: OffertaPubblica) => boolean>> = {
  carta: offerta => offerta.conCarta,
  sottocosto: offerta => offerta.sottocosto,
  punti: offerta => offerta.punti !== null,
  multipla: offerta => offerta.etichettaMeccanica !== null,
};

/** L'offerta ha tutte le condizioni della regola; un valore che non è stampato non le soddisfa mai. */
export const rispettaRegola = (offerta: OffertaPubblica, { reparto, meccanica, scontoMinimo, prezzoMassimo }: RegolaOfferte): boolean =>
  (reparto === null || offerta.reparto === reparto)
  && (meccanica === null || HA_MECCANICA[meccanica](offerta))
  && (scontoMinimo === null || (offerta.sconto !== null && offerta.sconto >= scontoMinimo))
  && (prezzoMassimo === null || (offerta.prezzo !== null && offerta.prezzo <= prezzoMassimo));

/** Chi non ha il valore va in fondo; a parità resta l'ordine del volantino. */
export const CONFRONTO_OFFERTE: Readonly<Record<OrdineOfferte, (a: OffertaPubblica, b: OffertaPubblica) => number>> = {
  volantino: () => 0,
  sconto: (a, b) => (b.sconto ?? -1) - (a.sconto ?? -1),
  prezzo: (a, b) => (a.prezzo ?? Number.MAX_VALUE) - (b.prezzo ?? Number.MAX_VALUE),
};

const UNITA: Readonly<Record<UnitaPrezzo, string>> = { pezzo: 'al pezzo', kg: 'al kg', etto: "all'etto" };

/** "1.299,00 € al pezzo". Scritto a mano: Intl può dare un testo diverso sul server e nel browser. */
export const testoPrezzo = (prezzo: number, unita: UnitaPrezzo): string => {
  const [euro, centesimi] = prezzo.toFixed(2).split('.');
  return `${euro.replace(/\B(?=(\d{3})+$)/g, '.')},${centesimi} € ${UNITA[unita]}`;
};
