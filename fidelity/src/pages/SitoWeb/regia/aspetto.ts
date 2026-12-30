import type { Regia, RegiaAperta, TitoloScelto, VesteScelta } from "../../../../lib/sitoWeb/regia/tipi";
import type { GraficaConosciuta, StatoVeste } from "../../../../lib/sitoWeb/veste/tipi";

/* Che cosa mostra il sito per titolo, colore e forma, e che cosa si può scegliere. */

/** Dove valgono le scelte: tutte le aree o solo quella guardata. */
export type Ambito = "tutte" | "area";

type Veste = RegiaAperta["veste"];

export const inLettura = (stato: StatoVeste): boolean => stato === "da-leggere" || stato === "in-lettura";

export interface OpzioneTitolo {
  /** "letto", "copertina" o l'id del titolo indicato. */
  valore: string;
  titolo: string;
  descrizione: string;
  /** Quello che si scrive nella regia. */
  scelta: TitoloScelto | null;
  disabilitata: boolean;
}

function spiegaLetto({ stato, titolo, grafica }: Veste): string {
  if (grafica?.testo) return `"${grafica.testo}"`;
  if (inLettura(stato)) return "Il volantino non è ancora letto.";
  if (!titolo) return "Nella prima pagina non ho trovato un titolo.";
  return stato === "certa" ? "Il titolo disegnato della prima pagina." : "Non è sicuro: finché non lo controlli si vede la copertina.";
}

/** Le grafiche indicate da una persona, le nuove per prime; la stessa una volta sola. */
export const titoliIndicati = (grafiche: readonly GraficaConosciuta[]): GraficaConosciuta[] => [
  ...new Map(grafiche.filter(({ ruolo }) => ruolo === "titolo").map(grafica => [grafica.id, grafica])).values(),
];

/**
 * Le scelte per il titolo. Per una sola area "letto dal volantino" non si può scrivere (vuoto vuol dire come le
 * altre aree): vale solo se il titolo letto è uno già conosciuto, che ha un nome suo.
 */
export function opzioniTitolo(veste: Veste, indicati: readonly GraficaConosciuta[], ambito: Ambito, regia: Regia): OpzioneTitolo[] {
  const comuneDiversa = ambito === "area" && regia.titolo !== null;
  const conosciuto: TitoloScelto | null = veste.grafica ? { tipo: "grafica", grafica: veste.grafica.id } : null;
  const letto: OpzioneTitolo = {
    valore: "letto",
    titolo: "Letto dal volantino",
    descrizione: comuneDiversa && !conosciuto ? "Per usarlo solo in quest'area, indicalo sulla copertina." : spiegaLetto(veste),
    scelta: comuneDiversa ? conosciuto : null,
    disabilitata: comuneDiversa && !conosciuto,
  };
  return [
    letto,
    { valore: "copertina", titolo: "La copertina stampata", descrizione: "La prima pagina del volantino, com'è.", scelta: { tipo: "copertina" }, disabilitata: false },
    ...indicati
      .filter(({ id }) => id !== veste.grafica?.id)
      .map(({ id, testo }) => ({
        valore: id,
        titolo: "Indicato sulla copertina",
        descrizione: testo ? `"${testo}"` : "Senza un testo.",
        scelta: { tipo: "grafica" as const, grafica: id },
        disabilitata: false,
      })),
  ];
}

/** Il valore dell'opzione in uso. */
export const titoloInUso = (scelto: TitoloScelto | null, veste: Veste): string => {
  if (scelto === null) return "letto";
  if (scelto.tipo === "copertina") return "copertina";
  return scelto.grafica === veste.grafica?.id ? "letto" : scelto.grafica;
};

/** "Come letto dal volantino" per il fondo o la forma: per una sola area si scrive il valore letto, perché vuoto vuol dire come le altre. */
export const comeLetto = <V extends "fondo" | "forma">(voce: V, letto: VesteScelta[V], ambito: Ambito, regia: Regia): VesteScelta[V] =>
  ambito === "area" && regia[voce] !== null ? letto : null;
