import { altezza, isCentroDentro, larghezza, sovrapposizione, superficie, unione, type Area, type Pezzo } from './area';
import { ETICHETTA_DUBBIO, type DubbioTitolo, type ElementiPagina } from './tipi';

/** Perché il titolo trovato non si può mostrare senza una conferma; vuoto: la lettura è certa. */
export const dubbiDelTitolo = ({ scelti, altri, box, pagina, unAltroSimile }: {
  scelti: readonly Pezzo[];
  /** Tutti i pezzi della pagina fuori dalle zone di servizio. */
  altri: readonly Pezzo[];
  box: readonly Area[];
  pagina: ElementiPagina;
  unAltroSimile: boolean;
}): DubbioTitolo[] => {
  const area = scelti.map(pezzo => pezzo.area).reduce(unione);
  const presi = new Set(scelti);
  const intera = pagina.larghezza * pagina.altezza;
  // I fondi e i puntini non sono pezzi del titolo
  const lasciati = altri.filter(pezzo => !presi.has(pezzo) && superficie(pezzo.area) > 4
    && superficie(pezzo.area) < intera * 0.2 && larghezza(pezzo.area) <= pagina.larghezza * 0.6);
  const dentro = lasciati.filter(pezzo => isCentroDentro(pezzo.area, area));
  const attorno: Area = {
    x0: area.x0 - pagina.larghezza * 0.01, y0: area.y0 - pagina.altezza * 0.03,
    x1: area.x1 + pagina.larghezza * 0.01, y1: area.y1 + pagina.altezza * 0.01,
  };
  const prove: Record<DubbioTitolo, boolean> = {
    cifre: scelti.some(({ elemento }) => elemento.cifre),
    box: box.some(riquadro => sovrapposizione(riquadro, area) > 2),
    'altro-gruppo': unAltroSimile,
    alto: altezza(area) > pagina.altezza * 0.44,
    bordo: area.x0 < 2 || area.x1 > pagina.larghezza - 2,
    'pezzi-fuori': dentro.some(({ elemento }) => elemento.tipo !== 'foto'),
    foto: dentro.some(({ elemento }) => elemento.tipo === 'foto'),
    'riga-a-meta': scelti.some(({ elemento }) => elemento.tipo === 'testo')
      && altri.some(pezzo => pezzo.elemento.tipo === 'testo' && !presi.has(pezzo) && altezza(pezzo.area) > 9
        && sovrapposizione(pezzo.area, attorno) > 0),
  };
  return (Object.keys(ETICHETTA_DUBBIO) as DubbioTitolo[]).filter(dubbio => prove[dubbio]);
};
