import { readFileSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import { describe, expect, it } from "vitest";
import config, { FONDO_PAGINA_SCURO } from "../../../tailwind.config.js";

/** Le regole CSS che Tailwind genera per le classi della barra in alto durante lo scorrimento. */
const regoleBarraAttiva = async () => {
  const sorgente = readFileSync(path.resolve(__dirname, "index.tsx"), "utf8");
  const risultato = await postcss([
    tailwindcss({ ...config, content: [{ raw: sorgente, extension: "tsx" }] }),
  ]).process("@tailwind utilities;", { from: undefined });
  return risultato.css
    .replace(/\s+/g, " ")
    .split("}")
    .filter((regola) => regola.includes("top-bar--active"));
};

describe("barra in alto durante lo scorrimento", () => {
  it("nel tema chiaro resta la sfumatura del marchio", async () => {
    const chiare = (await regoleBarraAttiva()).filter((regola) => !regola.includes(".dark"));
    expect(chiare.some((regola) => regola.includes("--tw-gradient-from") && regola.includes("--color-theme-1"))).toBe(true);
  });

  it("nel tema scuro è un viola quasi nero unito e opaco: velo del marchio sul fondo della pagina, senza bordo né ombra", async () => {
    const scure = (await regoleBarraAttiva()).filter((regola) => regola.includes(":is(.dark *)"));
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(FONDO_PAGINA_SCURO.alto.slice(i, i + 2), 16));
    // Fondo opaco della pagina: il contenuto che scorre sotto non si vede
    expect(scure.some((regola) => regola.includes(`background-color: rgb(${r} ${g} ${b}`))).toBe(true);
    // Partenza e arrivo uguali: un colore unito, non una sfumatura
    expect(scure.some((regola) => regola.includes("--tw-gradient-from: rgb(var(--color-theme-1) / 0.3)"))).toBe(true);
    expect(scure.some((regola) => regola.includes("--tw-gradient-to: rgb(var(--color-theme-1) / 0.3)"))).toBe(true);
    expect(scure.some((regola) => regola.includes("--tw-shadow: 0 0 #0000"))).toBe(true);
    // Il bordo resta quello trasparente della barra attiva: nessuna regola scura lo ricolora
    expect(scure.some((regola) => regola.includes("border-color"))).toBe(false);
  });
});
