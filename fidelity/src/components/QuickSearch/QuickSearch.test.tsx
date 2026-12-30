// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import PulsanteRicercaVeloce from "./PulsanteRicercaVeloce";
import { eMac, etichettaScorciatoiaRicerca } from "./scorciatoia";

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

/** Il server finto: le pagine del menu e i contenuti per il testo cercato. */
const preparaServer = () => {
  vi.clearAllMocks();
  finti.cerca.mockImplementation((testo: string) => risposta(testo));
  finti.get.mockImplementation(async (url: string) => {
    if (url === "/get_quick_search_settings") return PAGINE;
    if (url.startsWith("/ricerca-veloce?")) return finti.cerca(new URLSearchParams(url.split("?")[1]).get("q") ?? "");
    throw new Error(`Chiamata inattesa: ${url}`);
  });
};

describe("QuickSearch: ricerca veloce della barra in alto", () => {
  beforeEach(preparaServer);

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

  it("il sito web, un ambiente a sé, si apre in un'altra scheda e la pagina di adesso resta dov'è", async () => {
    const apriScheda = vi.spyOn(window, "open").mockReturnValue(null);
    finti.get.mockResolvedValue([{ id: "3", title: "Sito web", path: "/sito-web", icon: "Globe", category: "Gestione" }]);
    const campo = await apri();

    scrivi(campo, "sito");
    await userEvent.click(await screen.findByRole("button", { name: /Sito web/ }));

    expect(apriScheda).toHaveBeenCalledWith("/sito-web", "_blank", "noopener");
    expect(finti.naviga).not.toHaveBeenCalled();
    expect(setQuickSearch).toHaveBeenCalledWith(false);
    apriScheda.mockRestore();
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

/** La ricerca chiusa con il suo stato, accanto a un campo della pagina: come nel layout. */
function PaginaConRicerca() {
  const [aperta, setAperta] = useState(false);
  return (
    <>
      <input aria-label="Nome promozione" />
      <QuickSearch quickSearch={aperta} setQuickSearch={setAperta} />
    </>
  );
}

const disegnaPagina = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PaginaConRicerca />
    </QueryClientProvider>
  );

const campoRicerca = () => screen.queryByRole("textbox", { name: "Ricerca veloce" });

describe("QuickSearch: scorciatoie da tastiera", () => {
  beforeEach(preparaServer);

  it("Ctrl K apre la ricerca anche mentre si scrive in un campo, e il browser non fa la sua azione", async () => {
    disegnaPagina();
    const campo = screen.getByRole("textbox", { name: "Nome promozione" });
    campo.focus();

    // fireEvent restituisce false quando l'evento e' stato bloccato con preventDefault
    expect(fireEvent.keyDown(campo, { key: "k", code: "KeyK", ctrlKey: true })).toBe(false);

    expect(await screen.findByRole("textbox", { name: "Ricerca veloce" })).toBeInTheDocument();
  });

  it("se un editor usa gia' Ctrl K e lo blocca, la ricerca resta chiusa", () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <input
          aria-label="Testo con link"
          onKeyDown={(evento) => {
            if (evento.ctrlKey && evento.key === "k") evento.preventDefault();
          }}
        />
        <QuickSearch quickSearch={false} setQuickSearch={setQuickSearch} />
      </QueryClientProvider>
    );

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Testo con link" }), { key: "k", code: "KeyK", ctrlKey: true });

    expect(setQuickSearch).not.toHaveBeenCalled();
  });

  it("Cmd K (il tasto Meta) apre la ricerca", async () => {
    disegnaPagina();

    expect(fireEvent.keyDown(document.body, { key: "k", code: "KeyK", metaKey: true })).toBe(false);

    expect(await screen.findByRole("textbox", { name: "Ricerca veloce" })).toBeInTheDocument();
  });

  it("all'apertura il campo della ricerca ha il focus, senza attese", async () => {
    disegnaPagina();

    fireEvent.keyDown(document.body, { key: "k", code: "KeyK", ctrlKey: true });

    const campo = await screen.findByRole("textbox", { name: "Ricerca veloce" });
    await waitFor(() => expect(campo).toHaveFocus());
  });

  it("/ fuori dai campi di testo apre la ricerca, e la barra non finisce nel campo", async () => {
    const utente = userEvent.setup();
    disegnaPagina();

    await utente.keyboard("/");

    const campo = await screen.findByRole("textbox", { name: "Ricerca veloce" });
    expect(campo).toHaveValue("");
  });

  it("/ apre la ricerca anche con Maiusc, come sulla tastiera italiana, ma non con Ctrl", async () => {
    disegnaPagina();

    expect(fireEvent.keyDown(document.body, { key: "/", code: "Digit7", ctrlKey: true })).toBe(true);
    expect(campoRicerca()).not.toBeInTheDocument();

    expect(fireEvent.keyDown(document.body, { key: "/", code: "Digit7", shiftKey: true })).toBe(false);
    expect(await screen.findByRole("textbox", { name: "Ricerca veloce" })).toBeInTheDocument();
  });

  it("/ dentro un campo di testo resta un carattere e non apre la ricerca", async () => {
    const utente = userEvent.setup();
    disegnaPagina();
    const campo = screen.getByRole("textbox", { name: "Nome promozione" });

    await utente.type(campo, "a/b");

    expect(campo).toHaveValue("a/b");
    expect(campoRicerca()).not.toBeInTheDocument();
    expect(finti.get).not.toHaveBeenCalled();
  });

  it("Esc chiude la ricerca aperta", async () => {
    disegnaPagina();
    fireEvent.keyDown(document.body, { key: "k", code: "KeyK", ctrlKey: true });
    const campo = await screen.findByRole("textbox", { name: "Ricerca veloce" });

    fireEvent.keyDown(campo, { key: "Escape", code: "Escape" });

    await waitFor(() => expect(campoRicerca()).not.toBeInTheDocument());
  });

  it("con la ricerca chiusa Esc non la tocca: nessun ascolto globale di Esc", () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <QuickSearch quickSearch={false} setQuickSearch={setQuickSearch} />
      </QueryClientProvider>
    );

    fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" });

    expect(setQuickSearch).not.toHaveBeenCalled();
  });
});

describe("QuickSearch: la scorciatoia scritta secondo il sistema", () => {
  beforeEach(preparaServer);
  afterEach(() => {
    // Torna il platform di jsdom
    Reflect.deleteProperty(navigator, "platform");
  });

  const usaPiattaforma = (piattaforma: string) =>
    Object.defineProperty(navigator, "platform", { value: piattaforma, configurable: true });

  it("riconosce Mac, iPad e iPhone da userAgentData o da platform", () => {
    expect(eMac({ userAgentData: { platform: "macOS" } })).toBe(true);
    expect(eMac({ platform: "MacIntel" })).toBe(true);
    expect(eMac({ platform: "iPad" })).toBe(true);
    expect(eMac({ userAgentData: { platform: "Windows" }, platform: "Win32" })).toBe(false);
    expect(eMac({ platform: "Linux x86_64" })).toBe(false);
    expect(eMac({})).toBe(false);
    expect(etichettaScorciatoiaRicerca(true)).toBe("Cmd K");
    expect(etichettaScorciatoiaRicerca(false)).toBe("Ctrl K");
  });

  it("sul Mac la casella della barra in alto mostra Cmd K", () => {
    usaPiattaforma("MacIntel");
    render(<PulsanteRicercaVeloce onApri={() => {}} />);

    const pulsante = screen.getByRole("button", { name: /Ricerca veloce/ });
    expect(pulsante).toHaveTextContent("Cmd K");
    expect(pulsante).not.toHaveTextContent("Ctrl K");
    expect(pulsante).toHaveAttribute("aria-keyshortcuts", "Control+K Meta+K");
  });

  it("altrove la casella mostra Ctrl K, e un clic apre la ricerca", () => {
    usaPiattaforma("Win32");
    const onApri = vi.fn();
    render(<PulsanteRicercaVeloce onApri={onApri} />);

    const pulsante = screen.getByRole("button", { name: /Ricerca veloce/ });
    expect(pulsante).toHaveTextContent("Ctrl K");
    expect(pulsante).toHaveAttribute("aria-keyshortcuts", "Control+K Meta+K");
    fireEvent.click(pulsante);
    expect(onApri).toHaveBeenCalledTimes(1);
  });

  it("i suggerimenti della ricerca scrivono la scorciatoia del sistema", async () => {
    usaPiattaforma("MacIntel");
    await apri();

    expect(screen.getByText("Usa Cmd K, o / fuori dai campi di testo, per aprire rapidamente la ricerca")).toBeInTheDocument();
  });
});
