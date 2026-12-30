import {
  STILE_PREDEFINITO,
  type CorniceSito,
  type DatiPagina,
  type ImmaginePagina,
  type OffertaInPagina,
  type PaginaVolantino,
  type SchedaVolantino,
  type SezionePagina,
  type VestePagina,
} from "../../lib/sitoWeb/tipi";
import type { SezioneCapitolo } from "./Capitolo";

/** Dati inventati per i test del sito delle offerte. */

/** Un id pubblico valido per ogni numero. */
export const idDiProva = (numero: number): string => numero.toString(16).padStart(16, "0");

export const offertaDiProva = (numero: number, altro: Partial<OffertaInPagina> = {}): OffertaInPagina => ({
  id: idDiProva(numero),
  nome: `Prodotto ${numero}`,
  marca: null,
  tipo: null,
  formato: null,
  condizioni: [],
  prezzo: 1.99,
  prezzoIncerto: false,
  barrato: null,
  unita: "pezzo",
  prezzoAlKg: null,
  sconto: null,
  punti: null,
  sottocosto: false,
  conCarta: false,
  etichettaMeccanica: null,
  reparto: "Dispensa",
  dal: null,
  al: null,
  posizioni: [{ pagina: 1, riquadro: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 } }],
  foto: ["11111111-1111-4111-8111-111111111111"],
  haRitaglio: true,
  nota: null,
  evidenza: null,
  ancheIn: [],
  ...altro,
});

export const offerteDiProva = (quante: number, altro: Partial<OffertaInPagina> = {}): OffertaInPagina[] =>
  Array.from({ length: quante }, (_, indice) => offertaDiProva(indice + 1, altro));

export const immagineDiProva = (nome: string, larghezza = 1200, altezza = 400): ImmaginePagina => ({ src: `/offerte/immagini/veste/${nome}`, larghezza, altezza });

export const vesteDiProva = (altro: Partial<VestePagina> = {}): VestePagina => ({
  forma: "grande",
  titolo: null,
  copertina: null,
  fondo: { tinta: "#1d3f72", sfumatura: null, scena: null, testo: "#ffffff" },
  accento: "#1d3f72",
  offerte: [],
  ...altro,
});

export const capitoloDiProva = (id: string, offerte: readonly OffertaInPagina[], altro: Partial<SezioneCapitolo> = {}): SezioneCapitolo => ({
  id,
  titolo: `Capitolo ${id}`,
  tipo: "capitolo",
  forma: "tavola",
  testata: null,
  fondo: null,
  testo: null,
  offerte: offerte.map(offerta => offerta.id),
  ...altro,
});

export const SFOGLIABILE_DI_PROVA: SezionePagina = { id: "sfoglia", titolo: "Il volantino", tipo: "sfogliabile" };

export const schedaDiProva = (nome: string, altro: Partial<SchedaVolantino> = {}): SchedaVolantino => ({
  nome,
  href: `/offerte/insegna/area/${nome.toLowerCase().replace(/ /g, "-")}-89abcdef`,
  dal: "2026-12-28",
  al: "2027-01-10",
  offerte: 12,
  copertina: "/offerte/immagini/k2/89abcdef01234567/1/miniatura",
  veste: null,
  ...altro,
});

export const corniceDiProva: CorniceSito = {
  nomeGdo: "Mercati di prova",
  stile: STILE_PREDEFINITO,
  logo: null,
  firma: null,
  ragioneSociale: "Mercati di prova srl",
  note: "Salvo esaurimento scorte.",
};

/** Un volantino valido oggi. Senza sezioni sue, un capitolo con tutte le offerte e le pagine da sfogliare. */
export const paginaDiProva = (altro: Partial<PaginaVolantino> = {}, anteprima = false): DatiPagina & PaginaVolantino => ({
  cornice: corniceDiProva,
  anteprima,
  tipo: "volantino",
  indirizzo: { insegna: "Insegna", area: "Area", href: "/offerte/insegna/area" },
  negozio: null,
  negozi: [],
  veste: vesteDiProva(),
  volantino: {
    nome: "Volantino di gennaio",
    href: "/offerte/insegna/area/volantino-0123abcd",
    dal: "2026-12-28",
    al: "2027-01-10",
    proporzioni: [0.7, 0.7, 0.7],
    baseImmagini: "/offerte/immagini/k1/0123456789abcdef",
  },
  oggi: "2026-12-29",
  giorno: "2026-12-29",
  offerte: [],
  sezioni: [...(altro.offerte?.length ? [capitoloDiProva("tutte", altro.offerte)] : []), SFOGLIABILE_DI_PROVA],
  altri: [],
  ...altro,
});
