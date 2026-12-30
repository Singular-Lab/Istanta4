// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const finti = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/components/SessionChecker", () => ({ default: (Componente: unknown) => Componente }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: vi.fn() }) }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: finti.get } }));

import RisultatoConfrontoTracciati from ".";

const PERCORSO_CONFRONTO = "/promozioni/in-corso/dettagli/p1/report/c1";

const apri = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[PERCORSO_CONFRONTO]}>
        <Routes>
          <Route path="/promozioni/in-corso/dettagli/:idPromo/report/:guidIdConfronto" element={<RisultatoConfrontoTracciati />} />
          <Route path="/promozioni/in-corso/dettagli/:idPromo" element={<p>Dettaglio della promo</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("Risultato del confronto tracciati", () => {
  beforeEach(() => {
    finti.get.mockReset();
  });

  it("se il confronto non arriva mostra il motivo invece di tornare alla promo", async () => {
    finti.get.mockImplementation((url: string) =>
      url.startsWith("/tracciati/momenti/confronti/")
        ? Promise.reject(new Error("Servizio confronti non raggiungibile"))
        : Promise.resolve({ nomePromo: "Volantino ottobre" })
    );
    apri();

    const avviso = await screen.findByRole("alert");
    expect(avviso).toHaveTextContent("Impossibile caricare il confronto");
    expect(avviso).toHaveTextContent("Servizio confronti non raggiungibile");
    expect(screen.queryByText("Dettaglio della promo")).not.toBeInTheDocument();
  });

  it("Riprova richiede di nuovo il confronto", async () => {
    finti.get.mockImplementation((url: string) =>
      url.startsWith("/tracciati/momenti/confronti/")
        ? Promise.reject(new Error("Servizio confronti non raggiungibile"))
        : Promise.resolve({ nomePromo: "Volantino ottobre" })
    );
    apri();

    await screen.findByRole("alert");
    const richiesteConfronto = () =>
      finti.get.mock.calls.filter(([url]) => String(url).startsWith("/tracciati/momenti/confronti/c1")).length;
    expect(richiesteConfronto()).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));

    await waitFor(() => expect(richiesteConfronto()).toBe(2));
  });

  describe("variazioni per tema", () => {
    const riga = (codice: string, tema: string) => ({
      codice,
      reparto: "Drogheria",
      tipo: "singolo",
      extraFields: { descrizione: `Prodotto ${codice}`, tema },
      changes: [
        { campo: "prezzo", label: "Prezzo promo", valoreA: `prima ${codice}`, valoreB: `dopo ${codice}`, isNumeric: true, delta: 1, deltaPercent: "+10%" },
      ],
    });
    const conReport = (extraColumns?: { key: string; label: string }[]) =>
      finti.get.mockImplementation((url: string) =>
        Promise.resolve(
          url.startsWith("/tracciati/momenti/confronti/")
            ? {
                report: {
                  title: "Confronto",
                  generatedAt: "2026-12-24T10:00:00.000Z",
                  widgets: [
                    {
                      id: "price-diff",
                      type: "price_diff",
                      title: "Variazioni per referenza",
                      labelA: "A",
                      labelB: "B",
                      extraColumns,
                      rows: [riga("001", "VINI"), riga("002", "CHIMICA"), riga("003", "-"), riga("004", "VINI")],
                    },
                  ],
                },
              }
            : { nomePromo: "Volantino ottobre" }
        )
      );
    const COLONNE = [{ key: "descrizione", label: "Descrizione" }, { key: "tema", label: "Tema" }];
    const codici = () => screen.getAllByText(/^00\d$/).map((e) => e.textContent);
    const temi = () => screen.queryAllByRole("heading", { level: 3 }).map((e) => e.parentElement?.textContent);

    it("mette vicine le referenze dello stesso tema, sotto la sua intestazione", async () => {
      conReport(COLONNE);
      apri();

      await screen.findByText("001");
      expect(codici()).toEqual(["002", "001", "004", "003"]);
      expect(temi()).toEqual(["CHIMICA(1)", "VINI(2)", "Senza tema(1)"]);
      expect(screen.queryByRole("columnheader", { name: "Tema" })).not.toBeInTheDocument();
    });

    it("la ricerca per tema lascia solo quel tema e la riga aperta è quella scelta", async () => {
      conReport(COLONNE);
      apri();

      await screen.findByText("001");
      fireEvent.change(screen.getByLabelText("Cerca per codice referenza"), { target: { value: "vini" } });
      await waitFor(() => expect(codici()).toEqual(["001", "004"]));
      expect(temi()).toEqual(["VINI(2)"]);

      fireEvent.click(screen.getByRole("button", { name: "Espandi 004" }));
      expect(screen.getByText("dopo 004")).toBeInTheDocument();
      expect(screen.queryByText("dopo 001")).not.toBeInTheDocument();
    });

    it("senza la colonna del tema l'elenco resta com'è", async () => {
      conReport();
      apri();

      await screen.findByText("001");
      expect(codici()).toEqual(["001", "002", "003", "004"]);
      expect(temi()).toEqual([]);
    });
  });

  describe("format di entranti e uscenti", () => {
    const riga = (codice: string, format?: string) => ({
      codice, format, descrizione: `Prodotto ${codice}`, tipo: "singolo", tema: "VINI", tipo_evento: "-",
      prestazione: "-", prezzo: "1,00", prezzo_continuo: "2,00", txt_sconto: "50",
    });
    const conTabella = (labelFormat: string | undefined, rows: ReturnType<typeof riga>[]) =>
      finti.get.mockImplementation((url: string) =>
        Promise.resolve(
          url.startsWith("/tracciati/momenti/confronti/")
            ? {
                report: {
                  title: "Confronto",
                  generatedAt: "2026-12-29T10:00:00.000Z",
                  widgets: [
                    {
                      id: "table-referenze-entranti", type: "grouped_table", title: "Referenze Entranti",
                      labelFormat, totalCount: rows.length, groups: [{ reparto: "DROGHERIA", rows }],
                    },
                  ],
                },
              }
            : { nomePromo: "Volantino ottobre" }
        )
      );

    it("mostra la colonna con il nome del format e il valore di ogni referenza", async () => {
      conTabella("Format 2", [riga("001", "MG"), riga("002", "-")]);
      apri();

      const intestazione = await screen.findByText("Format 2");
      expect(intestazione.previousElementSibling).toHaveTextContent("Tema");
      expect(intestazione.nextElementSibling).toHaveTextContent("Sconto");
      expect(screen.getByText("MG")).toBeInTheDocument();
    });

    it("un confronto salvato prima resta senza la colonna", async () => {
      conTabella(undefined, [riga("001")]);
      apri();

      await screen.findByText("001");
      expect(screen.queryByText(/^Format/)).not.toBeInTheDocument();
      expect(screen.getByText("Tema").nextElementSibling).toHaveTextContent("Sconto");
    });
  });
});
