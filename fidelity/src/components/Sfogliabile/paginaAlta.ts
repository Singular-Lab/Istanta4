import { useEffect, useState } from "react";

/**
 * La pagina a 300 dpi di Olimpo, prima di metterla sopra quella a 150.
 *
 * Quando la pagina a 300 dpi non è ancora pronta, Olimpo risponde all'indirizzo con `dpi=300` con la
 * pagina a 150 dpi (intestazione `X-Olimpo-Dpi: 150`, `Cache-Control: no-store`) e mette il PDF in
 * testa alla coda di generazione. Presa per buona, quella pagina non aggiungerebbe niente e fisserebbe
 * lo zoom massimo a quello delle 150 dpi. Per questo si chiede prima solo l'intestazione (HEAD) e
 * l'immagine si scarica quando Olimpo dice che è davvero a 300 dpi.
 */

/** Intestazione con cui Olimpo dice a quale risoluzione fornisce davvero la pagina. */
export const INTESTAZIONE_DPI = "X-Olimpo-Dpi";
/** Attesa fra due richieste a Olimpo mentre la pagina a 300 dpi è in generazione. */
export const ATTESA_NUOVO_TENTATIVO = 10_000;
/** Dopo tanti tentativi (10 minuti) si smette: la pagina resta a 150 dpi fino alla prossima apertura. */
export const TENTATIVI_MASSIMI = 60;

/**
 * Cosa fare della pagina a 300 dpi dopo la richiesta dell'intestazione:
 * - pronta: si scarica e si mette sopra quella a 150;
 * - riprova: Olimpo la sta generando (ha fornito quella a 150) oppure non ha risposto: si richiede più tardi;
 * - assente: Olimpo ha rifiutato la richiesta, la pagina resta a 150 dpi.
 */
export type EsitoPaginaAlta = "pronta" | "riprova" | "assente";

/**
 * L'esito di una richiesta della pagina a 300 dpi, dallo stato HTTP (null: nessuna risposta) e dalla
 * risoluzione dichiarata da Olimpo. Senza intestazione (Olimpo precedente alle pagine a 300 dpi)
 * l'immagine si usa com'è, come prima.
 */
export function esitoPaginaAlta(stato: number | null, dpi: string | null): EsitoPaginaAlta {
  if (stato === null || stato >= 500) return "riprova";
  if (stato < 200 || stato >= 300) return "assente";
  return dpi?.trim() === "150" ? "riprova" : "pronta";
}

/**
 * L'indirizzo della pagina a 300 dpi quando Olimpo la fornisce davvero a 300 dpi, altrimenti null.
 * Finché Olimpo la sta generando la richiede ogni ATTESA_NUOVO_TENTATIVO; smette quando la pagina non
 * serve più (indirizzo null o cambiato, componente tolto) o dopo TENTATIVI_MASSIMI.
 */
export function usePaginaAltaPronta(url: string | null): string | null {
  const [pronta, setPronta] = useState<string | null>(null);

  useEffect(() => {
    if (!url) return;
    let attiva = true;
    let attesa: ReturnType<typeof setTimeout> | undefined;
    const interruzione = new AbortController();

    const verifica = async (tentativo: number) => {
      let stato: number | null = null;
      let dpi: string | null = null;
      try {
        // no-store: la risposta di ripiego non deve venire dalla cache, e nemmeno quella buona serve conservarla qui
        const risposta = await fetch(url, { method: "HEAD", cache: "no-store", credentials: "include", signal: interruzione.signal });
        stato = risposta.status;
        dpi = risposta.headers.get(INTESTAZIONE_DPI);
      } catch {
        // Rete assente o richiesta interrotta: se la pagina serve ancora si riprova
      }
      if (!attiva) return;
      const esito = esitoPaginaAlta(stato, dpi);
      if (esito === "pronta") {
        setPronta(url);
      } else if (esito === "riprova" && tentativo + 1 < TENTATIVI_MASSIMI) {
        attesa = setTimeout(() => void verifica(tentativo + 1), ATTESA_NUOVO_TENTATIVO);
      }
    };
    void verifica(0);

    return () => {
      attiva = false;
      interruzione.abort();
      if (attesa !== undefined) clearTimeout(attesa);
    };
  }, [url]);

  return url !== null && pronta === url ? url : null;
}
