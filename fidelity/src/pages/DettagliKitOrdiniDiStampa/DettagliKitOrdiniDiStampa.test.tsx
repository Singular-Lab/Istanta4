// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// jsdom non implementa ResizeObserver, usato da Headless UI all'apertura di Dialog e Popover
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const finti = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
  post: vi.fn(),
}));

vi.mock("@/components/SessionChecker", () => ({ default: (Componente: unknown) => Componente }));
vi.mock("@/query/query", () => ({ useFetchKitRuntimeFilesPaginated: () => finti.query }));
vi.mock("@/components/PreviewImmaginePdf", () => ({ PreviewImmaginePdf: () => null }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: finti.post, getUrl: () => "" } }));

import DettagliKitOrdiniDiStampa from ".";

const file = (id: string, nome: string, stato?: string) => ({
  id,
  nome,
  id_runtime: "kit-1",
  url: `https://anteprime.test/${id}.png`,
  pages: 1,
  tipo_export_codice: "PDF_STAMPA",
  meta_olimpo_cloud: {},
  log: stato ? { stato, data_registrazione: "2026-09-03T10:30:00" } : undefined,
});

const datiPagina = (files: unknown[], totalPages = 1) => ({
  files,
  totalItems: totalPages * 24,
  totalPages,
  currentPage: 1,
  pageSize: 24,
  stats: { totalFiles: totalPages * 24, inRevisionCount: 0, filesWithMetaCount: 0, duplicateCount: 0 },
});

const apri = async (kit: Record<string, unknown> = { guidId: "kit-1", titolo: "Kit volantino" }, intestazione = "Kit volantino") => {
  const router = createMemoryRouter(
    [
      {
        path: "/ods-in-corso/kit-dettagli",
        loader: () => ({
          kit,
          proprieta: { data: [], success: true, timestamp: new Date() },
          idKit: "kit-1",
        }),
        element: <DettagliKitOrdiniDiStampa />,
      },
    ],
    { initialEntries: ["/ods-in-corso/kit-dettagli?id=kit-1"] }
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByRole("heading", { name: intestazione });
};

describe("Dettagli kit dell'ordine di stampa", () => {
  beforeEach(() => {
    finti.query = { data: datiPagina([]), isLoading: false, isFetching: false, isError: false, error: null, refetch: vi.fn() };
  });

  // Spec interfaccia-operatore "Nome leggibile del kit di lavorazione": fuori dalla pagina della promozione
  // il kit si chiama con la promozione davanti; il titolo tecnico resta come codice
  it("l'intestazione nomina il kit con promozione, formato, insegna e area e mostra il codice", async () => {
    await apri(
      { guidId: "kit-1", titolo: "VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY", nome: "Volantino, Superstore Emilia", promo: { nome: "P2620 Natale" } },
      "P2620 Natale, Volantino, Superstore Emilia",
    );

    expect(screen.getByText("Codice: VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY")).toBeInTheDocument();
  });

  it("senza nome leggibile l'intestazione resta il titolo tecnico, senza codice", async () => {
    await apri({ guidId: "kit-1", titolo: "VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY", nome: null }, "VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY");

    expect(screen.queryByText(/^Codice:/)).not.toBeInTheDocument();
    expect(screen.getByText("Visualizza i file associati al kit")).toBeInTheDocument();
  });

  it("se i file non arrivano mostra il motivo al posto di Nessun file trovato e Riprova ricarica", async () => {
    const refetch = vi.fn();
    finti.query = {
      data: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: new Error("Servizio file non raggiungibile"),
      refetch,
    };
    await apri();

    const avviso = screen.getByRole("alert");
    expect(avviso).toHaveTextContent("Impossibile caricare i file del kit");
    expect(avviso).toHaveTextContent("Servizio file non raggiungibile");
    expect(screen.queryByText("Nessun file trovato")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("i comandi con sola icona hanno un nome: paginazione e cambio vista", async () => {
    finti.query = { ...finti.query, data: datiPagina([file("f1", "volantino.pdf", "ACCETTATO")], 3) };
    await apri();

    expect(screen.getByLabelText("Pagina precedente")).toBeInTheDocument();
    expect(screen.getByLabelText("Pagina successiva")).toBeInTheDocument();

    const griglia = screen.getByRole("button", { name: "Vista griglia" });
    const elenco = screen.getByRole("button", { name: "Vista elenco" });
    expect(griglia).toHaveAttribute("aria-pressed", "true");
    expect(elenco).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(elenco);
    expect(screen.getByRole("button", { name: "Vista elenco" })).toHaveAttribute("aria-pressed", "true");
  });

  it("l'anteprima del file è un pulsante con nome e lo stato del file è leggibile", async () => {
    finti.query = {
      ...finti.query,
      data: datiPagina([file("f1", "volantino.pdf", "ACCETTATO"), file("f2", "locandina.pdf", "IN_REVISIONE")]),
    };
    await apri();

    expect(screen.getByRole("button", { name: "Anteprima volantino.pdf" })).toBeEnabled();
    // Il badge espone l'etichetta anche come title; "In revisione" è pure il nome di una statistica,
    // quindi lo stato si cerca dentro la scheda del file
    const scheda = (nome: string) => screen.getByRole("button", { name: `Anteprima ${nome}` }).closest("li")!;
    expect(within(scheda("volantino.pdf")).getByTitle("Accettato")).toBeInTheDocument();
    expect(within(scheda("locandina.pdf")).getByTitle("In revisione")).toBeInTheDocument();
    expect(screen.queryByText("IN REVISIONE")).not.toBeInTheDocument();
  });

  it("le statistiche del kit stanno in riquadri con etichetta e valore", async () => {
    finti.query = { ...finti.query, data: datiPagina([file("f1", "volantino.pdf", "ACCETTATO")], 2) };
    await apri();

    const totale = screen.getByText("Totale file").closest("dl")!;
    expect(within(totale).getByText("48")).toBeInTheDocument();
  });

  it("l'indietro della pagina ha un nome", async () => {
    await apri();

    expect(screen.getByRole("button", { name: "Indietro" })).toBeInTheDocument();
  });

  it("niente selezione dei file ne' controllo e unione: la funzione non e' mai stata completata", async () => {
    finti.query = {
      ...finti.query,
      data: datiPagina([file("f1", "volantino.pdf", "ACCETTATO"), file("f2", "locandina.pdf", "ACCETTATO")]),
    };
    await apri();

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Controlla e unisci" })).not.toBeInTheDocument();
    expect(screen.queryByText("Selezionati")).not.toBeInTheDocument();
    // Il download del singolo file resta
    expect(screen.getAllByRole("button", { name: "Scarica" })).toHaveLength(2);
    expect(finti.post).not.toHaveBeenCalled();
  });
});
