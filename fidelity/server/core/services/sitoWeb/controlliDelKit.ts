import { ETICHETTA_SEGNALE, type Impedimento, type Segnale, type Semaforo } from '../../../../lib/sitoWeb/tipi';
import { scontoDaiPrezzi } from '../../utils/referenzaStampata';
import type { BoxWeb, OfferteLette } from './offerteWeb';

/**
 * Il semaforo di un kit per il sito. Il rosso ferma l'edizione, il giallo dice solo cosa conviene guardare:
 * ogni segnale conta i box, e le meccaniche in cui barrato e sconto non si riferiscono a un pezzo solo non
 * si controllano. Funzione pura.
 */

/** Differenza in punti fra sconto stampato e calcolato: sotto, e' un arrotondamento. */
const TOLLERANZA_SCONTO = 1;

/** Una cifra di controllo sbagliata; gli altri testi e i codici interni (prefisso 2) non sono EAN da controllare. */
function eanErrato(ean: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(ean) || ean.startsWith('2')) return false;
  const cifre = [...ean].map(Number).reverse();
  const somma = cifre.slice(1).reduce((totale, cifra, indice) => totale + cifra * (indice % 2 === 0 ? 3 : 1), 0);
  return (10 - (somma % 10)) % 10 !== cifre[0];
}

function scontoDiverso({ offerta, controlli }: BoxWeb): boolean {
  const calcolato = scontoDaiPrezzi(offerta.prezzo, offerta.barrato);
  // Con piu' sconti stampati (per tutti e con la carta) non si sa quale confrontare
  if (calcolato === null || controlli.scontiStampati.length !== 1) return false;
  return Math.abs(controlli.scontiStampati[0] - calcolato) > TOLLERANZA_SCONTO;
}

const SEGNALI: Readonly<Record<Segnale, (box: BoxWeb) => boolean>> = {
  'prezzo-illeggibile': ({ controlli }) => controlli.prezzoIlleggibile,
  'riquadro-assente': ({ posizione }) => !posizione?.riquadro,
  'barrato-non-maggiore': ({ offerta, controlli }) =>
    controlli.confrontabile && offerta.prezzo !== null && offerta.barrato !== null && offerta.barrato <= offerta.prezzo,
  'sconto-diverso': box => box.controlli.confrontabile && scontoDiverso(box),
  'ean-errato': ({ controlli }) => controlli.ean.some(eanErrato),
  // Un box senza prodotto (una testata, una nota) non ha una foto da mettere
  'foto-mancante': ({ offerta, chiavi }) => chiavi.length > 0 && offerta.foto.length === 0,
};

/** Le offerte nominate per ogni segnale: bastano per cominciare, senza un elenco di centinaia. */
const ESEMPI = 5;

const nomeDelBox = ({ offerta, posizione }: BoxWeb): string =>
  `${offerta.nome}${posizione ? ` (pagina ${posizione.pagina})` : ''}`;

export function controlliDelKit({ box, offerte, conPdf, altraGdo }: Pick<OfferteLette, 'box' | 'offerte'> & {
  conPdf: boolean;
  /** Area e canale non sono della stessa GDO. */
  altraGdo: boolean;
}): Semaforo {
  const impedimenti: Impedimento[] = [
    ...(offerte.length === 0 ? ['nessun-box' as const] : []),
    ...(conPdf ? [] : ['nessun-pdf' as const]),
    ...(altraGdo ? ['altra-gdo' as const] : []),
  ];
  if (impedimenti.length > 0) return { colore: 'rosso', impedimenti };

  const segnali = (Object.keys(ETICHETTA_SEGNALE) as Segnale[])
    .map(tipo => {
      const trovati = box.filter(SEGNALI[tipo]);
      return { tipo, quanti: trovati.length, esempi: [...new Set(trovati.map(nomeDelBox))].slice(0, ESEMPI) };
    })
    .filter(({ quanti }) => quanti > 0);
  return segnali.length > 0 ? { colore: 'giallo', segnali } : { colore: 'verde' };
}
