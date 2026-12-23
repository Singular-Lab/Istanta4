import { useCallback, useSyncExternalStore } from "react";

/** Sotto il breakpoint sm di Tailwind (640 px): telefono. */
export const MEDIA_TELEFONO = "(max-width: 639.98px)";
/** Sotto il breakpoint lg di Tailwind (1024 px): telefono o tablet, troppo stretto per gli strumenti di lavoro. */
export const MEDIA_SOTTO_COMPUTER = "(max-width: 1023.98px)";

const media = (query: string) =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(query) : null;

/**
 * Vero quando lo schermo corrisponde alla media query, e si aggiorna quando cambia (rotazione, finestra
 * ridimensionata). Senza matchMedia (test, rendering lato server) è falso: vale la vista del computer.
 * Da usare quando nascondere con il CSS non basta, per esempio per togliere voci da un menu da tastiera.
 */
export function useMedia(query: string): boolean {
  const iscrivi = useCallback(
    (avvisa: () => void) => {
      const elenco = media(query);
      if (!elenco) return () => {};
      elenco.addEventListener("change", avvisa);
      return () => elenco.removeEventListener("change", avvisa);
    },
    [query]
  );
  return useSyncExternalStore(iscrivi, () => media(query)?.matches ?? false, () => false);
}

export default useMedia;
