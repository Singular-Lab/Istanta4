import { PERCORSO_API_EDIZIONI } from "../../lib/sitoWeb/percorsi";

/*
 * Quello che il browser chiede da solo, senza ServerCall: le immagini delle anteprime e i collegamenti al sito delle
 * offerte. Va allo stesso server delle chiamate, quello di VITE_API_URL: in sviluppo la pagina la dà Vite, su un'altra
 * porta, che del sito non sa niente. Con VITE_API_URL "/api" gli indirizzi restano relativi.
 */

const baseServer = (): string => (import.meta.env.VITE_API_URL ?? "").replace(/\/api\/?$/, "");

/** Un percorso servito da Node fuori dalle API, come /offerte. */
export const indirizzoSulServer = (percorso: string): string => `${baseServer()}${percorso}`;

const IMMAGINI = `/api${PERCORSO_API_EDIZIONI}/`;

/** Una risposta con gli indirizzi delle immagini (baseImmaginiAnteprima) completi del server. */
export function conImmaginiDelServer<T>(risposta: T): T {
  const base = baseServer();
  if (!base) return risposta;
  const visita = (valore: unknown): unknown => {
    if (typeof valore === "string") return valore.startsWith(IMMAGINI) ? `${base}${valore}` : valore;
    if (Array.isArray(valore)) return valore.map(visita);
    if (valore === null || typeof valore !== "object") return valore;
    return Object.fromEntries(Object.entries(valore).map(([chiave, interno]) => [chiave, visita(interno)]));
  };
  return visita(risposta) as T;
}
