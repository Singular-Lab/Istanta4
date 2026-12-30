// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IndirizziSito } from "../../../lib/sitoWeb/tipi";

vi.mock("@/components/SessionChecker", () => ({ default: (Componente: any) => Componente }));
vi.mock("../../components/Base/QRCodeViewer", () => ({ default: () => null }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn() } }));

// Gli indirizzi restano relativi, come in produzione
vi.hoisted(() => vi.stubEnv("VITE_API_URL", "/api"));

import { ServerCall } from "../../../lib/server_call";
import WebPliantDisponibili from ".";

const apri = (allData: unknown[]) => {
  const router = createMemoryRouter([{ path: "/", loader: () => ({ allData }), element: <WebPliantDisponibili /> }]);
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
};

const SENZA_WORKSPACE = {
  idKit: "k1",
  nomeCanale: "Volantino",
  nomeArea: "Nord",
  data_inizio_promo_corrente: "2026-03-09T00:00:00",
  data_fine_promo_corrente: "2026-03-22T00:00:00",
  disattivo_mancanza_workspace: true,
  messaggio: "Nessun workspace configurato",
};

const SITO: IndirizziSito = {
  fase: "in-linea",
  indirizzi: [
    {
      id: "i1", insegna: { id: "c1", nome: "Superstore" }, area: { id: "a1", nome: "Nord" }, percorso: "superstore/nord",
      url: "https://offerte.example.com/offerte/superstore/nord",
      volantino: { idKit: "k1", nome: "Speciale scuola", dal: "2027-01-05", al: "2027-01-18" },
    },
    {
      id: "i2", insegna: { id: "c1", nome: "Superstore" }, area: { id: "a2", nome: "Sud" }, percorso: "superstore/sud",
      url: null, volantino: null,
    },
    {
      id: "i3", insegna: { id: "c2", nome: "City" }, area: { id: "a1", nome: "Nord" }, percorso: "city/nord",
      url: null, volantino: { idKit: "k2", nome: "Dal 5 al 18 gennaio", dal: "2027-01-05", al: "2027-01-18" },
    },
  ],
};

const sito = (risposta: IndirizziSito) => vi.mocked(ServerCall.get).mockReset().mockResolvedValue(risposta);

describe("WebPliantDisponibili", () => {
  beforeEach(() => {
    sito({ fase: "spento", indirizzi: [] });
  });

  it("ha l'intestazione di pagina comune e senza dati mostra lo stato vuoto", async () => {
    const { container } = apri([]);

    expect(await screen.findByRole("heading", { level: 1, name: "Webpliant disponibili" })).toHaveClass("title-page");
    expect(screen.getByRole("heading", { name: "Nessuna Webpliant disponibile" })).toBeInTheDocument();
    expect(container.querySelector(".p-6")).toBeNull();
    expect(container.querySelector(".line-h")).toBeNull();
  });

  it("mostra il periodo della promo nel formato comune e il canale senza workspace come avviso", async () => {
    apri([SENZA_WORKSPACE]);

    expect(await screen.findByRole("heading", { level: 3, name: "Volantino - Nord" })).toHaveClass("title-card");
    expect(screen.getByText(/09\/03\/2026/)).toHaveTextContent("al");
    expect(screen.getByRole("alert")).toHaveTextContent("Nessun workspace configurato");
    expect(screen.getByRole("link", { name: "Crea workspace" })).toHaveAttribute("href", "/webliant/workspace");
  });

  it.each([
    ["con una data di avvio futura", () => sito({ ...SITO, fase: "programmato" })],
    ["se gli indirizzi non arrivano", () => vi.mocked(ServerCall.get).mockReset().mockRejectedValue(new Error("rete"))],
  ])("%s resta come prima", async (_caso, prepara) => {
    prepara();
    apri([SENZA_WORKSPACE]);

    await waitFor(() => expect(ServerCall.get).toHaveBeenCalledWith("/sito-web/indirizzi"));
    await Promise.allSettled(vi.mocked(ServerCall.get).mock.results.map((esito) => esito.value));
    expect(await screen.findByRole("heading", { level: 3, name: "Volantino - Nord" })).toBeInTheDocument();
    expect(screen.queryByText(/offerte\/superstore/)).not.toBeInTheDocument();
  });

  describe("con il nuovo sito in linea", () => {
    const scheda = async (nome: string) => (await screen.findByRole("heading", { level: 2, name: nome })).closest("li")!;

    it("mostra gli indirizzi nuovi con il volantino di oggi, al posto dei vecchi", async () => {
      sito(SITO);
      apri([SENZA_WORKSPACE]);

      const nord = within(await scheda("Superstore, Nord"));
      expect(nord.getByText("Speciale scuola, dal 5 al 18 gennaio")).toBeInTheDocument();
      expect(nord.getByRole("link")).toHaveAttribute("href", "https://offerte.example.com/offerte/superstore/nord");

      // Senza l'indirizzo pubblico confermato il collegamento resta su questa installazione
      const sud = within(await scheda("Superstore, Sud"));
      expect(sud.getByText("Nessuna offerta valida oggi")).toBeInTheDocument();
      expect(sud.getByRole("link")).toHaveAttribute("href", "/offerte/superstore/sud");

      // Un nome che è già il periodo non si ripete
      expect(within(await scheda("City, Nord")).getByText("Dal 5 al 18 gennaio")).toBeInTheDocument();

      expect(screen.queryByText("Nessun workspace configurato")).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Crea workspace" })).not.toBeInTheDocument();
    });

    it("apre il QR dell'indirizzo scelto; senza l'indirizzo pubblico dice perché manca", async () => {
      const utente = userEvent.setup();
      sito(SITO);
      apri([]);

      await utente.click(await screen.findByRole("button", { name: "Mostra il QR di Superstore, Nord" }));
      const finestra = await screen.findByRole("dialog", { name: "QR di Superstore, Nord" });
      expect(within(finestra).getByRole("img", { name: "QR di Superstore, Nord" })).toBeInTheDocument();
      await utente.click(within(finestra).getByRole("button", { name: "Chiudi" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

      await utente.click(screen.getByRole("button", { name: "Mostra il QR di Superstore, Sud" }));
      expect(within(await screen.findByRole("dialog")).getByText("Il QR non si può ancora scaricare")).toBeInTheDocument();
    });

    it("senza indirizzi dice da dove nascono", async () => {
      sito({ fase: "in-linea", indirizzi: [] });
      apri([SENZA_WORKSPACE]);

      expect(await screen.findByRole("heading", { name: "Nessun indirizzo" })).toBeInTheDocument();
    });
  });
});
