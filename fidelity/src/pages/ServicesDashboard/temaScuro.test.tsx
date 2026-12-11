// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import { MemoryRouter } from "react-router-dom";
import tailwindcss from "tailwindcss";
import colors from "tailwindcss/colors";
import { describe, expect, it } from "vitest";
import config, { FONDO_PAGINA_SCURO } from "../../../tailwind.config.js";
import UserWelcome from "./components/UserWelcome";

const sorgente = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");

/** Le regole CSS che Tailwind genera per le classi del sorgente, una per elemento dell'array. */
const regole = async (testo: string) => {
  const risultato = await postcss([
    tailwindcss({ ...config, content: [{ raw: testo, extension: "tsx" }] }),
  ]).process("@tailwind utilities;", { from: undefined });
  return risultato.css.replace(/\s+/g, " ").split("}");
};
const scure = (tutte: string[]) => tutte.filter((r) => r.includes(":is(.dark *)"));

describe("hub dei servizi nel tema scuro", () => {
  it("lo sfondo è quello delle pagine dell'app, con il velo del marchio in alto, e non il grigio della superficie", async () => {
    const regoleScure = scure(await regole(sorgente("index.tsx")));

    expect(regoleScure.some((r) => r.includes(`--tw-gradient-from: ${FONDO_PAGINA_SCURO.alto}`))).toBe(true);
    expect(regoleScure.some((r) => r.includes(`--tw-gradient-to: ${FONDO_PAGINA_SCURO.basso}`))).toBe(true);
    expect(regoleScure.some((r) => r.includes("--tw-gradient-from: rgb(var(--color-theme-1) / 0.3)"))).toBe(true);
    // La grana e il bagliore azzurro schiariscono il fondo scuro: nel tema scuro non ci sono
    expect(sorgente("index.tsx")).toMatch(/opacity-\[0\.04\] dark:hidden/);
    expect(sorgente("index.tsx")).toMatch(/bg-theme-2\/\[0\.10\][^"]*dark:hidden/);
  });

  it("il benvenuto e la tessera in evidenza sfumano dal marchio al viola quasi nero, non verso l'azzurro di theme-2", async () => {
    for (const file of ["components/UserWelcome.tsx", "components/FeaturedServiceCard.tsx"]) {
      const regoleScure = scure(await regole(sorgente(file)));
      expect(regoleScure.some((r) => r.includes("--tw-gradient-to: rgb(var(--color-theme-1) / 0.25)")), file).toBe(true);
    }
  });

  it("l'intestazione della scheda Info resta scura in entrambi i temi, così il titolo bianco si legge", async () => {
    const testo = sorgente("components/ServiceDetailsModal.tsx");

    // slate nel tema scuro si inverte: 800 e 900 diventerebbero chiari sotto un titolo bianco
    expect(testo).not.toMatch(/from-slate-[89]00|to-slate-[89]00|via-slate-[89]00/);
    const tutte = await regole(testo);
    expect(tutte.some((r) => r.includes(".from-ardesia-800") && r.includes(`--tw-gradient-from: ${colors.slate[800]}`))).toBe(true);
    // Le barre di avanzamento dei video sono bianche anche nel tema scuro (bg-white diventerebbe la superficie)
    expect(testo).not.toMatch(/\bbg-white\b(?!\/)[^"]*rounded-full/);
  });
});

describe("pulsante Esci del benvenuto", () => {
  it("su fondo del marchio ha un velo bianco e testo bianco: non è un pulsante bianco con il testo bianco", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <UserWelcome email="utente@esempio.it" tipoUtente="Superadmin" />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const esci = screen.getByRole("button", { name: /Esci/ });
    const classi = esci.className.split(" ");
    expect(classi).toContain("text-white");
    expect(classi).toContain("bg-bianco/10");
    expect(classi).not.toContain("bg-white");
    // Anche al passaggio del mouse resta un velo bianco, non il grigio chiaro di outline-secondary
    expect(classi).toContain("[&:hover:not(:disabled)]:bg-bianco/20");
    expect(classi).not.toContain("[&:hover:not(:disabled)]:bg-slate-50");
  });
});
