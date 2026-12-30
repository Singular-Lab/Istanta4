import { testoGiorno, testoPeriodo } from "../../../../lib/sitoWeb/percorsi";
import {
  VISIBILE_A_TUTTI,
  type MeccanicaRegola,
  type RegolaOfferte,
  type Ricorrenza,
  type Visibilita,
} from "../../../../lib/sitoWeb/regia/tipi";
import { uguali } from "./unisci";

/* "Chi lo vede" detto con una frase: chi sceglie le condizioni rilegge qui che cosa ha scelto. */

export interface Voce {
  id: string;
  nome: string;
}

/** I nomi da scrivere al posto degli id. */
export interface Nomi {
  insegne: readonly Voce[];
  aree: readonly Voce[];
  negozi: readonly Voce[];
}

export const GIORNI = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"] as const;

/** "Lazio, Umbria e Marche". */
export const elenca = (voci: readonly string[]): string =>
  voci.length < 2 ? voci.join("") : `${voci.slice(0, -1).join(", ")} e ${voci[voci.length - 1]}`;

const NOMI_IN_UNA_FRASE = 3;

/** I nomi, o quanti sono quando sono troppi per una frase. */
const nomi = (ids: readonly string[], voci: readonly Voce[], tanti: string): string =>
  ids.length > NOMI_IN_UNA_FRASE ? `${ids.length} ${tanti}` : elenca(ids.map(id => voci.find(voce => voce.id === id)?.nome ?? "una voce che non c'è più"));

const TESTO_MECCANICA: Readonly<Record<MeccanicaRegola, string>> = {
  carta: "con la carta",
  sottocosto: "sottocosto",
  punti: "con i punti",
  multipla: "da comprare a più pezzi",
};

const euro = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "del reparto Vini, con la carta"; vuoto: qualunque offerta. */
export const testoRegola = ({ reparto, meccanica, scontoMinimo, prezzoMassimo }: RegolaOfferte): string =>
  [
    reparto && `del reparto ${reparto}`,
    meccanica && TESTO_MECCANICA[meccanica],
    scontoMinimo !== null && `con uno sconto di almeno il ${scontoMinimo}%`,
    prezzoMassimo !== null && `fino a ${euro.format(prezzoMassimo)} €`,
  ]
    .filter(Boolean)
    .join(", ");

const inOrdine = (giorni: readonly number[]) => [...giorni].sort((a, b) => a - b);

function testoRicorrenza(ricorrenza: Ricorrenza): string {
  if (ricorrenza.tipo === "settimana") return `ogni ${elenca(inOrdine(ricorrenza.giorni).map(giorno => GIORNI[giorno - 1]))}`;
  if (ricorrenza.tipo === "mese") return `il giorno ${elenca(inOrdine(ricorrenza.giorni).map(String))} di ogni mese`;
  // L'anno non conta: ne serve uno qualsiasi, bisestile
  return `ogni anno ${testoGiorno("dal", `2028-${ricorrenza.dal}`)} ${testoGiorno("al", `2028-${ricorrenza.al}`)}`;
}

function testoDate(dal: string | null, al: string | null): string {
  if (dal && al) return testoPeriodo(dal, al);
  if (dal) return `${testoGiorno("dal", dal)} in poi`;
  return al ? `fino ${testoGiorno("al", al)}` : "";
}

function testoChi({ insegne, aree, puntiVendita }: Visibilita, voci: Nomi): string {
  const dove = [
    insegne.length > 0 && `di ${nomi(insegne, voci.insegne, "insegne")}`,
    aree.length > 0 && `${aree.length > 1 ? "nelle aree" : "nell'area"} ${aree.length > NOMI_IN_UNA_FRASE ? `scelte (${aree.length})` : nomi(aree, voci.aree, "")}`,
  ].filter(Boolean);
  if (puntiVendita.length > 0) {
    const negozi = puntiVendita.length > 1 ? "uno di questi punti vendita" : "il punto vendita";
    const quali = puntiVendita.length > NOMI_IN_UNA_FRASE ? `uno dei ${puntiVendita.length} punti vendita elencati` : `${negozi}: ${nomi(puntiVendita, voci.negozi, "")}`;
    return `Lo vede solo chi ha scelto ${quali}`;
  }
  return dove.length > 0 ? `Lo vede chi apre il volantino ${dove.join(" ")}` : "Lo vedono tutti";
}

export const isPerTutti = (visibilita: Visibilita): boolean => uguali(visibilita, VISIBILE_A_TUTTI);

/** La scelta in una frase. */
export function testoVisibilita(visibilita: Visibilita, voci: Nomi): string {
  if (isPerTutti(visibilita)) return "Lo vedono tutti, sempre.";
  const { dal, al, ricorrenza, seOfferte } = visibilita;
  const regola = seOfferte && testoRegola(seOfferte);
  const quando = [
    testoDate(dal, al),
    ricorrenza && testoRicorrenza(ricorrenza),
    seOfferte && `solo se quel giorno c'è almeno un'offerta${regola ? ` ${regola}` : ""}`,
  ].filter(Boolean);
  return `${[testoChi(visibilita, voci), ...quando].join(", ")}.`;
}

/** Aggiunge o toglie una voce da un elenco. */
export const commuta = <T>(elenco: readonly T[], voce: T): T[] =>
  elenco.includes(voce) ? elenco.filter(altra => altra !== voce) : [...elenco, voce];
