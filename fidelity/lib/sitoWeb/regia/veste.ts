import type { FondoPagina, VestePagina } from '../tipi';
import { accentoSulBianco, BIANCO, contrasto, CONTRASTO_TESTO, fondoLeggibile, testoSu } from '../veste/contrasto';
import type { ImmagineVeste } from '../veste/tipi';
import type { ComponiVeste } from './tipi';

type Ingresso = Parameters<ComponiVeste>[0];

/** Sotto, una tinta è quasi bianca: scurita fino a leggersi diventerebbe grigia. */
const CONTRASTO_DI_UN_COLORE = 1.5;

/** La grafica scelta, o quella letta se è certa; null: la copertina stampata. */
function titolo({ scelta, letta, grafiche, srcVeste }: Ingresso): VestePagina['titolo'] {
  if (scelta.titolo?.tipo === 'copertina') return null;
  const disegnato = (immagine: ImmagineVeste, testo: string | null | undefined): VestePagina['titolo'] =>
    ({ src: srcVeste(immagine), larghezza: immagine.larghezza, altezza: immagine.altezza, testo: testo?.trim() || null });
  const conId = (cercata: string | null) => grafiche.find(({ id }) => id === cercata);

  const scelto = scelta.titolo && conId(scelta.titolo.grafica);
  if (scelto?.immagine) return disegnato(scelto.immagine, scelto.testo);
  const letto = letta?.certa ? letta.lettura.titolo : null;
  return letto && disegnato(letto.immagine, conId(letto.grafica)?.testo);
}

/** Il testo si legge sulla tinta e su tutta la sfumatura: una fermata su cui non si leggerebbe prende la tinta. */
function fondo({ scelta, letta, stile, srcVeste }: Ingresso): FondoPagina {
  // Un colore scelto a mano prende il posto di tutto il fondo letto
  const letto = scelta.fondo === null ? letta?.lettura.fondo ?? null : null;
  const base = scelta.fondo ?? letto?.tinta ?? stile.marchio;
  const testo = testoSu(base);
  const tinta = fondoLeggibile(base, testo);
  const { sfumatura, scena } = letto ?? { sfumatura: null, scena: null };
  return {
    tinta,
    sfumatura: sfumatura && {
      angolo: sfumatura.angolo,
      fermate: sfumatura.fermate.map(({ a, colore }) => ({ a, colore: contrasto(colore, testo) >= CONTRASTO_TESTO ? colore : tinta })),
    },
    scena: scena && { src: srcVeste(scena), larghezza: scena.larghezza, altezza: scena.altezza },
    testo,
  };
}

export const componiVeste: ComponiVeste = (ingresso) => {
  const { scelta, letta, forma, stile, copertina, offerte } = ingresso;
  const disegnato = titolo(ingresso);
  const colore = scelta.fondo ?? letta?.lettura.fondo.tinta ?? stile.accento;
  return {
    forma,
    titolo: disegnato,
    copertina: disegnato ? null : copertina,
    fondo: fondo(ingresso),
    accento: accentoSulBianco(contrasto(colore, BIANCO) >= CONTRASTO_DI_UN_COLORE ? colore : stile.accento),
    offerte,
  };
};
