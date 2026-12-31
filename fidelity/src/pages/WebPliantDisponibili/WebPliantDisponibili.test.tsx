// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IndirizziSito } from "../../../lib/sitoWeb/tipi";

const finti = vi.hoisted(() => ({ permessi: new Set<string>() }));

vi.mock("@/components/SessionChecker", () => ({ default: (Componente: any) => Componente }));
vi.mock("@/context/PermissionContext", () => ({
  usePermissionContext: () => ({ hasPermission: (codice: string) => finti.permessi.has(codice), loading: false }),
}));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn() } }));

// Gli indirizzi restano relativi, come in produzione
vi.hoisted(() => vi.stubEnv("VITE_API_URL", "/api"));

import { ServerCall } from "../../../lib/server_call";
import WebPliantDisponibili from ".";

const apri = () => {
  const router = createMemoryRouter([{ path: "/", element: <WebPliantDisponibili /> }]);
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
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
    finti.permessi = new Set(["webpliant.visualizza"]);
    sito({ fase: "spento", indirizzi: [] });
  });

  it.each(["spento", "programmato"] as const)("con il sito %s dice che non è in linea, senza indirizzi, QR o workspace", async (fase) => {
    sito({ ...SITO, fase });
    apri();

    expect(await screen.findByRole("heading", { level: 1, name: "Webpliant disponibili" })).toHaveClass("title-page");
    expect(await screen.findByRole("heading", { name: "Il sito delle offerte non è in linea" })).toBeInTheDocument();
    expect(screen.queryByText(/offerte\/superstore/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /QR/ })).not.toBeInTheDocument();
    // Le impostazioni del sito le apre solo chi lo cura
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("chi cura il sito web arriva alle sue impostazioni", async () => {
    finti.permessi.add("webpliant.cura_sito");
    apri();

    expect(await screen.findByRole("link", { name: "Apri le impostazioni del sito web" })).toHaveAttribute("href", "/sito-web?scheda=impostazioni");
  });

  it("se gli indirizzi non arrivano lo dice, e si può riprovare", async () => {
    const utente = userEvent.setup();
    vi.mocked(ServerCall.get).mockReset().mockRejectedValueOnce(new Error("rete")).mockResolvedValue(SITO);
    apri();

    expect(await screen.findByRole("alert")).toHaveTextContent("Indirizzi non caricati");
    expect(screen.queryByText("Il sito delle offerte non è in linea")).not.toBeInTheDocument();
    await utente.click(screen.getByRole("button", { name: /Riprova/ }));
    expect(await screen.findByRole("heading", { level: 2, name: "Superstore, Nord" })).toBeInTheDocument();
  });

  describe("con il nuovo sito in linea", () => {
    const scheda = async (nome: string) => (await screen.findByRole("heading", { level: 2, name: nome })).closest("li")!;

    it("mostra gli indirizzi con il volantino di oggi", async () => {
      sito(SITO);
      apri();

      const nord = within(await scheda("Superstore, Nord"));
      expect(nord.getByText("Speciale scuola, dal 5 al 18 gennaio")).toBeInTheDocument();
      expect(nord.getByRole("link")).toHaveAttribute("href", "https://offerte.example.com/offerte/superstore/nord");

      // Senza l'indirizzo pubblico confermato il collegamento resta su questa installazione
      const sud = within(await scheda("Superstore, Sud"));
      expect(sud.getByText("Nessuna offerta valida oggi")).toBeInTheDocument();
      expect(sud.getByRole("link")).toHaveAttribute("href", "/offerte/superstore/sud");

      // Un nome che è già il periodo non si ripete
      expect(within(await scheda("City, Nord")).getByText("Dal 5 al 18 gennaio")).toBeInTheDocument();
    });

    it("apre il QR dell'indirizzo scelto; senza l'indirizzo pubblico dice perché manca", async () => {
      const utente = userEvent.setup();
      sito(SITO);
      apri();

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
      apri();

      expect(await screen.findByRole("heading", { name: "Nessun indirizzo" })).toBeInTheDocument();
    });
  });
});
