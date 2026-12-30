import { giornoDellaSettimana } from '../../pianificazione/lineaDelTempo';
import { rispettaRegola, validitaOfferta } from '../offerte';
import type { IsRiservato, IsVisibile, Ricorrenza } from './tipi';

const ricorre = (ricorrenza: Ricorrenza, oggi: string): boolean => {
  switch (ricorrenza.tipo) {
    case 'settimana':
      return ricorrenza.giorni.indexOf(giornoDellaSettimana(oggi)) !== -1;
    case 'mese':
      return ricorrenza.giorni.indexOf(Number(oggi.slice(8))) !== -1;
    case 'anno': {
      const { dal, al } = ricorrenza;
      const giorno = oggi.slice(5);
      // Con la fine prima dell'inizio il periodo passa dal 31 dicembre
      return dal <= al ? giorno >= dal && giorno <= al : giorno >= dal || giorno <= al;
    }
    default:
      return false;
  }
};

const ammette = (elenco: readonly string[], id: string | null): boolean => elenco.length === 0 || (id !== null && elenco.indexOf(id) !== -1);

/** Le date del contenuto seguono oggi, quelle delle offerte il giorno del volantino. */
export const isVisibile: IsVisibile = ({ dal, al, ricorrenza, insegne, aree, puntiVendita, seOfferte }, contesto, offerte) => {
  const { oggi, giorno, idCanale, idArea, idPuntoVendita } = contesto;
  return (dal === null || oggi >= dal)
    && (al === null || oggi <= al)
    && (ricorrenza === null || ricorre(ricorrenza, oggi))
    && ammette(insegne, idCanale)
    && ammette(aree, idArea)
    && ammette(puntiVendita, idPuntoVendita)
    && (seOfferte === null || offerte.some(offerta => validitaOfferta(offerta, giorno) === 'valida' && rispettaRegola(offerta, seOfferte)));
};

export const isRiservato: IsRiservato = ({ puntiVendita }) => puntiVendita.length > 0;
