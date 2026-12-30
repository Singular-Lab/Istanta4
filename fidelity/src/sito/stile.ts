import type { CSSProperties } from "react";
import type { FondoPagina, FontSito, StileSito } from "../../lib/sitoWeb/tipi";
import { accentoSulBianco, BIANCO, contrasto, finoALeggersi, testoSu, verso } from "../../lib/sitoWeb/veste/contrasto";

/**
 * L'insegna e la veste come variabili CSS, e le classi che le usano. Nessun token Tailwind nuovo:
 * l'anteprima interna prende le classi dalla configurazione dell'app e deve mostrare la stessa pagina.
 * L'insegna sta sul contenitore della pagina; la tinta la cambia ogni capitolo per quello che contiene.
 */

/** Prezzi, nomi dei prodotti e date: lettere strette, che in piccolo reggono il maiuscolo. */
const CARATTERE_CIFRE = "'Barlow Condensed', 'Barlow Condensed Ripiego', 'Arial Narrow', sans-serif";

const FAMIGLIA: Readonly<Record<FontSito, string>> = {
  Urbanist: "Urbanist, system-ui, sans-serif",
  "Space Grotesk": "'Space Grotesk', system-ui, sans-serif",
  Jost: "Jost, system-ui, sans-serif",
  Allura: "Allura, cursive",
  "Barlow Condensed": CARATTERE_CIFRE,
};

/** Allura ha un solo peso e lettere piccole; il Barlow Condensed ospitato ha solo 500 e 700, e nei titoli va maiuscolo. */
const TITOLI: Partial<Record<FontSito, { peso: number; scala: number; lettere: string }>> = {
  Allura: { peso: 400, scala: 1.4, lettere: "none" },
  "Barlow Condensed": { peso: 700, scala: 1.15, lettere: "uppercase" },
};

/** Un corsivo da titoli in piccolo non si legge. */
const daTesto = (font: FontSito): FontSito => (font === "Allura" ? "Urbanist" : font);

export function variabiliInsegna({ marchio, testoMarchio, prezzo, fontTitoli, fontTesto, scheda, accento }: StileSito): CSSProperties {
  const { peso, scala, lettere } = TITOLI[fontTitoli] ?? { peso: 600, scala: 1, lettere: "none" };
  return {
    "--sito-marchio": marchio,
    "--sito-su-marchio": testoMarchio,
    "--sito-accento": accento,
    "--sito-prezzo": prezzo,
    // Il colore dei prezzi e' controllato per cifre grandi: accanto ci sono anche unita' e sconto, in piccolo
    "--sito-prezzo-testo": accentoSulBianco(prezzo),
    "--sito-su-prezzo": testoSu(prezzo),
    "--sito-cifre": CARATTERE_CIFRE,
    "--sito-titoli": FAMIGLIA[fontTitoli],
    "--sito-peso-titoli": peso,
    "--sito-scala-titoli": scala,
    "--sito-lettere-titoli": lettere,
    "--sito-raggio-scheda": scheda === "arrotondata" ? "12px" : "0px",
    "--sito-raggio-comando": scheda === "arrotondata" ? "22px" : "0px",
    fontFamily: FAMIGLIA[daTesto(fontTesto)],
  } as CSSProperties;
}

const NERO = "#000000";
/** Sotto questo contrasto con il bianco un filo della tinta non si vede. */
const FILO_VISIBILE = 1.4;

/** La tinta di un capitolo e il suo velo, quasi bianco, su cui stanno le schede; color-mix manca sui telefoni vecchi. */
export function variabiliTinta({ tinta, testo }: Pick<FondoPagina, "tinta" | "testo">, prezzo: string): CSSProperties {
  const [velo, veloChiaro] = [verso(tinta, BIANCO, 0.82), verso(tinta, BIANCO, 0.91)];
  return {
    "--sito-tinta": tinta,
    "--sito-su-tinta": testo,
    // Il filo attorno a schede e riquadri bianchi: con una veste bianca prende il colore del testo
    "--sito-filo": contrasto(tinta, BIANCO) < FILO_VISIBILE ? testo : tinta,
    "--sito-velo": velo,
    "--sito-velo-chiaro": veloChiaro,
    "--sito-prezzo-velo": finoALeggersi(prezzo, NERO, veloChiaro),
  } as CSSProperties;
}

export const CIFRE = "[font-family:var(--sito-cifre)]";
export const RAGGIO_SCHEDA = "[border-radius:var(--sito-raggio-scheda)]";
export const RAGGIO_COMANDO = "[border-radius:var(--sito-raggio-comando)]";

export const FONDO_MARCHIO = "bg-[color:var(--sito-marchio)] text-[color:var(--sito-su-marchio)]";
export const FONDO_TINTA = "bg-[color:var(--sito-tinta)] text-[color:var(--sito-su-tinta)]";
export const FONDO_VELO = "bg-[color:var(--sito-velo)]";
export const TESTO_PREZZO = "text-[color:var(--sito-prezzo-testo)]";

/** Un filo bianco attorno alle cifre che passano sopra una foto. */
export const CONTORNO_BIANCO = "[text-shadow:2px_0_white,-2px_0_white,0_2px_white,0_-2px_white]";

/** Il segno del fuoco: scuro fuori e bianco dentro, si vede sul bianco e su ogni tinta. */
export const FUOCO =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 focus-visible:ring-2 focus-visible:ring-white";

const COMANDO = `inline-flex min-h-11 items-center justify-center gap-2 px-5 text-base font-bold leading-tight ${RAGGIO_COMANDO} ${FUOCO}`;
export const PULSANTE = `${COMANDO} border-2 border-stone-900 bg-white text-stone-900 hover:bg-stone-100`;
export const PULSANTE_MARCHIO = `${COMANDO} border-2 border-transparent hover:opacity-90 ${FONDO_MARCHIO}`;
/** Si legge su ogni tinta, che sia chiara o scura. */
export const PULSANTE_SCURO = `${COMANDO} border-2 border-white bg-stone-900 text-white hover:bg-stone-700`;
/** Solo icona, 44 px: il nome sta in aria-label. */
export const PULSANTE_ICONA = `inline-flex h-11 w-11 flex-none items-center justify-center rounded-full border border-stone-300 bg-white text-stone-900 hover:bg-stone-100 disabled:opacity-40 ${FUOCO}`;

export const COLLEGAMENTO = `font-semibold underline underline-offset-4 hover:no-underline ${FUOCO}`;

/** Il contenuto della pagina, largo al massimo come quattro schede. */
export const CONTENITORE = "mx-auto w-full max-w-[82rem] px-4 sm:px-6";

/** Sul telefono una fila da scorrere di lato, con il successivo che sporge; dal tablet in su una griglia. */
export const FILA =
  "-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto overscroll-x-contain px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:gap-3.5 sm:overflow-visible sm:px-0";

/** Un campo da riempire: 16 px, o l'iPhone ingrandisce la pagina. */
export const CAMPO = `h-12 w-full border-2 border-stone-900 bg-white text-base text-stone-900 focus:border-stone-900 focus:ring-2 focus:ring-stone-900 ${RAGGIO_COMANDO}`;
