import {
  BLOCCHI_PREDEFINITI,
  REGIA_VUOTA,
  type AnteprimaRegia,
  type CapitoloDelVolantino,
  type ContenutoRegia,
  type NegozioWeb,
  type PromoInRegia,
  type Regia,
  type RegiaAperta,
} from "../../../../lib/sitoWeb/regia/tipi";
import { paginaDiProva } from "../../../sito/datiDiProva";

/** Dati inventati per i test della regia. */

export const LAZIO = { id: "a1", nome: "Lazio" };
export const UMBRIA = { id: "a2", nome: "Umbria" };
export const SUPERPROVA = { id: "i1", nome: "Superprova" };

/** Una promozione con due aree: il kit del Lazio ha l'id della promozione, quello dell'Umbria finisce con "-umbria". */
export const promoDiProva = (idKit: string, altro: Partial<PromoInRegia> = {}): PromoInRegia => ({
  idKit,
  promo: `Promo ${idKit}`,
  insegna: SUPERPROVA,
  formato: null,
  dal: "2027-01-15",
  al: "2027-01-28",
  copertina: null,
  titolo: null,
  tinta: "#224466",
  modificata: false,
  aree: [
    { idKit, area: LAZIO, veste: "certa", sito: "online" },
    { idKit: `${idKit}-umbria`, area: UMBRIA, veste: "certa", sito: "online" },
  ],
  ...altro,
});

/** L'id di un'offerta: 16 cifre, come quelli veri. */
export const offertaDiProva = (numero: number): string => String(numero).padStart(16, "0");

/** Due per sezione: "g-1" ha la 11 e la 12. */
const offerteDi = (id: string): string[] => [1, 2].map(n => offertaDiProva(Number(id.replace(/\D/g, "")) * 10 + n));

export const capitoloDelVolantino = (id: string, nome: string, altro: Partial<CapitoloDelVolantino> = {}): CapitoloDelVolantino => ({
  id,
  nome,
  nomeDaConfermare: false,
  pagine: [2],
  testata: null,
  tinta: null,
  offerte: offerteDi(id),
  forma: "reparto",
  ...altro,
});

export const CAPITOLI = [capitoloDelVolantino("g-1", "Cantina"), capitoloDelVolantino("g-2", "Dispensa"), capitoloDelVolantino("g-3", "Orto")];

/** Una sezione con una scritta disegnata di cui nessuno ha ancora confermato il testo: il nome è quello del reparto. */
export const conScrittaIncerta = (id: string, reparto: string): CapitoloDelVolantino =>
  capitoloDelVolantino(id, reparto, { nomeDaConfermare: true, testata: { impronta: "a".repeat(16), larghezza: 300, altezza: 90, colore: null } });

export const contenutoDiProva = (regia: Partial<Regia> = {}): ContenutoRegia => ({ regia: { ...REGIA_VUOTA, ...regia }, fissi: BLOCCHI_PREDEFINITI });

export const regiaDiProva = (idKit: string, altro: Partial<RegiaAperta> = {}): RegiaAperta => ({
  idKit,
  versioni: { regia: 1, sito: 1 },
  pubblicata: contenutoDiProva(),
  bozza: null,
  veste: {
    stato: "certa",
    motivo: null,
    titolo: { riquadro: { x: 0.1, y: 0.1, w: 0.5, h: 0.2 }, dubbi: [] },
    grafica: null,
    tinta: "#224466",
    forma: "grande",
    copertina: "/prova/copertina.png",
    proporzione: 0.7,
  },
  capitoli: CAPITOLI,
  altrove: [],
  grafiche: [],
  reparti: ["Cantina", "Dispensa"],
  messaggi: [{ tipo: "partenza", giorno: "2027-01-15", testo: "Da oggi le offerte di gennaio." }],
  ...altro,
});

export const anteprimaDiProva = (altro: Partial<AnteprimaRegia> = {}): AnteprimaRegia => ({
  pagina: paginaDiProva({}, true),
  voci: [
    ...CAPITOLI.map(({ id }) => ({ id, tipo: "capitolo" as const, nonSiVede: null })),
    { id: "b-sfogliabile", tipo: "blocco-fisso", nonSiVede: null },
  ],
  orfani: [],
  ...altro,
});

export const negozioDiProva = (id: string, nome: string, area = LAZIO): NegozioWeb => ({
  id,
  nome,
  indirizzo: `Via di ${nome} 1`,
  insegna: SUPERPROVA,
  area,
  href: `/offerte/superprova/${id}`,
  url: null,
});
