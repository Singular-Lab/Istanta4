/**
 * Il browser toglie il focus a una riga spostata, e in cima o in fondo il pulsante premuto si spegne: chi usa la
 * tastiera continua da lì, o dal primo pulsante ancora attivo fra i suoi `vicini`.
 */
export function rimettiFuoco(premuto: HTMLElement, vicini: Element | null): void {
  const spento = premuto instanceof HTMLButtonElement && premuto.disabled;
  (spento ? vicini?.querySelector<HTMLElement>("button:not(:disabled)") : premuto)?.focus();
}
