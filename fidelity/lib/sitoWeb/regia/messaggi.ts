import { aggiungiGiorni } from '../../pianificazione/lineaDelTempo';
import { testoPrezzo, validitaOfferta } from '../offerte';
import { testoGiorno, testoPeriodo } from '../percorsi';
import type { OffertaRitoccata } from '../tipi';
import { offerteInApertura } from './regia';
import type { MessaggiPronti, MessaggioPronto } from './tipi';

const OFFERTE_IN_UN_MESSAGGIO = 3;

/**
 * Un'offerta che si può scrivere senza il volantino davanti: il prezzo è stampato e certo, non chiede punti,
 * e vale dal primo all'ultimo giorno di cui parla il messaggio.
 */
const raccontabile = ({ dal, al }: { dal: string; al: string }) => (offerta: OffertaRitoccata): boolean =>
  offerta.prezzo !== null && !offerta.prezzoIncerto && offerta.punti === null
  && [dal, al].every(giorno => validitaOfferta(offerta, giorno) === 'valida');

/** "Pasta di prova, Marca, 500 g: 0,89 € al pezzo con la carta (massimo 2 pezzi)": ogni limite sta accanto al prezzo. */
const testoOfferta = ({ nome, marca, tipo, formato, prezzo, unita, conCarta, condizioni, nota }: OffertaRitoccata): string => {
  const limiti = [...condizioni, nota].filter(Boolean).join(', ');
  return `${[nome, marca, tipo, formato].filter(Boolean).join(', ')}: ${testoPrezzo(prezzo ?? 0, unita)}${conCarta ? ' con la carta' : ''}${limiti && ` (${limiti})`}`;
};

export const messaggiPronti: MessaggiPronti = ({ insegna, titolo, dal, al, offerte, url }) => {
  // Il punto lo mette la frase
  const nome = titolo?.trim().replace(/\.$/, '');
  const messaggio = (tipo: MessaggioPronto['tipo'], giorno: string, apertura: string, validita: string, periodo: { dal: string; al: string }): MessaggioPronto => {
    const certe = offerte.filter(raccontabile(periodo));
    const righe = offerteInApertura(certe, periodo.dal)
      .slice(0, OFFERTE_IN_UN_MESSAGGIO)
      .map(id => certe.find(offerta => offerta.id === id))
      .map(offerta => (offerta ? testoOfferta(offerta) : ''));
    return { tipo, giorno, testo: [`${apertura} ${insegna}${nome ? `: ${nome}` : ''}.`, validita, ...righe, url].filter(Boolean).join('\n') };
  };

  const tutto = { dal, al };
  const vigilia = aggiungiGiorni(al, -1);
  const messaggi = [
    messaggio('anticipazione', aggiungiGiorni(dal, -1), 'Da domani le nuove offerte', `Valide ${testoPeriodo(dal, al)}.`, tutto),
    messaggio('partenza', dal, 'Cominciano oggi le offerte', `Valide ${testoPeriodo(dal, al)}.`, tutto),
  ];
  // Una promozione di uno o due giorni finisce quando il messaggio di partenza è appena arrivato
  if (vigilia > dal) {
    messaggi.push(messaggio('ultimi-giorni', vigilia, 'Ultimi due giorni per le offerte', `Valide oggi e domani, fino ${testoGiorno('al', al)}.`, { dal: vigilia, al }));
  }
  return messaggi;
};
