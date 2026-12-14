/** Durata dei movimenti animati della linea del tempo (Oggi, livelli di zoom, frecce, navigatore). */
export const DURATA_MOVIMENTO_MS = 200;

/**
 * Vero quando il sistema chiede meno movimento (o il browser non sa animare): allora la linea del
 * tempo salta subito dove deve andare, senza animazioni né lanci.
 */
export function movimentoRidotto(): boolean {
  if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") return true;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
