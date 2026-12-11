import { useCallback, useEffect, useRef, useState } from "react";

/** Quanto restano "Copiato" e "Copia non riuscita" prima che il comando torni com'era. */
export const DURATA_RISCONTRO_COPIA = 2000;

export type EsitoCopia = "copiato" | "errore" | null;

/**
 * Copia con textarea nascosta ed execCommand: per i browser senza Clipboard API o fuori da HTTPS
 * (per esempio Fidelity aperta su un indirizzo IP in http).
 */
function copiaConRipiego(testo: string): boolean {
  if (typeof document === "undefined" || typeof document.execCommand !== "function") return false;
  const area = document.createElement("textarea");
  area.value = testo;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  area.style.pointerEvents = "none";
  document.body.appendChild(area);
  const focusPrima = document.activeElement as HTMLElement | null;
  area.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
    focusPrima?.focus?.();
  }
}

/** Copia un testo negli appunti; prova la Clipboard API e poi il ripiego. Risolve con true se è riuscita. */
export async function copiaNegliAppunti(testo: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(testo);
      return true;
    } catch {
      // Permesso negato o pagina non sicura: si prova il ripiego
    }
  }
  return copiaConRipiego(testo);
}

/**
 * Copia negli appunti con l'esito per il riscontro: `esito` vale "copiato" o "errore" per
 * DURATA_RISCONTRO_COPIA millisecondi, poi torna null.
 */
export function useCopia(durata = DURATA_RISCONTRO_COPIA) {
  const [esito, setEsito] = useState<EsitoCopia>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(timer.current), []);

  const copia = useCallback(
    async (testo: string) => {
      const riuscita = await copiaNegliAppunti(testo);
      clearTimeout(timer.current);
      setEsito(riuscita ? "copiato" : "errore");
      timer.current = setTimeout(() => setEsito(null), durata);
      return riuscita;
    },
    [durata]
  );

  return { copia, esito, copiato: esito === "copiato" };
}
