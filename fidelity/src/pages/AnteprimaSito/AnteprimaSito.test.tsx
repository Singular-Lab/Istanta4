// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServerCall } from "../../../lib/server_call";
import { apiEdizioni, PAGINA_ANTEPRIMA_KIT, paginaAnteprimaKit } from "../../../lib/sitoWeb/percorsi";
import { offertaDiProva, paginaDiProva } from "@/sito/datiDiProva";
import AnteprimaSito from "./index";

vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn() } }));
vi.mock("@/components/SessionChecker", () => ({ default: (Componente: unknown) => Componente }));

const mostra = (...cronologia: string[]) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={cronologia}>
        <Routes>
          <Route path={PAGINA_ANTEPRIMA_KIT} element={<AnteprimaSito />} />
          <Route path="/" element={<p>Pagina iniziale</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

const leggi = vi.mocked(ServerCall.get);
const TITOLO = "Offerte Insegna dal 28 dicembre al 10 gennaio";
const AVVISO = "Anteprima con i dati di adesso: i clienti vedono quelli che hai messo sul sito.";

beforeEach(() => {
  leggi.mockReset();
  leggi.mockResolvedValue(paginaDiProva({ offerte: [offertaDiProva(1)] }, true));
});

describe("AnteprimaSito", () => {
  it("mostra la pagina del sito per un kit, con l'avviso che è un'anteprima", async () => {
    mostra(paginaAnteprimaKit("k1"));

    expect(await screen.findByRole("heading", { level: 1, name: TITOLO })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Prodotto 1" })).toBeInTheDocument();
    expect(screen.getByText(AVVISO)).toBeInTheDocument();
    expect(leggi.mock.calls.map(([percorso]) => percorso)).toEqual([apiEdizioni.anteprima("k1")]);
  });

  it("da una scheda nuova, senza una pagina prima, torna a quella iniziale", async () => {
    mostra(paginaAnteprimaKit("k1"));

    fireEvent.click(await screen.findByRole("button", { name: "Torna indietro" }));
    expect(screen.getByText("Pagina iniziale")).toBeInTheDocument();
  });

  it("se il caricamento non riesce dice il motivo e riprova", async () => {
    leggi.mockRejectedValueOnce(new Error("Il kit non ha ancora le pagine del PDF"));
    mostra(paginaAnteprimaKit("k1"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Il kit non ha ancora le pagine del PDF");
    expect(screen.getByText(AVVISO)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(await screen.findByRole("heading", { level: 1, name: TITOLO })).toBeInTheDocument();
  });
});
