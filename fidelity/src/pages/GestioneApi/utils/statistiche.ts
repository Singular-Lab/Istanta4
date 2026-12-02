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

export interface Chiamante {
  /** Tipo del chiamante, per esempio "GDO", o il ruolo registrato. */
  tipo: string;
  /** Identificativo abbreviato, se il chiamante ne ha uno. */
  codice?: string;
  /** Valore registrato per intero. */
  completo: string;
}

/**
 * Chi ha chiamato le API, dal valore registrato con la richiesta: "gdo:<id>" per le
 * chiavi delle GDO, il ruolo della chiave per le API esterne, "Sconosciuto" senza chiave.
 */
export function descriviChiamante(valore: string | null | undefined): Chiamante | null {
  const completo = valore?.trim();
  if (!completo) return null;
  const separatore = completo.indexOf(":");
  if (separatore <= 0) return { tipo: completo, completo };
  const tipo = completo.slice(0, separatore);
  const codice = completo.slice(separatore + 1);
  return {
    tipo: tipo.toLowerCase() === "gdo" ? "GDO" : tipo,
    codice: codice.length > 8 ? codice.slice(0, 8) : codice,
    completo,
  };
}
