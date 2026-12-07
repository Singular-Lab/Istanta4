/** Quello che serve del navigator per riconoscere il sistema (userAgentData non c'e' in tutti i browser). */
export interface PiattaformaNavigator {
  userAgentData?: { platform?: string };
  platform?: string;
}

/** Il sistema e' un Mac, un iPad o un iPhone: le scorciatoie si fanno con Cmd invece che con Ctrl. */
export function eMac(navigatore: PiattaformaNavigator | undefined = typeof navigator === "undefined" ? undefined : navigator): boolean {
  const piattaforma = navigatore?.userAgentData?.platform || navigatore?.platform || "";
  return /mac|iphone|ipad|ipod/i.test(piattaforma);
}

/** Le scorciatoie che aprono la ricerca veloce, per aria-keyshortcuts: Ctrl K altrove, Cmd K sul Mac. */
export const SCORCIATOIE_RICERCA_VELOCE = "Control+K Meta+K";

/** Come si scrive la scorciatoia della ricerca veloce: "Cmd K" sul Mac, "Ctrl K" altrove. */
export const etichettaScorciatoiaRicerca = (mac: boolean = eMac()): string => (mac ? "Cmd K" : "Ctrl K");
