/**
 * Tema chiaro, scuro o di sistema dell'interfaccia di Fidelity.
 *
 * La preferenza resta nel browser (localStorage), come il menu compresso. Chi non ha mai scelto
 * vede il tema chiaro; "Sistema" segue il tema del sistema operativo, anche quando cambia con la
 * pagina aperta. Il tema si applica con la classe "dark" su <html>: i colori seguono da soli,
 * perche' tailwind.config.js li definisce come variabili.
 *
 * public/tema.js applica lo stesso tema prima che React parta, per non mostrare la pagina per un
 * istante nel tema sbagliato: usa la stessa chiave e gli stessi percorsi esclusi (lo verifica tema.test.ts).
 */

export const PREFERENZE_TEMA = ["chiaro", "scuro", "sistema"] as const;
export type PreferenzaTema = (typeof PREFERENZE_TEMA)[number];

/** Scelta di chi non ha mai scelto: il tema chiaro, anche con il sistema operativo scuro. */
export const PREFERENZA_TEMA_PREDEFINITA: PreferenzaTema = "chiaro";

/** Chiave del localStorage con la preferenza. */
export const CHIAVE_TEMA = "tema";

/**
 * Pagine che non cambiano con il tema: il WebPliant pubblico e il display del punto vendita hanno i
 * colori che vedono i clienti. Il suo editor segue il tema, e tiene chiara solo la pagina in modifica
 * (classe sempre-chiaro).
 */
export const PERCORSI_SENZA_TEMA = ["/webpliant", "/display"] as const;

export const QUERY_TEMA_SCURO = "(prefers-color-scheme: dark)";

export const ePreferenzaTema = (valore: unknown): valore is PreferenzaTema =>
  PREFERENZE_TEMA.includes(valore as PreferenzaTema);

/** La preferenza salvata, o quella predefinita quando manca, non e' valida o il localStorage non e' leggibile. */
export function leggiPreferenzaTema(): PreferenzaTema {
  try {
    if (typeof localStorage === "undefined") return PREFERENZA_TEMA_PREDEFINITA;
    const salvata = localStorage.getItem(CHIAVE_TEMA);
    return ePreferenzaTema(salvata) ? salvata : PREFERENZA_TEMA_PREDEFINITA;
  } catch {
    return PREFERENZA_TEMA_PREDEFINITA;
  }
}

export function salvaPreferenzaTema(preferenza: PreferenzaTema): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(CHIAVE_TEMA, preferenza);
  } catch {
    // localStorage pieno o non disponibile: il tema vale fino alla chiusura della scheda
  }
}

export const percorsoSenzaTema = (percorso: string): boolean =>
  PERCORSI_SENZA_TEMA.some((p) => percorso === p || percorso.startsWith(`${p}/`));

/** true quando la pagina va mostrata nel tema scuro. */
export function temaScuro(preferenza: PreferenzaTema, sistemaScuro: boolean, percorso: string): boolean {
  if (percorsoSenzaTema(percorso)) return false;
  return preferenza === "scuro" || (preferenza === "sistema" && sistemaScuro);
}

export function applicaTema(radice: HTMLElement, scuro: boolean): void {
  radice.classList.toggle("dark", scuro);
}

interface NegozioConTema {
  getState: () => { tema: { preferenza: PreferenzaTema } };
  subscribe: (ascoltatore: () => void) => () => void;
}

interface RouterConPercorso {
  state: { location: { pathname: string } };
  subscribe: (ascoltatore: () => void) => () => void;
}

/**
 * Tiene il tema di <html> allineato alla preferenza, al sistema operativo e alla pagina aperta.
 * Restituisce la funzione che smette di seguirli.
 */
export function avviaTema(negozio: NegozioConTema, router: RouterConPercorso): () => void {
  const media = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(QUERY_TEMA_SCURO)
    : null;
  let ultimo: boolean | null = null;
  const aggiorna = () => {
    const scuro = temaScuro(negozio.getState().tema.preferenza, media?.matches ?? false, router.state.location.pathname);
    if (scuro === ultimo) return;
    ultimo = scuro;
    applicaTema(document.documentElement, scuro);
  };
  aggiorna();
  const smettiNegozio = negozio.subscribe(aggiorna);
  const smettiRouter = router.subscribe(aggiorna);
  media?.addEventListener("change", aggiorna);
  return () => {
    smettiNegozio();
    smettiRouter();
    media?.removeEventListener("change", aggiorna);
  };
}
