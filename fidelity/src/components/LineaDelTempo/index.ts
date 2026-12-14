/**
 * La linea del tempo continua delle promozioni (Calendario promo e Pianificazione promo): le righe con
 * le fasi sull'asse dei giorni, i comandi di posizione e zoom, i filtri nell'indirizzo, il dettaglio a
 * lato e le note sui giorni e sulle promozioni.
 */
export {
  LARGHEZZA_COLONNA,
  LineaDelTempo,
  type FaseRiga,
  type LineaDelTempoProps,
  type NoteSullaLinea,
  type PuntoRiga,
  type RigaLineaDelTempo,
  type SegnoLegenda,
  type TipoFase,
  type TrascinamentoDate,
  type VoceLegendaLineaDelTempo,
} from "./LineaDelTempo";
export {
  ComandiLineaDelTempo,
  FiltriLineaDelTempo,
  useInquadratura,
  useStatoLineaDelTempo,
  type InquadraturaPagina,
  type StatoPaginaLineaDelTempo,
} from "./BarraLineaDelTempo";
export { DettaglioGiorno, NOTA_GIORNO_SENZA_GDO, useSenzaGdo, type EventoDelGiorno } from "./DettaglioGiorno";
export { NoteLineaDelTempo } from "./NoteLineaDelTempo";
export { PannelloLaterale } from "./PannelloLaterale";
