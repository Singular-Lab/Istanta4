// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import SoloDaComputer, { soloDaComputer } from ".";

/** Uno schermo finto: corrisponde a "(max-width: 1023.98px)" quando è più stretto di 1024 px. */
function schermoLargo(larghezza: number) {
  const ascoltatori = new Set<() => void>();
  let attuale = larghezza;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      const massimo = Number(/max-width:\s*([\d.]+)px/.exec(query)?.[1] ?? Infinity);
      return attuale <= massimo;
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => ascoltatori.add(fn),
    removeEventListener: (_: string, fn: () => void) => ascoltatori.delete(fn),
  }));
  return {
    ruota(nuova: number) {
      attuale = nuova;
      act(() => ascoltatori.forEach((fn) => fn()));
    },
  };
}

const DESCRIZIONE = "Il menabò si compone trascinando: servono uno schermo largo e il mouse.";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SoloDaComputer", () => {
  it("su un telefono mostra l'avviso al posto della pagina, che non viene montata", () => {
    schermoLargo(390);
    const montata = vi.fn();
    function Strumento() {
      montata();
      return <p>griglia delle pagine</p>;
    }
    render(
      <MemoryRouter>
        <SoloDaComputer descrizione={DESCRIZIONE}>
          <Strumento />
        </SoloDaComputer>
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "Da usare su un computer" })).toBeInTheDocument();
    expect(screen.getByText(DESCRIZIONE)).toBeInTheDocument();
    expect(screen.queryByText("griglia delle pagine")).not.toBeInTheDocument();
    expect(montata).not.toHaveBeenCalled();
  });

  it("su un computer mostra la pagina senza avviso", () => {
    schermoLargo(1280);
    render(
      <MemoryRouter>
        <SoloDaComputer descrizione={DESCRIZIONE}>
          <p>griglia delle pagine</p>
        </SoloDaComputer>
      </MemoryRouter>
    );

    expect(screen.getByText("griglia delle pagine")).toBeInTheDocument();
    expect(screen.queryByText("Da usare su un computer")).not.toBeInTheDocument();
  });

  it("a 1024 px esatti la pagina c'è: il limite è sotto i 1024", () => {
    schermoLargo(1024);
    render(
      <MemoryRouter>
        <SoloDaComputer descrizione={DESCRIZIONE}>
          <p>griglia delle pagine</p>
        </SoloDaComputer>
      </MemoryRouter>
    );

    expect(screen.getByText("griglia delle pagine")).toBeInTheDocument();
  });

  it("girando il tablet oltre i 1024 px la pagina compare", () => {
    const schermo = schermoLargo(800);
    render(
      <MemoryRouter>
        <SoloDaComputer descrizione={DESCRIZIONE}>
          <p>griglia delle pagine</p>
        </SoloDaComputer>
      </MemoryRouter>
    );
    expect(screen.queryByText("griglia delle pagine")).not.toBeInTheDocument();

    schermo.ruota(1180);

    expect(screen.getByText("griglia delle pagine")).toBeInTheDocument();
  });

  it("Torna indietro riporta alla pagina da cui è stato aperto", async () => {
    schermoLargo(390);
    const Strumento = soloDaComputer(() => <p>griglia</p>, { descrizione: DESCRIZIONE, aSchermoIntero: true });
    render(
      <MemoryRouter initialEntries={["/promozioni/in-corso/dettagli/p1", "/promozioni/in-corso/dettagli/p1/menabo"]} initialIndex={1}>
        <Routes>
          <Route path="/promozioni/in-corso/dettagli/p1" element={<p>dettaglio della promo</p>} />
          <Route path="/promozioni/in-corso/dettagli/p1/menabo" element={<Strumento />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.click(screen.getByRole("button", { name: "Torna indietro" }));

    expect(screen.getByText("dettaglio della promo")).toBeInTheDocument();
  });

  it("aperto in una nuova scheda, Torna indietro porta all'indirizzo di ritorno", async () => {
    schermoLargo(390);
    const Editor = soloDaComputer(() => <p>editor</p>, { descrizione: DESCRIZIONE, ritorno: "/webliant/workspace" });
    render(
      <MemoryRouter initialEntries={["/webliant/workspace/editor"]}>
        <Routes>
          <Route path="/webliant/workspace" element={<p>elenco dei workspace</p>} />
          <Route path="/webliant/workspace/editor" element={<Editor />} />
        </Routes>
      </MemoryRouter>
    );

    await userEvent.click(screen.getByRole("button", { name: "Torna indietro" }));

    expect(screen.getByText("elenco dei workspace")).toBeInTheDocument();
  });

  it("senza matchMedia (rendering lato server) vale la vista del computer", () => {
    vi.stubGlobal("matchMedia", undefined);
    render(
      <MemoryRouter>
        <SoloDaComputer descrizione={DESCRIZIONE}>
          <p>griglia delle pagine</p>
        </SoloDaComputer>
      </MemoryRouter>
    );

    expect(screen.getByText("griglia delle pagine")).toBeInTheDocument();
  });
});
