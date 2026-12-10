import type { Variazione } from "@/components/Base/StatCard";
import { formatNumero } from "@/utils/format";
import type { ApiStatistics } from "../types";

/**
 * Variazione delle richieste rispetto ai 7 giorni precedenti, solo se in quei giorni
 * ne sono arrivate: senza confronto il server manda 0, che non vuol dire "stabile".
 */
export function variazioneSettimanale(stats: ApiStatistics): Variazione | undefined {
  if (!stats.richieste_settimana_precedente) return undefined;
  const crescita = stats.crescita_settimanale_percentuale;
  return {
    valore: `${crescita > 0 ? "+" : ""}${formatNumero(crescita, 1)}% rispetto ai 7 giorni prima`,
    direzione: crescita > 0 ? "su" : crescita < 0 ? "giu" : "stabile",
  };
}

export const CHIAVE_NON_RICONOSCIUTA = "Chiave non riconosciuta";

/** La GDO di una richiesta ai dati: il nome della GDO della chiave, o che la chiave non è stata riconosciuta. */
export function gdoDellaRichiesta(gdo: string | null | undefined): string {
  return gdo?.trim() || CHIAVE_NON_RICONOSCIUTA;
}
