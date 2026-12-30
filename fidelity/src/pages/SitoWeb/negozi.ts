import { pertinenzaRicerca, preparaTestoDaCercare } from "../../../lib/ricercaVeloce";
import type { NegozioWeb } from "../../../lib/sitoWeb/regia/tipi";

/** I punti vendita che hanno tutte le parole scritte nel nome, nell'indirizzo, nell'insegna o nell'area; senza parole, tutti. */
export function cercaNegozi(negozi: readonly NegozioWeb[], testo: string): NegozioWeb[] {
  if (!testo.trim()) return [...negozi];
  const cercato = preparaTestoDaCercare(testo);
  return negozi.filter(({ nome, indirizzo, insegna, area }) => pertinenzaRicerca(cercato, [nome, indirizzo, insegna.nome, area.nome]) !== null);
}
