import { altezza, isDentro, larghezza, raggruppa, superficie, type Area, type Pezzo } from './area';
import { sagomeDi } from './riconosci';
import { QUOTA_RICONOSCIMENTO, type ElementiPagina, type GraficaConosciuta } from './tipi';

/** Un testo che in copertina si legge solo da vicino, in punti. */
const TESTO_PICCOLO = 15;
/** Un titolo non ha tanto testo piccolo dentro: un riquadro per iscriversi o per WhatsApp sì. */
const TESTI_DI_SERVIZIO = 8;
/** Il testo di un riquadro è disegnato poco dopo il suo fondo, al massimo con un codice QR in mezzo. */
const SUBITO_DOPO = 150;

/** Le forme che fanno da fondo a molto testo piccolo. */
const riquadriConTestoPiccolo = (pezzi: readonly Pezzo[], pagina: ElementiPagina): Area[] => {
  const isPiccolo = ({ elemento, area }: Pezzo): boolean => elemento.tipo === 'testo' && altezza(area) < TESTO_PICCOLO;
  const intera = pagina.larghezza * pagina.altezza;
  return pezzi
    .filter(({ elemento, area }) => elemento.tipo === 'forma'
      && superficie(area) > intera * 0.012 && superficie(area) < intera * 0.3
      && larghezza(area) < pagina.larghezza * 0.6)
    .filter(fondo => pezzi.slice(fondo.posto + 1, fondo.posto + 1 + SUBITO_DOPO)
      .filter(pezzo => isPiccolo(pezzo) && isDentro(pezzo.area, fondo.area)).length >= TESTI_DI_SERVIZIO)
    .map(({ area }) => area);
};

/**
 * Dove sta in questa pagina una grafica che l'operatore ha detto di servizio. Le sue sagome si cercano
 * vicine fra loro: una sola, altrove, può essere una lettera del titolo.
 */
const zonaDellaGrafica = (pezzi: readonly Pezzo[], pagina: ElementiPagina, { segni }: GraficaConosciuta): Area[] => {
  const cercati = new Set(sagomeDi(segni));
  const trovati = pezzi.filter(({ elemento }) => elemento.segno !== null && cercati.has(elemento.segno));
  return raggruppa(trovati, pagina.larghezza * 0.05)
    .filter(gruppo => new Set(gruppo.pezzi.map(({ elemento }) => elemento.segno)).size >= cercati.size * QUOTA_RICONOSCIMENTO)
    .map(gruppo => gruppo.area);
};

/** Le zone della copertina in cui il titolo non può stare. */
export const zoneDiServizio = (pezzi: readonly Pezzo[], pagina: ElementiPagina, conosciute: readonly GraficaConosciuta[]): Area[] =>
  conosciute
    .map(grafica => zonaDellaGrafica(pezzi, pagina, grafica))
    .reduce((tutte, zone) => tutte.concat(zone), riquadriConTestoPiccolo(pezzi, pagina));
