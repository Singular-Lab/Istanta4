import { readFileSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import { describe, expect, it } from "vitest";
import config from "../../../tailwind.config.js";

// Spec interfaccia-operatore, "Fidelity utilizzabile da telefono": zoom con due dita libero, nessun
// ingrandimento da solo toccando un campo, controlli da 24 px sugli schermi a tocco.
const leggi = (relativo: string) => readFileSync(path.resolve(__dirname, relativo), "utf8");
const compatto = (css: string) => css.replace(/\s+/g, " ");

describe("pagina su telefono", () => {
  it("il viewport non blocca lo zoom con due dita", () => {
    const viewport = /<meta name="viewport" content="([^"]*)"/.exec(leggi("../../../index.html"))?.[1];

    expect(viewport).toBe("width=device-width, initial-scale=1");
    expect(viewport).not.toMatch(/maximum-scale|user-scalable/);
  });

  it("sotto sm i campi di testo sono a 16 px, così iOS non ingrandisce la pagina al tocco", () => {
    const css = compatto(leggi("components/_telefono.css"));

    expect(leggi("app.css")).toContain('@import "./components/_telefono.css";');
    expect(css).toMatch(/@media \(max-width: 639px\) \{ input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)[^{]*, select, textarea \{ font-size: 16px !important; \}/);
  });

  it("caselle e interruttori non vengono ingranditi a 16 px: la regola esclude checkbox e radio", () => {
    const css = compatto(leggi("components/_telefono.css"));

    expect(css).toContain(':not([type="checkbox"])');
    expect(css).toContain(':not([type="radio"])');
  });

  it("la variante touch vale solo sugli schermi a tocco", async () => {
    const risultato = await postcss([
      tailwindcss({ ...config, content: [{ raw: '<b class="touch:h-6 touch:min-h-6">', extension: "html" }] }),
    ]).process("@tailwind utilities;", { from: undefined });
    const css = compatto(risultato.css);

    // postcss può omettere l'ultimo ";" prima della "}"
    expect(css).toMatch(/@media \(pointer: coarse\) \{ \.touch\\:h-6 \{ height: 1\.5rem;? \}/);
    expect(css).toMatch(/\.touch\\:min-h-6 \{ min-height: 1\.5rem;? \}/);
  });

  it("sugli schermi a tocco la × che toglie una voce di TomSelect è almeno 24 px", () => {
    const css = compatto(leggi("vendors/tom-select.css"));

    expect(css).toMatch(/@media \(pointer: coarse\) \{ &\.ts-wrapper\.plugin-remove_button \.item \.remove \{ min-width: 24px; min-height: 24px; \} \}/);
  });
});
