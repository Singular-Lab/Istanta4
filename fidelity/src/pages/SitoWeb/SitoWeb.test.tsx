// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { giornoDaNumero, giornoDiRoma, numeroGiorno } from "../../../lib/pianificazione/lineaDelTempo";
import type { AvvisoManutenzione } from "../../../lib/types";
import { apiEdizioni, apiSito, paginaRegia, testoGiorno } from "../../../lib/sitoWeb/percorsi";
import { STILE_PREDEFINITO, type ConfrontoKit, type EsitoKit, type ImpostazioniSito, type IndirizziSito, type VolantinoInElenco } from "../../../lib/sitoWeb/tipi";

// L'ambiente Sito web: barra, ritorno al gestionale e avvisi, schede secondo i permessi, prima attivazione, volantini online, da aggiornare e
// tolti. ServerCall è finto e risponde con i dati di `server`; le altre schede hanno i loro test accanto.

// jsdom non implementa ResizeObserver, usato da Headless UI per il menu ancorato
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Gli indirizzi restano relativi, come in produzione
vi.hoisted(() => vi.stubEnv("VITE_API_URL", "/api"));
const finti = vi.hoisted(() => ({
  permessi: new Set<string>(),
  notifica: { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() },
}));

vi.mock("@/components/SessionChecker", () => ({ default: (Componente: unknown) => Componente }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: vi.fn(), notifica: finti.notifica }) }));
vi.mock("@/context/PermissionContext", () => ({
  usePermission: (codice: string) => finti.permessi.has(codice),
  usePermissionContext: () => ({ hasPermission: (codice: string) => finti.permessi.has(codice), loading: false }),
}));
vi.mock("@/hooks/useSocket", () => ({ useSocket: () => null, SocketProvider: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() } }));
vi.mock("@/sito/PaginaSito", () => ({ PaginaSito: () => null }));
vi.mock("./SchedaRegia", () => ({ SchedaRegia: () => <p>La regia della pagina</p> }));

import { fetchSideMenu, type Menu } from "@/stores/sideMenuSlice_istanta";
import { createAppStore } from "@/stores/store";
import { ServerCall } from "../../../lib/server_call";
import SitoWeb from ".";

const OGGI = giornoDiRoma(new Date());
const fra = (giorni: number) => giornoDaNumero(numeroGiorno(OGGI) + giorni);

const IMPOSTAZIONI: ImpostazioniSito = {
  versione: 4,
  fase: "in-linea",
  conCliente: true,
  nomeGdo: "Mercati Uniti",
  referente: "Ufficio marketing",
  dataAvvio: fra(-30),
  urlPubblico: "https://offerte.esempio.it",
  urlProposto: null,
  legale: { ragioneSociale: "Mercati Uniti S.p.A.", privacy: "Testo della privacy", note: "" },
  stile: { ...STILE_PREDEFINITO, logo: null, firma: null },
};

const kit = (cifra: number) => `${String(cifra).repeat(8)}-0000-4000-8000-000000000000`;
const volantino = (cifra: number, altro: Partial<VolantinoInElenco>): VolantinoInElenco => ({
  idKit: kit(cifra),
  nome: `Volantino ${cifra}`,
  promo: `Promo ${cifra}`,
  dal: fra(-2),
  al: fra(10),
  stato: "online",
  impronta: `impronta-${cifra}`,
  principale: false,
  href: `/offerte/superstore/lazio/volantino-${String(cifra).repeat(8)}`,
  nonAmmesso: null,
  nomeSito: null,
  inEvidenza: false,
  ritiro: null,
  ritocchiOrfani: 0,
  ...altro,
});

const INDIRIZZI: IndirizziSito = {
  fase: "in-linea",
  indirizzi: [
    { id: "i1", insegna: { id: "c1", nome: "Superstore" }, area: { id: "a1", nome: "Lazio" }, percorso: "superstore/lazio", url: "https://offerte.esempio.it/offerte/superstore/lazio", volantino: null },
    { id: "i2", insegna: { id: "c1", nome: "Superstore" }, area: { id: "a2", nome: "Umbria" }, percorso: "superstore/umbria", url: "https://offerte.esempio.it/offerte/superstore/umbria", volantino: null },
  ],
};

let server: { impostazioni: ImpostazioniSito | Error; volantini: VolantinoInElenco[]; confronto?: ConfrontoKit; manutenzione?: Partial<AvvisoManutenzione> };

/** Il menu di chi lavora, come lo legge la verifica della sessione. */
const conMenu = (menu: Menu[]) => {
  const negozio = createAppStore();
  negozio.dispatch(fetchSideMenu.fulfilled(menu, "", undefined));
  return negozio;
};

const apri = (indirizzo = "/sito-web", negozio = createAppStore()) => {
  const router = createMemoryRouter(
    [
      { path: "/sito-web", element: <SitoWeb /> },
      { path: "/altrove", element: <p>Un'altra pagina</p> },
    ],
    { initialEntries: [indirizzo] }
  );
  render(
    <Provider store={negozio}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Provider>
  );
  return router;
};

const sezione = (nome: string) => screen.findByRole("region", { name: nome });

beforeEach(() => {
  vi.clearAllMocks();
  finti.permessi = new Set(["webpliant.cura_sito", "impostazioni.modifica_generali", "kit_runtime.pubblica", "kit_runtime.visualizza"]);
  server = { impostazioni: IMPOSTAZIONI, volantini: [] };
  vi.mocked(ServerCall.get).mockImplementation(async (percorso: string) => {
    if (percorso === apiSito.impostazioni) {
      if (server.impostazioni instanceof Error) throw server.impostazioni;
      return server.impostazioni;
    }
    if (percorso === "/avviso-manutenzione") return server.manutenzione ?? null;
    if (percorso === apiSito.volantini) return server.volantini;
    if (percorso === apiSito.indirizzi) return INDIRIZZI;
    if (percorso === apiSito.negozi) return [];
    if (percorso === apiEdizioni.confronto(kit(1)) && server.confronto) return server.confronto;
    throw new Error(`Lettura non prevista: ${percorso}`);
  });
});

describe("ambiente", () => {
  const ritorno = () => screen.findByRole("link", { name: "Istanta Web Platform" });

  it("dice di chi è il sito e com'è, lo apre in un'altra scheda e riporta al gestionale", async () => {
    apri();
    expect(await screen.findByText("Mercati Uniti")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Sito web" })).toBeInTheDocument();
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri il sito" })).toHaveAttribute("target", "_blank");
    expect(await ritorno()).toHaveAttribute("href", "/");
  });

  it("chi ha il sito web come pagina iniziale esce verso i servizi: da / tornerebbe qui", async () => {
    apri("/sito-web", conMenu([{ icon: "Globe", title: "Sito web", pathname: "/sito-web", start_page: true }]));
    expect(await ritorno()).toHaveAttribute("href", "/hub");
  });

  it("si esce anche mentre carica o se il sito non risponde", async () => {
    server.impostazioni = new Error("Servizio non raggiungibile");
    apri();
    expect(await ritorno()).toHaveAttribute("href", "/");
    expect(await screen.findByText("Servizio non raggiungibile")).toBeInTheDocument();
    expect(await ritorno()).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Apri il sito" })).not.toBeInTheDocument();
  });

  it("mostra l'avviso di manutenzione, e la barra comincia sotto", async () => {
    server.manutenzione = { attivo: true, giorno: "2027-01-10", oraInizio: "20:00", oraFine: "21:00" };
    apri();
    expect(await screen.findByText(/Il sistema sarà offline per manutenzione/)).toBeInTheDocument();
    expect((await ritorno()).closest(".h-dvh")).toHaveClass("pt-10");
  });

  it("il titolo della scheda del browser la distingue da quella del gestionale", async () => {
    document.title = "Istanta";
    const router = apri();
    await ritorno();
    expect(document.title).toBe("Sito web, Istanta");
    void router.navigate("/altrove");
    await waitFor(() => expect(document.title).toBe("Istanta"));
  });
});

describe("schede", () => {
  it("chi cura il sito le vede tutte, ma quello che vale per tutta la GDO solo in lettura", async () => {
    finti.permessi = new Set(["webpliant.cura_sito"]);
    const router = apri();

    expect((await screen.findAllByRole("tab")).map((scheda) => scheda.textContent)).toEqual(["Regia", "Volantini", "Insegna", "Indirizzi e QR", "Impostazioni"]);
    expect(await screen.findByText("La regia della pagina")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Impostazioni" }));

    expect(router.state.location.search).toBe("?scheda=impostazioni");
    expect(await screen.findByText(/Qui puoi solo leggere/)).toBeInTheDocument();
    expect(screen.getByLabelText("Referente")).toBeDisabled();
  });

  it("chi cambia solo le impostazioni generali non vede regia e volantini, e non li chiede", async () => {
    finti.permessi = new Set(["impostazioni.modifica_generali"]);
    apri();

    expect((await screen.findAllByRole("tab")).map((scheda) => scheda.textContent)).toEqual(["Insegna", "Indirizzi e QR", "Impostazioni"]);
    expect(screen.queryByText(/Qui puoi solo leggere/)).not.toBeInTheDocument();
    expect(ServerCall.get).not.toHaveBeenCalledWith(apiSito.volantini);
  });

  it("l'indirizzo apre la sua scheda; una scheda che non c'è più apre la prima", async () => {
    const router = apri("/sito-web?scheda=indirizzi");
    expect(await screen.findByText("https://offerte.esempio.it/offerte/superstore/lazio")).toBeInTheDocument();
    void router.navigate("/sito-web?scheda=stile");
    expect(await screen.findByText("La regia della pagina")).toBeInTheDocument();
  });

  it("se le impostazioni non arrivano lo dice e fa riprovare", async () => {
    server.impostazioni = new Error("Servizio non raggiungibile");
    apri();

    expect(await screen.findByText("Servizio non raggiungibile")).toBeInTheDocument();
    server.impostazioni = IMPOSTAZIONI;
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(await screen.findByRole("tab", { name: "Volantini" })).toBeInTheDocument();
  });
});

describe("prima attivazione", () => {
  it("a sito spento guida nei passi, con quello che manca, e non mostra elenchi", async () => {
    server.impostazioni = { ...IMPOSTAZIONI, fase: "spento", dataAvvio: null, urlPubblico: null, legale: { ...IMPOSTAZIONI.legale, privacy: "" } };
    const router = apri("/sito-web?scheda=volantini");

    const guida = within(await sezione("Attiva il sito delle offerte"));
    expect(guida.getAllByRole("listitem").map((voce) => voce.textContent)).toEqual([
      "Referente (fatto)",
      "Ragione sociale (fatto)",
      "Informativa privacy (da fare)",
      "Indirizzo pubblico (da fare)",
    ]);
    expect(screen.queryByRole("region", { name: "Sul sito" })).not.toBeInTheDocument();
    expect(ServerCall.get).not.toHaveBeenCalledWith(apiSito.volantini);

    await userEvent.click(guida.getByRole("button", { name: "Vai alle impostazioni" }));
    expect(router.state.location.search).toBe("?scheda=impostazioni");
  });

  it("la regia si apre anche a sito spento", async () => {
    server.impostazioni = { ...IMPOSTAZIONI, fase: "spento", dataAvvio: null };
    apri();
    expect(await screen.findByText("La regia della pagina")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Attiva il sito delle offerte" })).not.toBeInTheDocument();
  });

  it("senza cliente dell'installazione dice perché non si può attivare", async () => {
    server.impostazioni = { ...IMPOSTAZIONI, fase: "spento", dataAvvio: null, conCliente: false };
    apri();
    expect(await screen.findByText(/non è collegata a un cliente/)).toBeInTheDocument();
    expect(screen.queryByText("La regia della pagina")).not.toBeInTheDocument();
  });
});

describe("volantini", () => {
  it("per ogni insegna e area dice cosa si vede adesso e cosa arriva", async () => {
    server.volantini = [
      volantino(3, { dal: fra(8), al: fra(20) }),
      volantino(1, { principale: true, inEvidenza: true, nomeSito: "Speciale pasta" }),
      volantino(2, {}),
    ];
    apri("/sito-web?scheda=volantini");

    const sulSito = within(await sezione("Sul sito"));
    const lazio = (await sulSito.findByRole("heading", { name: "Superstore, Lazio" })).closest("li")!;
    const righe = within(lazio).getAllByRole("listitem");
    expect(righe[0]).toHaveTextContent(/Volantino 1.*Mostrato adesso.*In evidenza.*Speciale pasta/);
    expect(righe[1]).toHaveTextContent(/Volantino 2.*Fra gli altri volantini/);
    expect(righe[2]).toHaveTextContent(`In arrivo ${testoGiorno("dal", fra(8))}`);
    expect(within(lazio).getByRole("link", { name: "/offerte/superstore/lazio" })).toHaveAttribute("href", "/offerte/superstore/lazio");

    const umbria = sulSito.getByRole("heading", { name: "Superstore, Umbria" }).closest("li")!;
    expect(umbria).toHaveTextContent("Nessun volantino, né in corso né in arrivo.");
  });

  it("aggiorna più volantini insieme e dice com'è andata per ognuno", async () => {
    server.volantini = [volantino(1, { stato: "dati-nuovi" }), volantino(2, { stato: "dati-nuovi" }), volantino(3, { stato: "non-sul-sito", href: null })];
    const esiti: EsitoKit[] = [
      { idKit: kit(1), nome: "Volantino 1", esito: "aggiornato", messaggio: null },
      { idKit: kit(2), nome: "Volantino 2", esito: "impedito", messaggio: "Manca il PDF del volantino" },
    ];
    vi.mocked(ServerCall.post).mockImplementation(async () => {
      server.volantini = [volantino(1, {}), volantino(2, { stato: "dati-nuovi" }), server.volantini[2]];
      return esiti;
    });
    apri("/sito-web?scheda=volantini");

    const nuovi = within(await sezione("Dati nuovi"));
    expect(nuovi.getAllByRole("listitem")).toHaveLength(2);
    expect(within(await sezione("Non ancora sul sito")).getByRole("listitem")).toHaveTextContent("Volantino 3");

    await userEvent.click(nuovi.getByRole("button", { name: "Seleziona tutti" }));
    await userEvent.click(nuovi.getByRole("button", { name: "Aggiorna il sito: 2 volantini" }));

    const esito = within(await sezione("Aggiornati 1 su 2 volantini"));
    expect(esito.getAllByRole("listitem").map((voce) => voce.textContent)).toEqual(["Volantino 1: sul sito", "Volantino 2: Manca il PDF del volantino"]);
    expect(ServerCall.post).toHaveBeenCalledWith(apiEdizioni.aggiornaKit, {
      kit: [
        { idKit: kit(1), impronta: "impronta-1" },
        { idKit: kit(2), impronta: "impronta-2" },
      ],
    });
    expect(within(await sezione("Dati nuovi")).getByRole("listitem")).toHaveTextContent("Volantino 2");
  });

  it("un kit tornato in revisione dice perché non è sul sito e non si può scegliere", async () => {
    server.volantini = [3, 4, 5].map((cifra) => volantino(cifra, { stato: "non-sul-sito", nonAmmesso: cifra === 5 ? "Il kit non è pubblicato" : null }));
    apri("/sito-web?scheda=volantini");

    const elenco = within(await sezione("Non ancora sul sito"));
    expect(elenco.getAllByRole("listitem")[2]).toHaveTextContent("Il kit non è pubblicato.");
    expect(elenco.queryByRole("button", { name: "Metti online: Volantino 5" })).not.toBeInTheDocument();
    expect(elenco.getByRole("checkbox", { name: "Seleziona Volantino 5" })).toBeDisabled();
    await userEvent.click(elenco.getByRole("button", { name: "Seleziona tutti" }));
    expect(elenco.getByRole("button", { name: "Metti online: 2 volantini" })).toBeInTheDocument();
  });

  it("un volantino solo si aggiorna dopo aver visto cosa cambia, e la finestra resta anche quando esce dall'elenco", async () => {
    server.volantini = [volantino(1, { stato: "dati-nuovi", ritocchiOrfani: 1 })];
    server.confronto = {
      idKit: kit(1),
      nome: "Volantino 1",
      impronta: "impronta-vista",
      nonAmmesso: null,
      semaforo: { colore: "verde" },
      confronto: { paginePrima: 4, pagineDopo: 6, pdfCambiato: true, aggiunte: [], tolte: [], cambiate: [] },
      orfani: [{ chiave: "c-1", tipo: "nascondi", valore: null }],
      gruppo: [{ idKit: kit(2), impronta: "impronta-2", nome: "Volantino 2", uguale: false }],
    };
    vi.mocked(ServerCall.post).mockImplementation(async () => {
      server.volantini = [volantino(1, {})];
      return { idKit: kit(1), nome: "Volantino 1", esito: "aggiornato", messaggio: null } satisfies EsitoKit;
    });
    apri("/sito-web?scheda=volantini");

    expect(await screen.findByText("Un ritocco non trova più il suo prodotto.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Aggiorna il sito: Volantino 1" }));
    const finestra = within(await screen.findByRole("dialog"));
    expect(await finestra.findByText("Prima c'erano 4 pagine, ora 6 pagine.")).toBeInTheDocument();
    expect(finestra.getByText(/Un prodotto che avevi nascosto potrebbe tornare sul sito/)).toBeInTheDocument();
    expect(ServerCall.post).not.toHaveBeenCalled();

    await userEvent.click(finestra.getByRole("button", { name: "Aggiorna il sito" }));
    await waitFor(() => expect(screen.queryByText("Dati nuovi")).not.toBeInTheDocument());
    expect(ServerCall.post).toHaveBeenCalledWith(apiEdizioni.aggiorna(kit(1)), { impronta: "impronta-vista" });
    expect(within(screen.getByRole("dialog")).getByRole("status", { name: "Com'è andata" })).toHaveTextContent("Volantino 1: sul sito");
  });

  it("senza il permesso di pubblicare i kit non propone l'aggiornamento e dice cosa serve", async () => {
    finti.permessi = new Set(["webpliant.cura_sito"]);
    server.volantini = [volantino(1, { stato: "dati-nuovi" }), volantino(2, { stato: "dati-nuovi" })];
    apri("/sito-web?scheda=volantini");

    const nuovi = within(await sezione("Dati nuovi"));
    expect(nuovi.queryByRole("button")).not.toBeInTheDocument();
    expect(nuovi.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(nuovi.getByText(/Serve il permesso/)).toBeInTheDocument();
    expect(nuovi.queryByRole("link", { name: /Anteprima/ })).not.toBeInTheDocument();
  });

  it("toglie un volantino dopo la conferma, con il motivo, e lo rimette", async () => {
    server.volantini = [volantino(1, { principale: true })];
    vi.mocked(ServerCall.patch).mockImplementation(async (_percorso, corpo) => {
      const { ritirato } = corpo as { ritirato: boolean };
      server.volantini = [volantino(1, ritirato ? { stato: "ritirato", ritiro: { il: "2027-01-08T09:00:00.000Z", motivo: "Prezzo sbagliato" } } : { principale: true })];
      return server.volantini[0];
    });
    apri("/sito-web?scheda=volantini");

    await userEvent.click(await screen.findByRole("button", { name: "Altre azioni per Volantino 1" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Togli dal sito" }));
    const domanda = await screen.findByRole("dialog");
    await userEvent.type(within(domanda).getByLabelText("Motivo (facoltativo)"), "Prezzo sbagliato");
    expect(ServerCall.patch).not.toHaveBeenCalled();
    await userEvent.click(within(domanda).getByRole("button", { name: "Togli dal sito" }));

    const tolti = within(await sezione("Tolti dal sito"));
    expect(ServerCall.patch).toHaveBeenCalledWith(apiSito.volantino(kit(1)), { ritirato: true, motivo: "Prezzo sbagliato" });
    expect(tolti.getByText("Tolto il 08/01/2027: Prezzo sbagliato")).toBeInTheDocument();

    await userEvent.click(tolti.getByRole("button", { name: "Rimetti sul sito Volantino 1" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Tolti dal sito" })).not.toBeInTheDocument());
    expect(ServerCall.patch).toHaveBeenLastCalledWith(apiSito.volantino(kit(1)), { ritirato: false });
  });

  it("dà un nome e l'evidenza a un volantino, e il motivo di un rifiuto resta nella finestra", async () => {
    server.volantini = [volantino(1, { principale: true })];
    vi.mocked(ServerCall.patch).mockRejectedValueOnce(new Error("Nome già usato")).mockResolvedValueOnce(server.volantini[0]);
    apri("/sito-web?scheda=volantini");

    await userEvent.click(await screen.findByRole("button", { name: "Altre azioni per Volantino 1" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Nome ed evidenza" }));
    const finestra = within(await screen.findByRole("dialog"));
    await userEvent.type(finestra.getByLabelText("Nome sul sito"), "Speciale pasta");
    await userEvent.click(finestra.getByLabelText("In evidenza"));
    await userEvent.click(finestra.getByRole("button", { name: "Salva" }));

    expect(await finestra.findByText("Nome già usato")).toBeInTheDocument();
    expect(ServerCall.patch).toHaveBeenCalledWith(apiSito.volantino(kit(1)), { nomeSito: "Speciale pasta", inEvidenza: true });
    await userEvent.click(finestra.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("dal volantino si passa alla sua pagina nella regia", async () => {
    server.volantini = [volantino(1, { principale: true })];
    const router = apri("/sito-web?scheda=volantini");

    await userEvent.click(await screen.findByRole("button", { name: "Altre azioni per Volantino 1" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Apri nella Regia" }));
    expect(router.state.location.pathname + router.state.location.search).toBe(paginaRegia(kit(1)));
    expect(await screen.findByText("La regia della pagina")).toBeInTheDocument();
  });

  it("senza volantini spiega da dove arrivano", async () => {
    apri("/sito-web?scheda=volantini");
    expect(await screen.findByText("Quando pubblichi un kit volantino lo trovi qui.")).toBeInTheDocument();
  });
});

describe("modifiche non salvate", () => {
  it("cambiando scheda o pagina chiede conferma; annullando si resta dov'era", async () => {
    const router = apri("/sito-web?scheda=impostazioni");
    await userEvent.type(await screen.findByLabelText("Referente"), " e negozi");

    await userEvent.click(screen.getByRole("tab", { name: "Volantini" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Referente")).toHaveValue("Ufficio marketing e negozi");

    void router.navigate("/altrove");
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Esci senza salvare" }));
    expect(await screen.findByText("Un'altra pagina")).toBeInTheDocument();
  });
});
