// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { offerteDiProva } from "./datiDiProva";
import { ElencoOfferte, righePiene } from "./ElencoOfferte";

const contesto = { baseImmagini: "/offerte/immagini/k1/0123456789abcdef", forma: "grande", inLista: new Set<string>(), onApri: vi.fn(), onLista: vi.fn() } as const;
const inVista = (contenitore: HTMLElement) => contenitore.querySelectorAll("li:not(.hidden)").length;

describe("righePiene", () => {
  it.each(["piena", "tavola"] as const)("nella disposizione %s le righe hanno tutte le offerte, e nessuna resta sola in fondo", disposizione => {
    for (let quante = 0; quante <= 40; quante++) {
      const righe = righePiene(quante, disposizione);
      expect(righe.reduce((somma, riga) => somma + riga, 0)).toBe(quante);
      expect(righe.every(riga => riga <= 4 && riga >= Math.min(quante, 2)), `${quante}: ${righe}`).toBe(true);
    }
  });
});

describe("ElencoOfferte", () => {
  it("oltre le prime chiede, e aperte le altre il fuoco va sulla prima comparsa", () => {
    const { container } = render(<ElencoOfferte offerte={offerteDiProva(20)} contesto={contesto} disposizione="piena" minimo={8} />);
    expect(inVista(container)).toBe(8);

    fireEvent.click(screen.getByRole("button", { name: "Tutte le 20 offerte" }));
    expect(inVista(container)).toBe(20);
    expect(screen.getByRole("link", { name: "Prodotto 9" })).toHaveFocus();
    expect(screen.queryByRole("button", { name: /^Tutte/ })).not.toBeInTheDocument();
  });

  it("per una o due offerte in più non mette un pulsante", () => {
    const { container } = render(<ElencoOfferte offerte={offerteDiProva(10)} contesto={contesto} disposizione="piena" minimo={8} />);
    expect(inVista(container)).toBe(10);
    expect(screen.queryByRole("button", { name: /^Tutte/ })).not.toBeInTheDocument();
  });

  it("si fermano sempre righe intere", () => {
    const { container } = render(<ElencoOfferte offerte={offerteDiProva(30)} contesto={contesto} disposizione="tavola" minimo={8} />);
    // 3 + 4 + 3
    expect(inVista(container)).toBe(10);
  });
});
