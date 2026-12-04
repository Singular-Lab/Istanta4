import { PROPORZIONE_PREDEFINITA } from "@/components/FlyerInsights/volantino/geometria";
import { urlPaginaMateriale } from "@/utils/materiali";
import type { ReferenzaDaCorreggere } from "../../../lib/correzioneVolantino/tipi";

/** Le pagine del volantino da correggere: proporzioni e immagini da Olimpo. Funzioni pure. */

const proporzioneValida = (valore: number | null | undefined): valore is number =>
  typeof valore === "number" && Number.isFinite(valore) && valore > 0.2 && valore < 5;

/** Nessuna riga dice le misure delle pagine (kit senza geometria): la proporzione si prende dal PDF. */
export const kitSenzaMisure = (referenze: readonly Pick<ReferenzaDaCorreggere, "proporzionePagina">[]): boolean =>
  !referenze.some(riga => proporzioneValida(riga.proporzionePagina));

/**
 * Larghezza/altezza di una pagina: quella delle sue righe, poi quella del volantino; in un kit senza
 * misure quella dell'immagine della pagina (misurata), altrimenti A4.
 */
export function proporzioneDellaPagina(
  referenze: readonly Pick<ReferenzaDaCorreggere, "pagina" | "proporzionePagina">[],
  pagina: number,
  misurata?: number | null
): number {
  const dellaPagina = referenze.find(riga => riga.pagina === pagina && proporzioneValida(riga.proporzionePagina))?.proporzionePagina;
  if (proporzioneValida(dellaPagina)) return dellaPagina;
  const delVolantino = referenze.find(riga => proporzioneValida(riga.proporzionePagina))?.proporzionePagina;
  if (proporzioneValida(delVolantino)) return delVolantino;
  return proporzioneValida(misurata) ? misurata : PROPORZIONE_PREDEFINITA;
}

/** L'immagine della pagina del PDF su Olimpo; null oltre le pagine del PDF (0 pagine: Olimpo non le ha contate). */
export function immagineDellaPagina(
  pdf: { idOlimpo: string; pagine: number } | null | undefined,
  pagina: number,
  misura?: { larghezza: number; altezza: number }
): string | null {
  if (!pdf?.idOlimpo || (pdf.pagine > 0 && pagina > pdf.pagine)) return null;
  return urlPaginaMateriale(pdf.idOlimpo, pagina, misura);
}

/** Le pagine da sfogliare: quelle del volantino, o di più se un box sta oltre. */
export const pagineDaSfogliare = (pagine: number, referenze: readonly Pick<ReferenzaDaCorreggere, "pagina">[]): number =>
  Math.max(1, Math.floor(pagine) || 0, ...referenze.map(riga => riga.pagina ?? 0));
