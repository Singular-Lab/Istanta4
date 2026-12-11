import { useSyncExternalStore } from "react";

/**
 * Il tema scuro applicato alla pagina: la classe "dark" su <html>, che mettono public/tema.js prima
 * che React parta e avviaTema (src/themes/tema.ts) a ogni cambio di preferenza, di sistema o di pagina.
 *
 * Le classi Tailwind seguono il tema da sole; chi legge i colori una volta e poi disegna (grafici su
 * canvas, worker) deve sapere quando rileggerli: useTemaScuro fa ridisegnare il componente al cambio.
 */

/** true quando la pagina e' nel tema scuro; false lato server, dove non c'e' il documento. */
export const temaScuroApplicato = (): boolean =>
  typeof document !== "undefined" && document.documentElement.classList.contains("dark");

const ascoltatori = new Set<() => void>();
let osservatore: MutationObserver | null = null;

const avvisaAscoltatori = () => ascoltatori.forEach((ascoltatore) => ascoltatore());

// Un solo osservatore per tutta la pagina, acceso finche' almeno un componente ascolta
const ascolta = (ascoltatore: () => void): (() => void) => {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return () => {};
  ascoltatori.add(ascoltatore);
  if (!osservatore) {
    osservatore = new MutationObserver(avvisaAscoltatori);
    osservatore.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  }
  return () => {
    ascoltatori.delete(ascoltatore);
    if (ascoltatori.size === 0 && osservatore) {
      osservatore.disconnect();
      osservatore = null;
    }
  };
};

const temaScuroSulServer = () => false;

/** true quando e' applicato il tema scuro; il componente si ridisegna quando il tema cambia. */
export function useTemaScuro(): boolean {
  return useSyncExternalStore(ascolta, temaScuroApplicato, temaScuroSulServer);
}
