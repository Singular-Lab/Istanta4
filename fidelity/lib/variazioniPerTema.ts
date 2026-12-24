import type { TracciatoWidgetPriceDiff, TracciatoWidgetPriceDiffRow } from "./types";

/**
 * Variazioni del confronto fra momenti raggruppate per tema. Si raggruppa quando il report si
 * mostra e non quando si calcola: così valgono anche i confronti già salvati, e la pagina e il
 * PDF hanno gli stessi gruppi. Nessuna dipendenza da Node o React.
 */

export const CHIAVE_TEMA = "tema";
export const SENZA_TEMA = "Senza tema";

export interface IntestazioneTema {
  tema: string;
  conteggio: number;
}

/** Il report va raggruppato solo se la libreria agenzia dichiara la colonna del tema (oggi Coop). */
export function haVariazioniPerTema(widget: Pick<TracciatoWidgetPriceDiff, "extraColumns">): boolean {
  return widget.extraColumns?.some((colonna) => colonna.key === CHIAVE_TEMA) ?? false;
}

const nomeTema = (row: TracciatoWidgetPriceDiffRow): string => {
  const tema = String(row.extraFields?.[CHIAVE_TEMA] ?? "").trim().replace(/\s+/g, " ");
  return tema === "-" ? "" : tema;
};

/**
 * Restituisce le voci con i temi vicini, in ordine alfabetico e con quelle senza tema in fondo.
 * Dentro un tema resta l'ordine ricevuto. La prima voce di ogni tema porta l'intestazione del
 * gruppo. Maiuscole e spazi non distinguono due temi: vale il nome della prima voce.
 */
export function raggruppaPerTema<T extends { row: TracciatoWidgetPriceDiffRow }>(
  voci: readonly T[],
): (T & { intestazione?: IntestazioneTema })[] {
  const gruppi = new Map<string, { tema: string; voci: T[] }>();
  for (const voce of voci) {
    const tema = nomeTema(voce.row);
    const chiave = tema.toLowerCase();
    const gruppo = gruppi.get(chiave);
    if (gruppo) gruppo.voci.push(voce);
    else gruppi.set(chiave, { tema, voci: [voce] });
  }

  return [...gruppi.values()]
    .sort((a, b) => Number(!a.tema) - Number(!b.tema) || a.tema.localeCompare(b.tema, "it", { sensitivity: "base", numeric: true }))
    .flatMap((gruppo) =>
      gruppo.voci.map((voce, i) =>
        i === 0 ? { ...voce, intestazione: { tema: gruppo.tema || SENZA_TEMA, conteggio: gruppo.voci.length } } : voce,
      ),
    );
}
