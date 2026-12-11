import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import colors from "tailwindcss/colors.js";
import { describe, expect, it } from "vitest";
import config, { FONDO_PAGINA_SCURO, MARCHIO, NEUTRI, STATI, SUPERFICIE, TINTE_SCURE, TONI } from "../../tailwind.config.js";

const tema = (config as { theme: { extend: Record<string, Record<string, unknown>> } }).theme.extend;

describe("token del design system", () => {
  it("definisce la scala tipografica piccola al posto di xxs", () => {
    expect(tema.fontSize).toHaveProperty("3xs");
    expect(tema.fontSize).toHaveProperty("2xs");
    expect(tema.fontSize).not.toHaveProperty("xxs");
  });

  it("definisce raggi e ombre con nomi propri, senza alterare quelli di Tailwind", () => {
    expect(Object.keys(tema.borderRadius).sort()).toEqual(["card", "control"]);
    expect(Object.keys(tema.boxShadow).sort()).toEqual(["card", "overlay"]);
  });

  it("usa slate come neutro", () => {
    expect(tema.colors.neutral).toBe(tema.colors.slate);
    expect(NEUTRI.chiaro[500]).toBe("#64748b");
  });
});


/** Rapporto di contrasto WCAG fra due colori esadecimali. */
const contrasto = (a: string, b: string): number => {
  const luminanza = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [chiaro, scuro] = [luminanza(a), luminanza(b)].sort((x, y) => y - x);
  return (chiaro + 0.05) / (scuro + 0.05);
};

describe("tema chiaro e scuro", () => {
  const variabile = (nome: string) => `rgb(var(--${nome}) / <alpha-value>)`;

  it("slate e lo sfondo bianco seguono il tema, il testo bianco resta bianco", () => {
    const slate = tema.colors.slate as Record<string, string>;
    expect(slate[600]).toBe(variabile("neutro-600"));
    expect((tema.backgroundColor as Record<string, unknown>).white).toBe(variabile("superficie"));
    expect((tema.gradientColorStops as Record<string, unknown>).white).toBe(variabile("superficie"));
    expect(tema.colors).not.toHaveProperty("white");
    expect((tema.textColor as Record<string, unknown>).white).toBeUndefined();
    // La scala fissa per gli elementi sempre scuri
    expect((tema.colors.ardesia as Record<string, string>)[900]).toBe(colors.slate[900]);
  });

  it("nel tema chiaro i colori restano quelli di sempre", () => {
    expect(NEUTRI.chiaro).toBe(colors.slate);
    expect(SUPERFICIE.chiaro).toBe("#ffffff");
    expect(STATI.chiaro.primary).toEqual({ sfondo: "#03045e", testo: "#03045e" });
    expect(STATI.chiaro.danger.sfondo).toBe(colors.red[700]);
    expect(MARCHIO.chiaro).toEqual({ sfondo: "#03045e", testo: "#03045e" });
    for (const stato of Object.values(STATI.chiaro)) expect(stato.testo).toBe(stato.sfondo);
  });

  it("il tema scuro definisce ogni grado della scala e ogni tono", () => {
    expect(Object.keys(NEUTRI.scuro)).toEqual(Object.keys(colors.slate));
    expect(Object.keys(STATI.scuro)).toEqual(Object.keys(STATI.chiaro));
    expect(Object.keys(TONI.scuro)).toEqual(Object.keys(TONI.chiaro));
  });

  it("nel tema scuro i testi hanno almeno 4,5:1 sulle superfici", () => {
    const fondi = [SUPERFICIE.scuro, NEUTRI.scuro[50], NEUTRI.scuro[100], FONDO_PAGINA_SCURO.alto, FONDO_PAGINA_SCURO.basso];
    const testi = [
      NEUTRI.scuro[500], NEUTRI.scuro[600], NEUTRI.scuro[700], NEUTRI.scuro[800], NEUTRI.scuro[900],
      MARCHIO.scuro.testo, TONI.scuro["testo-tenue"], TONI.scuro.marchio,
      ...Object.entries(STATI.scuro).filter(([nome]) => !["secondary", "light"].includes(nome)).map(([, stato]) => stato.testo),
    ];
    for (const fondo of fondi) for (const testo of testi) {
      expect(contrasto(testo, fondo), `${testo} su ${fondo}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("nel tema scuro il testo bianco resta leggibile sul primario, sul pericolo e sul blu del marchio", () => {
    for (const sfondo of [STATI.scuro.primary.sfondo, STATI.scuro.danger.sfondo, MARCHIO.scuro.sfondo]) {
      expect(contrasto("#ffffff", sfondo), sfondo).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("nel tema scuro il blu pieno e' il navy del marchio: si stacca dalla card ma non e' un indaco acceso", () => {
    for (const sfondo of [STATI.scuro.primary.sfondo, MARCHIO.scuro.sfondo]) {
      expect(contrasto(sfondo, SUPERFICIE.scuro), sfondo).toBeGreaterThanOrEqual(1.5);
      // L'indaco di prima (#4f5fea) arrivava a 3:1 sulla card: il navy resta sotto 2:1
      expect(contrasto(sfondo, SUPERFICIE.scuro), sfondo).toBeLessThan(2);
    }
  });

  it("nel tema scuro i grigi sono neutri, non bluastri", () => {
    const croma = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return Math.max(r, g, b) - Math.min(r, g, b);
    };
    const grigi = [...Object.values(NEUTRI.scuro), SUPERFICIE.scuro, FONDO_PAGINA_SCURO.alto, FONDO_PAGINA_SCURO.basso,
      TONI.scuro["bordo-tenue"], TONI.scuro["bordo-tenue-forte"], TONI.scuro["testo-tenue"]];
    for (const grigio of grigi) expect(croma(grigio), grigio).toBeLessThanOrEqual(10);
  });

  it("i badge sono uguali nei due temi: fondo pastello e testo scuro", () => {
    for (const nome of Object.keys(TONI.chiaro).filter((n) => /^(pastiglia|info|errore|attenzione|ok)-/.test(n))) {
      expect(TONI.scuro[nome], nome).toBe(TONI.chiaro[nome]);
    }
  });

  it("i badge hanno almeno 4,5:1 fra testo e fondo nei due temi", () => {
    for (const toni of [TONI.chiaro, TONI.scuro]) {
      for (const tipo of ["info", "errore", "attenzione", "ok"] as const) {
        expect(contrasto(toni[`${tipo}-testo`], toni[`${tipo}-sfondo`]), tipo).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrasto(toni.marchio, toni["marchio-tenue"])).toBeGreaterThanOrEqual(4.5);
      expect(contrasto(toni["pastiglia-testo"], toni["pastiglia-sfondo"])).toBeGreaterThanOrEqual(4.5);
    }
  });

  describe("tinte delle tonalità", () => {
    /** Colore del velo "rgb(r g b / a)" steso sulla superficie scura, in esadecimale. */
    const velo = (valore: string) => {
      const [r, g, b, a] = /rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(valore)!.slice(1).map(Number);
      const fondo = [1, 3, 5].map((i) => parseInt(SUPERFICIE.scuro.slice(i, i + 2), 16));
      return `#${[r, g, b].map((c, i) => Math.round(a * c + (1 - a) * fondo[i]).toString(16).padStart(2, "0")).join("")}`;
    };

    /** Il CSS che Tailwind genera con questa configurazione per le classi date. */
    const cssPer = async (classi: string) => {
      const risultato = await postcss([
        tailwindcss({ ...config, content: [{ raw: `<div class="${classi}"></div>`, extension: "html" }] }),
      ]).process("@tailwind utilities;", { from: undefined });
      return risultato.css.replace(/\s+/g, " ");
    };

    it("fondi pastello diventano un velo, testi scuri si schiariscono, bordi pastello si scuriscono", () => {
      expect(TINTE_SCURE["bg-red-100"].backgroundColor).toMatch(/^rgb\(239 68 68 \/ 0\.\d+\)$/);
      expect(TINTE_SCURE["text-red-700"].color).toBe(colors.red[300]);
      expect(TINTE_SCURE["text-sky-800"].color).toBe(colors.sky[200]);
      expect(TINTE_SCURE["border-amber-200"].borderColor).toMatch(/^rgb\(245 158 11 \/ 0\.\d+\)$/);
      // Le tinte forti e i testi chiari non cambiano: bottoni pieni e testi su fondi scuri restano come sono
      expect(TINTE_SCURE["bg-red-600"]).toBeUndefined();
      expect(TINTE_SCURE["text-indigo-200"]).toBeUndefined();
    });

    it("Tailwind le genera solo sotto .dark, solo per le classi usate, anche con le varianti", async () => {
      const css = await cssPer("bg-red-100 text-red-700 hover:bg-blue-50 dark:text-red-400");

      // Il tema chiaro resta quello di Tailwind
      expect(css).toContain(".bg-red-100 { --tw-bg-opacity: 1; background-color: rgb(254 226 226 / var(--tw-bg-opacity, 1)) }");
      expect(css).toContain(`.dark .bg-red-100 { background-color: ${TINTE_SCURE["bg-red-100"].backgroundColor} }`);
      expect(css).toContain(`.dark .text-red-700 { color: ${colors.red[300]} }`);
      expect(css).toContain(`.dark .hover\\:bg-blue-50:hover { background-color: ${TINTE_SCURE["bg-blue-50"].backgroundColor} }`);
      // Una classe che non compare nel codice non pesa sul CSS
      expect(css).not.toContain("bg-pink-200");
      // Un dark: scritto nel componente viene dopo, a parità di specificità, e vince
      expect(css.indexOf(".dark\\:text-red-400")).toBeGreaterThan(css.indexOf(".dark .text-red-700"));
    });

    it("un dark: che ripete una classe delle tinte prende anche lui il velo, e con un selettore piu' forte", async () => {
      const css = await cssPer("bg-red-100 dark:bg-red-100");
      expect(css).toContain(`.dark .dark\\:bg-red-100:is(.dark *) { background-color: ${TINTE_SCURE["bg-red-100"].backgroundColor} }`);
    });

    it("nessun componente ripete con dark: una classe delle tinte: per il colore chiaro si usa un token fisso", () => {
      const sorgenti = path.resolve(__dirname, "..");
      const file = readdirSync(sorgenti, { recursive: true, encoding: "utf8" })
        .filter((nome) => /\.(tsx?|css)$/.test(nome) && !/\.test\.tsx?$/.test(nome));
      const classe = /dark:(?:[a-z-]+:)*((?:bg|border|text)-[a-z]+-\d+)(?![\w/-])/g;
      const ripetute = file.flatMap((nome) =>
        [...readFileSync(path.join(sorgenti, nome), "utf8").matchAll(classe)]
          .filter(([, tinta]) => tinta in TINTE_SCURE)
          .map(([trovata]) => `${nome}: ${trovata}`));
      expect(ripetute).toEqual([]);
    });

    it("ogni testo schiarito ha almeno 4,5:1 sulla superficie e su ogni velo della sua tinta", () => {
      for (const [classe, { color }] of Object.entries(TINTE_SCURE)) {
        if (!color) continue;
        const tinta = /^text-([a-z]+)-/.exec(classe)![1];
        const fondi = [SUPERFICIE.scuro, ...Object.entries(TINTE_SCURE)
          .filter(([c]) => c.startsWith(`bg-${tinta}-`))
          .map(([, regola]) => velo(regola.backgroundColor))];
        for (const fondo of fondi) expect(contrasto(color, fondo), `${classe} su ${fondo}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  });
});
