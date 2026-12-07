// Tipi per importare la configurazione di Tailwind (scritta in JavaScript) nei test
declare module "*tailwind.config.js" {
  import type { Config } from "tailwindcss";

  type Tema = "chiaro" | "scuro";
  type Scala = Record<string | number, string>;
  type ColoreDiStato = { sfondo: string; testo: string };

  const config: Config;
  export default config;

  /** Valori dei due temi, esportati per i test dei token (tailwind.config.js). */
  export const NEUTRI: Record<Tema, Scala>;
  export const SUPERFICIE: Record<Tema, string>;
  export const FONDO_PAGINA_SCURO: { alto: string; basso: string };
  export const STATI: Record<Tema, Record<string, ColoreDiStato>>;
  export const MARCHIO: Record<Tema, ColoreDiStato>;
  export const TONI: Record<Tema, Record<string, string>>;
  export const TINTE_SCURE: Record<string, Record<string, string>>;
}
