// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RisultatoRicercaVeloce, RispostaRicercaVeloce } from "../../../lib/ricercaVeloce";

// jsdom non implementa ResizeObserver, usato da Headless UI all'apertura di Dialog e Popover
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
// ...ne' scrollIntoView, con cui la lista segue la voce scelta con le frecce
Element.prototype.scrollIntoView ??= () => {};

const finti = vi.hoisted(() => ({
  get: vi.fn(),
  /** Risposta di /ricerca-veloce per il testo cercato. */
  cerca: vi.fn(),
  naviga: vi.fn(),
}));

vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: finti.get } }));
vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => finti.naviga,
}));

import QuickSearch, { RITARDO_RICERCA_VELOCE_MS } from ".";

const PAGINE = [
  { id: "1", title: "Promozioni in corso", path: "/promozioni/in-corso", icon: "Activity", category: "Produzione" },
  { id: "2", title: "Qualità dei dati", path: "/gestione-interna/punti-vendita", icon: "Store", category: "Gestione" },
];

const PROMO: RisultatoRicercaVeloce = {
  id: "p1",
  titolo: "Natale 2026",
  descrizione: "Valida, 01/12/2026-24/12/2026",
  codice: null,
  percorso: "/promozioni/storico/dettagli/p1",
};

const KIT: RisultatoRicercaVeloce = {
  id: "k1",
  titolo: "P2620 Natale, Volantino, Superstore Emilia",
  descrizione: "In lavorazione",
  codice: "VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY",
  percorso: "/promozioni/in-corso/dettagli/p2/kits/k1",
};

const vuoto = () => ({ risultati: [], totale: 0 });

const risposta = (testo: string, gruppi: Partial<RispostaRicercaVeloce["gruppi"]> = {}): RispostaRicercaVeloce => ({
  testo,
  gruppi: { promozioni: vuoto(), kit: vuoto(), ordiniStampa: vuoto(), volantini: vuoto(), puntiVendita: vuoto(), ...gruppi },
});

const chiamateRicerca = (): string[] =>
  finti.get.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith("/ricerca-veloce"));

/** Attesa vera: il ritardo della ricerca usa i timer del browser. */
const attendi = (ms: number) => act(() => new Promise<void>((fine) => setTimeout(fine, ms)));

const setQuickSearch = vi.fn();

const apri = async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <QuickSearch quickSearch setQuickSearch={setQuickSearch} />
    </QueryClientProvider>
  );
  return screen.findByRole("textbox", { name: "Ricerca veloce" });
};

const scrivi = (campo: HTMLElement, testo: string) => fireEvent.change(campo, { target: { value: testo } });

describe("QuickSearch: ricerca veloce della barra in alto", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    finti.cerca.mockImplementation((testo: string) => risposta(testo));
    finti.get.mockImplementation(async (url: string) => {
      if (url === "/get_quick_search_settings") return PAGINE;
      if (url.startsWith("/ricerca-veloce?")) return finti.cerca(new URLSearchParams(url.split("?")[1]).get("q") ?? "");
      throw new Error(`Chiamata inattesa: ${url}`);
    });
  });

  it("mostra i risultati in gruppi con le intestazioni, e quanti altri ce ne sono oltre quelli mostrati", async () => {
    finti.cerca.mockImplementation((testo: string) =>
      risposta(testo, { promozioni: { risultati: [PROMO], totale: 11 }, kit: { risultati: [KIT], totale: 1 } })
    );
    const campo = await apri();

    scrivi(campo, "promo");

    expect(await screen.findByRole("heading", { name: "Promozioni" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading").map((intestazione) => intestazione.textContent)).toEqual([
      "Pagine",
      "Promozioni",
      "Kit in lavorazione",
    ]);
    expect(screen.getByText("e altri 10")).toBeInTheDocument();
    // Il titolo tecnico del kit resta un codice secondario sotto il nome leggibile
    expect(screen.getByRole("button", { name: /P2620 Natale, Volantino, Superstore Emilia/ })).toHaveTextContent(
      "VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY"
    );
    // I gruppi senza risultati non hanno intestazione
    expect(screen.queryByRole("heading", { name: "Volantini" })).not.toBeInTheDocument();
  });

  it("chiede i contenuti al server solo dopo il ritardo dall'ultimo tasto e con almeno 2 caratteri", async () => {
    const campo = await apri();

    scrivi(campo, "p");
    await attendi(RITARDO_RICERCA_VELOCE_MS + 150);
    expect(chiamateRicerca()).toEqual([]);

    scrivi(campo, "pr");
    scrivi(campo, "pro");
    expect(chiamateRicerca()).toEqual([]);
    expect(screen.getByText("Caricamento...")).toBeInTheDocument();

    await waitFor(() => expect(chiamateRicerca()).toEqual(["/ricerca-veloce?q=pro"]));
    await attendi(RITARDO_RICERCA_VELOCE_MS + 50);
    expect(chiamateRicerca()).toEqual(["/ricerca-veloce?q=pro"]);
  });

  it("le frecce scorrono tutti i risultati nell'ordine in cui si vedono e Invio apre il percorso di quello scelto", async () => {
    finti.cerca.mockImplementation((testo: string) =>
      risposta(testo, { promozioni: { risultati: [PROMO], totale: 1 }, kit: { risultati: [KIT], totale: 1 } })
    );
    const campo = await apri();
    scrivi(campo, "promo");
    await screen.findByRole("heading", { name: "Kit in lavorazione" });

    // Pagina, promozione, kit: tre volte giu' arriva al kit (fra un tasto e l'altro passa il blocco di 80 ms)
    fireEvent.keyDown(campo, { key: "ArrowDown" });
    await attendi(100);
    fireEvent.keyDown(campo, { key: "ArrowDown" });
    await attendi(100);
    fireEvent.keyDown(campo, { key: "ArrowDown" });

    expect(screen.getByRole("button", { name: /P2620 Natale/ })).toHaveAttribute("aria-current", "true");
    fireEvent.keyDown(campo, { key: "Enter" });

    expect(finti.naviga).toHaveBeenCalledWith(KIT.percorso);
    expect(setQuickSearch).toHaveBeenCalledWith(false);
  });

  it("un errore del server si mostra come errore con il motivo, non come nessun risultato", async () => {
    finti.cerca.mockRejectedValue(new Error("Servizio non raggiungibile"));
    const campo = await apri();

    scrivi(campo, "natale");

    const avviso = await screen.findByRole("alert");
    expect(avviso).toHaveTextContent("Ricerca non riuscita");
    expect(avviso).toHaveTextContent("Servizio non raggiungibile");
    expect(screen.queryByText("Nessun risultato trovato")).not.toBeInTheDocument();
  });

  it("le pagine del menu si trovano senza distinguere maiuscole e accenti", async () => {
    const campo = await apri();

    scrivi(campo, "QUALITA");

    expect(await screen.findByRole("button", { name: /Qualità dei dati/ })).toBeInTheDocument();
  });
});
