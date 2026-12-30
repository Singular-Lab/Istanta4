import { inPunti, pezziDi, superficie, type Area } from './area';
import { coloreDellaPagina, coloreDi, colorePrevalente, stratoDietro } from './colori';
import { BIANCO, contrasto, QUASI_NERO } from './contrasto';
import type { ElementiPagina, LeggiFondo, Sfumatura } from './tipi';

/** Nel PDF una sfumatura ha anche duecento fermate: in una pagina web ne bastano poche. */
const FERMATE = 6;

const semplifica = ({ angolo, fermate }: Sfumatura): Sfumatura => ({
  angolo,
  fermate: fermate.length <= FERMATE ? fermate
    : Array.from({ length: FERMATE }, (_, i) => fermate[Math.round(i * (fermate.length - 1) / (FERMATE - 1))]),
});

/** Senza un titolo si guarda dove di solito sta: al centro, sotto l'insegna. */
const zonaDelTitolo = ({ larghezza, altezza }: ElementiPagina): Area =>
  ({ x0: larghezza * 0.3, y0: altezza * 0.28, x1: larghezza * 0.7, y1: altezza * 0.42 });

/** Un fondo occupa almeno un quinto della pagina: un bollino dietro il titolo non lo è. */
const QUOTA_DI_UN_FONDO = 0.2;

export const leggiFondo: LeggiFondo = (copertina, { titolo }) => {
  const pezzi = pezziDi(copertina);
  const intera = copertina.larghezza * copertina.altezza;
  const suoi = new Set(titolo?.elementi ?? []);
  const colore = colorePrevalente(pezzi.filter(({ elemento }) => suoi.has(elemento.n)))?.colore ?? null;
  const dietro = stratoDietro(pezzi.filter(({ area }) => superficie(area) > intera * QUOTA_DI_UN_FONDO), {
    area: titolo ? inPunti(titolo.riquadro, copertina) : zonaDelTitolo(copertina), elementi: titolo?.elementi ?? [Infinity], colore,
  });
  // Se il colore non si sa, almeno uno su cui il titolo si vede
  const neutro = colore !== null && contrasto(colore, BIANCO) < contrasto(colore, QUASI_NERO) ? QUASI_NERO : BIANCO;
  return {
    tinta: (dietro ? coloreDi(dietro.elemento) : coloreDellaPagina(pezzi, intera)) ?? neutro,
    sfumatura: dietro?.elemento.sfumatura ? semplifica(dietro.elemento.sfumatura) : null,
    scena: dietro?.elemento.tipo === 'foto' ? dietro.elemento.n : null,
  };
};
