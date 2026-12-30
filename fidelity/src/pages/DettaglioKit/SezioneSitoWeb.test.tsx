// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BusinessError } from "../../../lib/errors";
import type { ConfrontoKit, EsitoKit, OffertaPubblica, StatoSitoKit } from "../../../lib/sitoWeb/tipi";

// La sezione Sito web del dettaglio di un kit: stato, controlli a parole, confronto e aggiornamento, anche
// per i figli di un kit maschera. Senza un sito configurato non si vede niente.

// jsdom non implementa ResizeObserver, usato da Headless UI nelle finestre
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const finti = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  permessi: new Set<string>(),
  notifica: { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() },
}));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: finti.get, post: finti.post } }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ notifica: finti.notifica }) }));
vi.mock("@/context/PermissionContext", () => ({ usePermission: (codice: string) => finti.permessi.has(codice) }));

import SezioneSitoWeb from "./SezioneSitoWeb";

type Configurato = Exclude<StatoSitoKit, { stato: "non-configurato" }>;
const stato = (modifiche: Partial<Configurato> = {}): Configurato => ({
  stato: "non-sul-sito",
  apreIl: null,
  nonAmmesso: null,
  semaforo: { colore: "verde" },
  edizione: null,
  href: null,
  ...modifiche,
});
const EDIZIONE = { versione: 1, creataIl: "2027-03-03T09:20:00.000Z" };

const offerta = (id: string, modifiche: Partial<OffertaPubblica> = {}): OffertaPubblica => ({
  id,
  nome: `Prodotto ${id}`,
  marca: null,
  tipo: null,
  formato: null,
  condizioni: [],
  prezzo: 1.5,
  prezzoIncerto: false,
  barrato: null,
  unita: "pezzo",
  prezzoAlKg: null,
  sconto: null,
  punti: null,
  sottocosto: false,
  conCarta: false,
  etichettaMeccanica: null,
  reparto: null,
  dal: null,
  al: null,
  posizioni: [],
  foto: [],
  haRitaglio: false,
  ...modifiche,
});

const confronto = (modifiche: Partial<ConfrontoKit> = {}): ConfrontoKit => ({
  idKit: "k1",
  nome: "Volantino, Insegna Prova",
  impronta: "impronta-1",
  nonAmmesso: null,
  semaforo: { colore: "verde" },
  confronto: { paginePrima: null, pagineDopo: 4, pdfCambiato: false, aggiunte: [offerta("a")], tolte: [], cambiate: [] },
  orfani: [],
  gruppo: [],
  ...modifiche,
});
const uguale = { paginePrima: 4, pagineDopo: 4, pdfCambiato: false, aggiunte: [], tolte: [], cambiate: [] };
const esito = (idKit: string, nome: string, cosa: EsitoKit["esito"] = "aggiornato", messaggio: string | null = null): EsitoKit => ({ idKit, nome, esito: cosa, messaggio });

/** Le risposte per percorso; una funzione si chiama a ogni lettura. */
let risposte: Record<string, unknown>;

const mostra = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SezioneSitoWeb idKit="k1" />
    </QueryClientProvider>
  );

const apriConfronto = async (comando: string) => {
  fireEvent.click(await screen.findByRole("button", { name: comando }));
  return within(await screen.findByRole("dialog"));
};

beforeEach(() => {
  vi.clearAllMocks();
  finti.permessi = new Set(["kit_runtime.visualizza", "kit_runtime.pubblica"]);
  risposte = { "/edizioni-web/kit/k1": stato(), "/edizioni-web/kit/k1/confronto": confronto() };
  finti.get.mockImplementation(async (percorso: string) => {
    const risposta = risposte[percorso];
    if (risposta instanceof Error) throw risposta;
    if (risposta === undefined) throw new Error(`Percorso inatteso: ${percorso}`);
    return risposta;
  });
});

describe("quando si vede", () => {
  it("sito non configurato: nessuna sezione, nemmeno mentre lo stato arriva", async () => {
    risposte["/edizioni-web/kit/k1"] = { stato: "non-configurato" };
    const { container } = mostra();

    expect(container).toBeEmptyDOMElement();
    await waitFor(() => expect(finti.get).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it("kit che non è della GDO del sito: nessuna sezione", async () => {
    risposte["/edizioni-web/kit/k1"] = Object.assign(new Error("Volantino non trovato."), { httpStatus: 404 });
    const { container } = mostra();

    await waitFor(() => expect(finti.get).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it("stato non caricato: il motivo e Riprova, che rilegge", async () => {
    risposte["/edizioni-web/kit/k1"] = new Error("Servizio non raggiungibile");
    mostra();

    expect(await screen.findByRole("alert")).toHaveTextContent("Servizio non raggiungibile");
    risposte["/edizioni-web/kit/k1"] = stato();
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));

    expect(await screen.findByText("Non ancora sul sito")).toBeInTheDocument();
  });
});

describe("stato e controlli", () => {
  it("non ancora sul sito: si può mettere online e guardare l'anteprima", async () => {
    mostra();

    expect(await screen.findByText("Non ancora sul sito")).toBeInTheDocument();
    expect(screen.getByText("Controlli a posto: nessun problema trovato.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Metti online" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Guarda l'anteprima" })).toHaveAttribute("href", "/anteprima-sito/kit/k1");
    expect(screen.queryByRole("link", { name: "Apri sul sito" })).not.toBeInTheDocument();
  });

  it("sul sito: niente da aggiornare e il collegamento alla pagina", async () => {
    risposte["/edizioni-web/kit/k1"] = stato({ stato: "online", edizione: EDIZIONE, href: "/offerte/insegna/area/prova-12345678" });
    mostra();

    expect(await screen.findByText("Sul sito")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri sul sito" })).toHaveAttribute("href", "/offerte/insegna/area/prova-12345678");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("prima dell'apertura dice quando apre il sito, senza un collegamento che non risponde", async () => {
    risposte["/edizioni-web/kit/k1"] = stato({ stato: "online", apreIl: "2027-03-15", edizione: EDIZIONE, href: "/offerte/insegna/area/prova-12345678" });
    mostra();

    expect(await screen.findByText("Il sito apre il 15 marzo: fino ad allora i clienti non vedono niente.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Apri sul sito" })).not.toBeInTheDocument();
  });

  it("rosso: dice cosa manca e non offre né il comando né l'anteprima", async () => {
    risposte["/edizioni-web/kit/k1"] = stato({ semaforo: { colore: "rosso", impedimenti: ["nessun-pdf"] } });
    mostra();

    expect(await screen.findByText("Manca il PDF del volantino")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Metti online" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Guarda l'anteprima" })).not.toBeInTheDocument();
  });

  it("giallo: elenca cosa guardare, con quali offerte, e si va online lo stesso", async () => {
    risposte["/edizioni-web/kit/k1"] = stato({
      semaforo: {
        colore: "giallo",
        segnali: [
          { tipo: "foto-mancante", quanti: 3, esempi: ["Pasta (pagina 1)", "Riso (pagina 2)"] },
          { tipo: "ean-errato", quanti: 1, esempi: ["Tonno (pagina 4)"] },
        ],
      },
    });
    mostra();

    expect(await screen.findByText("Foto mancante (3 offerte): Pasta (pagina 1), Riso (pagina 2) e altre")).toBeInTheDocument();
    expect(screen.getByText("EAN con una cifra errata (1 offerta): Tonno (pagina 4)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Metti online" })).toBeInTheDocument();
  });

  it("un kit che non può andare sul sito dice perché, senza comando", async () => {
    risposte["/edizioni-web/kit/k1"] = stato({ nonAmmesso: "Il kit non è ancora pubblicato." });
    mostra();

    expect(await screen.findByText("Il kit non è ancora pubblicato.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Metti online" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Guarda l'anteprima" })).toBeInTheDocument();
  });

  it.each<[string, Partial<Configurato>]>([
    ["non ancora sul sito", {}],
    ["dati nuovi", { stato: "dati-nuovi", edizione: EDIZIONE }],
  ])("%s, senza il permesso di pubblicare: niente comando, e quale permesso serve", async (_nome, modifiche) => {
    finti.permessi = new Set(["kit_runtime.visualizza"]);
    risposte["/edizioni-web/kit/k1"] = stato(modifiche);
    mostra();

    expect(await screen.findByText(/Serve il permesso .* per aggiornare il sito\./)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("confronto e aggiornamento", () => {
  it("Metti online: mostra le offerte, manda l'impronta vista e la sezione si aggiorna", async () => {
    finti.post.mockImplementation(async () => {
      risposte["/edizioni-web/kit/k1"] = stato({ stato: "online", edizione: EDIZIONE });
      return esito("k1", "Volantino, Insegna Prova");
    });
    mostra();
    const finestra = await apriConfronto("Metti online");

    fireEvent.click(await finestra.findByRole("button", { name: "Offerte: 1" }));
    expect(finestra.getByText("Prodotto a")).toBeInTheDocument();
    expect(finestra.getByText("1,50 € al pezzo")).toBeInTheDocument();
    expect(finti.post).not.toHaveBeenCalled();
    fireEvent.click(finestra.getByRole("button", { name: "Metti online" }));

    await waitFor(() => expect(finti.notifica.successo).toHaveBeenCalledWith("Il sito è aggiornato"));
    expect(finti.post).toHaveBeenCalledExactlyOnceWith("/edizioni-web/kit/k1/aggiorna", { impronta: "impronta-1" });
    expect(await screen.findByText("Sul sito")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("dati nuovi: il confronto dice cosa cambia, con prima e ora", async () => {
    risposte["/edizioni-web/kit/k1"] = stato({ stato: "dati-nuovi", edizione: EDIZIONE });
    risposte["/edizioni-web/kit/k1/confronto"] = confronto({
      confronto: {
        paginePrima: 4,
        pagineDopo: 6,
        pdfCambiato: true,
        aggiunte: [],
        tolte: [offerta("t")],
        cambiate: [
          { prima: offerta("c"), dopo: offerta("c", { prezzo: 1.2, unita: "kg", sconto: 20, foto: ["f"] }), campi: ["prezzo", "unita", "sconto", "foto"] },
          { prima: offerta("i"), dopo: offerta("i", { prezzo: null, prezzoIncerto: true }), campi: ["prezzo", "prezzoIncerto"] },
        ],
      },
    });
    mostra();
    const finestra = await apriConfronto("Aggiorna il sito");

    expect(await finestra.findByText("Il PDF è cambiato: sul sito si aggiornano anche le pagine da sfogliare.")).toBeInTheDocument();
    expect(finestra.getByText("Prima c'erano 4 pagine, ora 6 pagine.")).toBeInTheDocument();
    expect(finestra.getByRole("button", { name: "Offerte che spariscono dal sito: 1" })).toBeInTheDocument();
    expect(finestra.queryByRole("button", { name: /Offerte nuove/ })).not.toBeInTheDocument();
    fireEvent.click(finestra.getByRole("button", { name: "Offerte cambiate: 2" }));
    expect(finestra.getByText("prima 1,50 € al pezzo, ora 1,20 € al kg")).toBeInTheDocument();
    expect(finestra.getByText("prima non c'era, ora 20%")).toBeInTheDocument();
    expect(finestra.getByText("prima 1,50 € al pezzo, ora prezzo solo come è stampato")).toBeInTheDocument();
    expect(finestra.getByText("è cambiata")).toBeInTheDocument();
  });

  it("dati cambiati nel frattempo: il motivo resta leggibile, il confronto si rilegge e si riprova con l'impronta nuova", async () => {
    finti.post.mockImplementationOnce(async () => {
      risposte["/edizioni-web/kit/k1/confronto"] = confronto({ impronta: "impronta-2" });
      throw Object.assign(new Error("I dati sono cambiati, ricarica il confronto."), { httpStatus: 409 });
    });
    mostra();
    const finestra = await apriConfronto("Metti online");
    fireEvent.click(await finestra.findByRole("button", { name: "Metti online" }));

    await waitFor(() => expect(finti.notifica.errore).toHaveBeenCalledWith("Sito non aggiornato", "I dati sono cambiati, ricarica il confronto."));
    finti.post.mockResolvedValue(esito("k1", "Volantino, Insegna Prova"));
    await waitFor(() => expect(finestra.getByRole("button", { name: "Metti online" })).toBeEnabled());
    fireEvent.click(finestra.getByRole("button", { name: "Metti online" }));

    await waitFor(() => expect(finti.post).toHaveBeenLastCalledWith("/edizioni-web/kit/k1/aggiorna", { impronta: "impronta-2" }));
  });

  it("confronto non caricato: Riprova, e nessun comando", async () => {
    risposte["/edizioni-web/kit/k1/confronto"] = new BusinessError({ message: "Il volantino non si legge.", rule: "prova" });
    mostra();
    const finestra = await apriConfronto("Metti online");

    expect(await finestra.findByRole("alert")).toHaveTextContent("Il volantino non si legge.");
    expect(finestra.getByRole("button", { name: "Riprova" })).toBeInTheDocument();
    expect(finestra.queryByRole("button", { name: "Metti online" })).not.toBeInTheDocument();
  });

  it("diventato impossibile mentre si guardava: dice perché e toglie il comando", async () => {
    risposte["/edizioni-web/kit/k1/confronto"] = confronto({ confronto: null, semaforo: { colore: "rosso", impedimenti: ["nessun-box"] } });
    mostra();
    const finestra = await apriConfronto("Metti online");

    expect(await finestra.findByText("Il volantino non ha offerte")).toBeInTheDocument();
    expect(finestra.queryByRole("button", { name: "Metti online" })).not.toBeInTheDocument();
  });
});

describe("kit maschera", () => {
  const FRATELLO = { idKit: "k2", impronta: "impronta-k2", nome: "Volantino, Insegna Due", uguale: true };
  const DIVERSO = { idKit: "k3", impronta: "impronta-k3", nome: "Volantino, Insegna Tre", uguale: false };

  it("con le stesse offerte si aggiornano insieme, con l'esito di ognuno; il diverso si guarda a parte", async () => {
    risposte["/edizioni-web/kit/k1/confronto"] = confronto({ gruppo: [FRATELLO, DIVERSO] });
    risposte["/edizioni-web/kit/k3/confronto"] = confronto({ idKit: "k3", nome: DIVERSO.nome, impronta: DIVERSO.impronta, gruppo: [{ ...FRATELLO, uguale: false }] });
    finti.post.mockImplementationOnce(async () => {
      risposte["/edizioni-web/kit/k1"] = stato({ stato: "online", edizione: EDIZIONE });
      risposte["/edizioni-web/kit/k1/confronto"] = confronto({ confronto: uguale, gruppo: [FRATELLO, DIVERSO] });
      return [esito("k1", "Volantino, Insegna Prova"), esito("k2", FRATELLO.nome, "impedito", "Manca il PDF del volantino.")];
    });
    mostra();
    const finestra = await apriConfronto("Metti online");
    fireEvent.click(await finestra.findByRole("button", { name: "Metti online: 2 volantini" }));

    const esiti = within(await finestra.findByRole("status", { name: "Com'è andata" }));
    expect(finti.post).toHaveBeenCalledExactlyOnceWith("/edizioni-web/aggiorna", {
      kit: [{ idKit: "k1", impronta: "impronta-1" }, { idKit: "k2", impronta: "impronta-k2" }],
    });
    expect(esiti.getAllByRole("listitem").map((voce) => voce.textContent)).toEqual([
      "Volantino, Insegna Prova: sul sito",
      "Volantino, Insegna Due: Manca il PDF del volantino.",
    ]);
    expect(finti.notifica.avviso).toHaveBeenCalledWith("Aggiornati 1 su 2 volantini");
    // Resta da fare solo quello non riuscito
    await waitFor(() => expect(finestra.getByRole("button", { name: "Aggiorna il sito" })).toBeEnabled());

    finti.post.mockResolvedValueOnce(esito("k3", DIVERSO.nome));
    fireEvent.click(finestra.getByRole("button", { name: `Guarda ${DIVERSO.nome}` }));
    fireEvent.click(await finestra.findByRole("button", { name: "Metti online" }));

    await waitFor(() => expect(finti.post).toHaveBeenLastCalledWith("/edizioni-web/kit/k3/aggiorna", { impronta: "impronta-k3" }));
    await waitFor(() => expect(esiti.getAllByRole("listitem")).toHaveLength(3));
  });

  it("un prodotto nascosto che potrebbe tornare: avvisa e aggiorna solo il volantino che si guarda", async () => {
    risposte["/edizioni-web/kit/k1/confronto"] = confronto({ gruppo: [FRATELLO], orfani: [{ chiave: "c1", tipo: "nascondi", valore: null }] });
    finti.post.mockResolvedValue(esito("k1", "Volantino, Insegna Prova"));
    mostra();
    const finestra = await apriConfronto("Metti online");

    expect(await finestra.findByText(/Un prodotto che avevi nascosto potrebbe tornare sul sito/)).toBeInTheDocument();
    fireEvent.click(finestra.getByRole("button", { name: "Metti online" }));

    await waitFor(() => expect(finti.post).toHaveBeenCalledExactlyOnceWith("/edizioni-web/kit/k1/aggiorna", { impronta: "impronta-1" }));
  });
});
