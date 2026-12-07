import { readFileSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import { describe, expect, it } from "vitest";
import config, { FONDO_PAGINA_SCURO } from "../../../../tailwind.config.js";

const PAGINE = path.resolve(__dirname, "../..");
const sorgente = (file: string) => readFileSync(path.join(PAGINE, file), "utf8");

/** Le regole CSS del tema scuro che Tailwind genera per le classi del sorgente. */
const regoleScure = async (testo: string) => {
  const risultato = await postcss([
    tailwindcss({ ...config, content: [{ raw: testo, extension: "tsx" }] }),
  ]).process("@tailwind utilities;", { from: undefined });
  return risultato.css
    .replace(/\s+/g, " ")
    .split("}")
    .filter((regola) => regola.includes(":is(.dark *)"));
};

const rgb = (esadecimale: string) =>
  [1, 3, 5].map((i) => parseInt(esadecimale.slice(i, i + 2), 16)).join(" ");

describe("schermate di accesso nel tema scuro", () => {
  it("lo sfondo animato è il viola quasi nero dell'app: fondo della pagina con il velo del marchio, senza il blu acceso", async () => {
    const scure = await regoleScure(sorgente("HubLogin/components/HubBackground.tsx"));

    // Fondo opaco della pagina scura sotto il velo
    expect(scure.some((r) => r.includes(`background-color: rgb(${rgb(FONDO_PAGINA_SCURO.alto)}`))).toBe(true);
    // Il velo del marchio al 30%, come la barra in alto dell'app, al posto della sfumatura theme-1/theme-2 piena
    expect(scure.some((r) => r.includes("--tw-gradient-from: rgb(var(--color-theme-1) / 0.3)"))).toBe(true);
    expect(scure.some((r) => r.includes("--tw-gradient-to: rgb(var(--color-theme-1) / 0.3)"))).toBe(true);
    expect(scure.some((r) => r.includes("--color-theme-2"))).toBe(false);
  });

  it("la card ha un bordo appena visibile, non il bordo chiaro del tema chiaro", async () => {
    const scure = await regoleScure(sorgente("HubLogin/components/CardAccesso.tsx"));

    expect(scure.some((r) => r.includes("dark\\:border-white\\/10") && r.includes("border-color: rgb(255 255 255 / 0.1)"))).toBe(true);
  });

  it.each(["HubLogin/index.tsx", "RecuperoPassword/index.tsx", "ResetPassword/index.tsx"])(
    "%s: i pulsanti principali perdono la sfumatura blu e prendono il colore primario del tema scuro",
    async (file) => {
      const testo = sorgente(file);
      const sfumature = testo.match(/bg-gradient-to-r from-theme-1\/90 to-theme-2\/90[^"]*/g) ?? [];

      expect(sfumature.length).toBeGreaterThan(0);
      for (const classi of sfumature) expect(classi.split(" ")).toContain("dark:bg-none");
      const scure = await regoleScure(testo);
      expect(scure.some((r) => r.includes("dark\\:bg-none") && r.includes("background-image: none"))).toBe(true);
    }
  );
});
