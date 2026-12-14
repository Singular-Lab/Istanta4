// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { STATO_PROMO } from "../../../lib/enums";
import type { StatoKitMateriali } from "../../../lib/materiali/tipi";
import type { PeriodoCalendario } from "../../../lib/consultazione/calendarioPromo";
import type { PromoPianificazione } from "../../../lib/pianificazione/pianificazione";
import type { KitAvanzamento } from "../../../lib/produzione/avanzamento";

// Spec avanzamento-produzione, "Pianificazione delle promo" e "Spostamento delle date nella
// Pianificazione": con promo.modifica barra, bordi e consegna si trascinano (al tocco dopo una
// pressione lunga), le date cambiate restano da salvare con l'ombra di quelle di prima, Indietro e
// Ctrl+Z tornano indietro, il salvataggio rilegge la promo e la aggiorna una alla volta.

const finti = vi.hoisted(() => ({
  permessi: [] as string[],
  pianificazione: {} as Record<string, unknown>,
  /** Gli anni chiesti a ogni giro, come "2026+2027". */
  anni: [] as string[],
  get: vi.fn(),
  put: vi.fn(),
  notifica: vi.fn(),
}));

vi.mock("@/components/SessionChecker", () => ({ default: (Componente: unknown) => Componente }));
vi.mock("@/context/PermissionContext", () => ({ usePermission: (codice: string) => finti.permessi.includes(codice) }));
vi.mock("@/context/UserContext", () => ({ useUser: () => ({ user: { tipo: "Agenzia", id_gdo: "gdo" } }) }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: finti.notifica }) }));
vi.mock("@/query/promoNelTempo", () => ({
  usePianificazionePromo: (anni: PeriodoCalendario[]) => {
    finti.anni.push(anni.map(anno => anno.dal.slice(0, 4)).join("+"));
    return finti.pianificazione;
  },
}));
vi.mock("@/query/noteLineaDelTempo", () => {
  const mutazione = () => ({ mutateAsync: vi.fn(), isPending: false });
  return {
    useNoteDegliAnni: () => ({ isPending: false, isError: false, data: { note: [] } }),
    useNoteDeiGiorni: () => ({ isPending: false, isError: false, data: { note: [] } }),
    useNoteDellaPromo: () => ({ isPending: false, isError: false, data: { note: [] } }),
    useScritturaNote: () => ({ crea: mutazione(), modifica: mutazione(), elimina: mutazione() }),
  };
});
// Le chiamate passano da finti.get e finti.put al momento della chiamata: i test li sostituiscono in beforeEach
vi.mock("../../../lib/server_call", () => ({
  ServerCall: { get: (...argomenti: unknown[]) => finti.get(...argomenti), put: (...argomenti: unknown[]) => finti.put(...argomenti) },
}));

import PianificazionePromo from ".";

const kit = (id: string, stato: `${StatoKitMateriali}`): KitAvanzamento => ({
  id,
  idDesign: null,
  titolo: id.toUpperCase(),
  nome: "Volantino, Superstore Toscana",
  tipo: "VOL",
  stato: stato as StatoKitMateriali,
  area: { id: "a-toscana", nome: "Toscana" },
  canale: { id: "c-superstore", nome: "Superstore" },
  numeroFile: 1,
  fileAccettati: 1,
  fileInErrore: 0,
  avviatoIl: "2027-03-02",
});

const promo = (id: string, nome: string, altro: Partial<PromoPianificazione>): PromoPianificazione => ({
  id,
  nome,
  stato: "IN_LAVORAZIONE" as STATO_PROMO,
  idGdo: "gdo",
  nomeGdo: null,
  registrazione: null,
  consegna: null,
  giorniAllaConsegna: null,
  visibileDal: null,
  dal: "2027-05-01",
  al: "2027-05-14",
  kit: [],
  nonAvviatiDisponibili: true,
  ...altro,
});

// Oggi è il 15 marzo 2027: alla scala Mesi (9 pixel al giorno) il 1 aprile cade a 345 pixel, il 15 a 471
const PRIMAVERA = promo("p1", "P2620 Primavera", {
  registrazione: "2027-03-01",
  consegna: "2027-03-25",
  giorniAllaConsegna: 10,
  dal: "2027-04-01",
  al: "2027-04-14",
  kit: [kit("k1", "PUBBLICATO")],
});
const ESTATE = promo("p2", "P2621 Estate", { stato: "PIANIFICATA" as STATO_PROMO });

/** Le date salvate di Primavera come le restituisce GET /promo/:id (mezzanotte di Roma in UTC). */
const SALVATA = { validita_dal: "2027-03-31T22:00:00.000Z", validita_al: "2027-04-13T22:00:00.000Z", data_scadenza: "2027-03-24T23:00:00.000Z" };

const apri = () => {
  const router = createMemoryRouter(
    [
      { path: "/pianificazione-promo", element: <PianificazionePromo /> },
      { path: "/altrove", element: <p>Altrove</p> },
    ],
    { initialEntries: ["/pianificazione-promo"] }
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  return router;
};

const BARRA = (id: string) => `[data-riga="${id}"] [data-fase="validita"], [data-riga="${id}"] [data-fase="validita-neutra"]`;
const MANIGLIA = (id: string, tipo: "fine" | "consegna") => `[data-riga="${id}"] [data-maniglia="${tipo}"]`;
const barra = (id: string) => document.querySelector(BARRA(id)) as HTMLElement;
const nome = (testo: string) => screen.getByRole("button", { name: new RegExp(`^${testo}`) });
const modifiche = () => screen.queryByRole("region", { name: "Modifiche da salvare" });

/**
 * Trascina col mouse da una x all'altra. Ogni evento va all'elemento che il selettore trova in quel
 * momento: con le date nuove la barra e il rombo si ridisegnano, e nel browser il gesto prosegue
 * perché la linea del tempo ha catturato il puntatore.
 */
function trascina(selettore: string, da: number, a: number, puntatore: Partial<PointerEventInit> = {}) {
  const sotto = () => document.querySelector(selettore)!;
  fireEvent.pointerDown(sotto(), { button: 0, clientX: da, clientY: 100, pointerId: 1, ...puntatore });
  fireEvent.pointerMove(sotto(), { clientX: a, clientY: 100, pointerId: 1, ...puntatore });
  fireEvent.pointerUp(sotto(), { clientX: a, clientY: 100, pointerId: 1, ...puntatore });
}

async function salvaConConferma() {
  fireEvent.click(within(modifiche()!).getByRole("button", { name: "Salva" }));
  const finestra = await screen.findByRole("dialog", { name: "Salvare le nuove date?" });
  fireEvent.click(within(finestra).getByRole("button", { name: "Salva" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

describe("Pianificazione promo", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 2, 15, 10, 0));
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 960, bottom: 40, width: 960, height: 40, toJSON: () => ({}) } as DOMRect);
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn() }));
    finti.permessi = ["kit_runtime.visualizza", "promo.visualizza", "promo.modifica"];
    finti.anni = [];
    finti.pianificazione = { isPending: false, isError: false, isFetching: false, isPlaceholderData: false, data: { dal: "2027-01-01", al: "2027-07-31", promozioni: [PRIMAVERA, ESTATE] }, refetch: vi.fn() };
    finti.get = vi.fn().mockResolvedValue(SALVATA);
    finti.put = vi.fn().mockResolvedValue({});
    finti.notifica = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("disegna lavorazione, consegna e validità di ogni promozione", () => {
    apri();

    expect(screen.getByRole("heading", { name: "Pianificazione promo" })).toBeInTheDocument();
    expect(document.querySelector('[data-riga="p1"] [data-fase="lavorazione"]')).not.toBeNull();
    expect(document.querySelector('[data-riga="p1"] [data-punto="2027-03-25"]')).not.toBeNull();
    expect(nome("P2620 Primavera")).toHaveTextContent("Consegna il 25 mar 2027, tra 10 giorni");
  });

  it("scorrendo nel tempo le righe restano quelle dell'anno, nello stesso ordine; una promozione fuori vista si attenua", () => {
    apri();
    const righe = () => [...document.querySelectorAll("[data-riga]")].map(riga => riga.getAttribute("data-riga"));
    expect(finti.anni.at(-1)).toBe("2027");
    expect(righe()).toEqual(["p1", "p2"]);

    // Quattro passi avanti: dal 16 aprile al 31 luglio, Primavera (lavorazione dal 1 marzo, validità fino al 14 aprile) è fuori vista
    const traccia = screen.getByRole("group", { name: /^Pianificazione delle promozioni: frecce per scorrere/ });
    for (let passo = 0; passo < 4; passo += 1) fireEvent.keyDown(traccia, { key: "ArrowRight" });
    expect(righe()).toEqual(["p1", "p2"]);
    expect(new Set(finti.anni)).toEqual(new Set(["2027"]));
    expect(document.querySelector('[data-riga="p1"]')).toHaveAttribute("data-fuori-vista");
    expect(document.querySelector('[data-riga="p2"]')).not.toHaveAttribute("data-fuori-vista");
  });

  it("senza promo.modifica le date si leggono soltanto: niente da trascinare e il dettaglio le elenca", () => {
    finti.permessi = ["kit_runtime.visualizza", "promo.visualizza"];
    apri();

    expect(document.querySelector("[data-maniglia]")).toBeNull();
    trascina(BARRA("p1"), 400, 427);
    expect(modifiche()).toBeNull();

    fireEvent.click(nome("P2620 Primavera"));
    const date = screen.getByRole("region", { name: "Date della promozione" });
    expect(date).toHaveTextContent("Valida 1 apr - 14 apr 2027");
    expect(date).toHaveTextContent("Consegna dei materiali il 25 mar 2027");
    expect(within(date).queryByRole("textbox")).toBeNull();
  });

  it("trascinando la barra sposta la validità di giorni interi, con l'etichetta durante il gesto, e la lascia da salvare con l'ombra di prima", () => {
    apri();

    fireEvent.pointerDown(barra("p1"), { button: 0, clientX: 400, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(barra("p1"), { clientX: 427, clientY: 100, pointerId: 1 });
    expect(screen.getByText("Valida 4 apr - 17 apr 2027 (+3 giorni)")).toBeInTheDocument();
    fireEvent.pointerUp(barra("p1"), { clientX: 427, clientY: 100, pointerId: 1 });

    expect(modifiche()).toHaveTextContent("1 modifica da salvare");
    expect(modifiche()).toHaveTextContent("P2620 Primavera: Valida 4 apr - 17 apr 2027 (prima 1 apr - 14 apr 2027)");
    expect(nome("P2620 Primavera")).toHaveTextContent("da salvare");
    expect(document.querySelector('[data-riga="p1"] [data-prima="2027-04-01/2027-04-14"]')).not.toBeNull();
    // La consegna resta dov'era: niente ombra del rombo
    expect(document.querySelector("[data-prima-consegna]")).toBeNull();
  });

  it("i bordi cambiano solo l'inizio o la fine, il rombo solo la consegna; un clic sulla barra apre il dettaglio", () => {
    apri();

    trascina(MANIGLIA("p1", "fine"), 471, 489);
    expect(modifiche()).toHaveTextContent("Valida 1 apr - 16 apr 2027");
    trascina(MANIGLIA("p1", "consegna"), 345, 318);
    expect(modifiche()).toHaveTextContent("Consegna il 22 mar 2027 (prima 25 mar 2027)");
    expect(document.querySelector('[data-prima-consegna="2027-03-25"]')).not.toBeNull();

    fireEvent.pointerDown(barra("p2"), { button: 0, clientX: 700, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(barra("p2"), { button: 0, clientX: 700, clientY: 100, pointerId: 1 });
    expect(screen.getByRole("complementary", { name: "Dettaglio: P2621 Estate" })).toBeInTheDocument();
  });

  it("Esc durante il trascinamento lo annulla", () => {
    apri();

    fireEvent.pointerDown(barra("p1"), { button: 0, clientX: 400, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(barra("p1"), { clientX: 427, clientY: 100, pointerId: 1 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(barra("p1"), { clientX: 427, clientY: 100, pointerId: 1 });

    expect(modifiche()).toBeNull();
    expect(nome("P2620 Primavera")).not.toHaveTextContent("da salvare");
  });

  it("Indietro e Ctrl+Z tornano indietro di un cambio alla volta; Annulla e Annulla tutte tolgono le modifiche", () => {
    apri();

    trascina(BARRA("p1"), 400, 427);
    trascina(MANIGLIA("p1", "fine"), 498, 516);
    expect(modifiche()).toHaveTextContent("Valida 4 apr - 19 apr 2027");

    fireEvent.click(within(modifiche()!).getByRole("button", { name: "Indietro" }));
    expect(modifiche()).toHaveTextContent("Valida 4 apr - 17 apr 2027");
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(modifiche()).toBeNull();
    expect(document.querySelector("[data-prima]")).toBeNull();

    trascina(BARRA("p1"), 400, 427);
    trascina(BARRA("p2"), 700, 709);
    expect(modifiche()).toHaveTextContent("2 modifiche da salvare");
    fireEvent.click(within(modifiche()!.querySelector('[data-modifica="p2"]') as HTMLElement).getByRole("button", { name: "Annulla" }));
    expect(modifiche()).toHaveTextContent("1 modifica da salvare");
    fireEvent.click(within(modifiche()!).getByRole("button", { name: "Annulla tutte" }));
    expect(modifiche()).toBeNull();
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    expect(modifiche()).toHaveTextContent("1 modifica da salvare");
  });

  it("le date si cambiano anche dal dettaglio, scrivendole", () => {
    apri();

    fireEvent.click(nome("P2620 Primavera"));
    const fine = screen.getByLabelText("Fine validità");
    fireEvent.change(fine, { target: { value: "20/04/2027" } });

    expect(modifiche()).toHaveTextContent("Valida 1 apr - 20 apr 2027 (prima 1 apr - 14 apr 2027)");
    // Ctrl+Z dentro un campo annulla la scrittura, non le date
    fireEvent.keyDown(fine, { key: "z", ctrlKey: true });
    expect(modifiche()).not.toBeNull();
  });

  describe("salvataggio", () => {
    it("chiede conferma con le date e gli avvisi, rilegge la promo, la aggiorna con le sole date cambiate e lo dice", async () => {
      apri();
      trascina(BARRA("p1"), 400, 427);

      fireEvent.click(within(modifiche()!).getByRole("button", { name: "Salva" }));
      const finestra = await screen.findByRole("dialog", { name: "Salvare le nuove date?" });
      expect(finestra).toHaveTextContent("Valida 4 apr - 17 apr 2027 (prima 1 apr - 14 apr 2027)");
      expect(finestra).toHaveTextContent("Ha volantini già pubblicati: le nuove date arrivano anche ai volantini in Correggo.");
      fireEvent.click(within(finestra).getByRole("button", { name: "Salva" }));

      await waitFor(() => expect(modifiche()).toBeNull());
      expect(finti.get).toHaveBeenCalledWith("/promo/p1");
      expect(finti.put).toHaveBeenCalledWith("/promo/p1", { validita_dal: "2027-04-04T00:00:00.000Z", validita_al: "2027-04-17T00:00:00.000Z" });
      expect(finti.notifica).toHaveBeenCalledWith({ titolo: "Date salvate: P2620 Primavera" }, { variant: "success" });
    });

    it("una promozione non aggiornata resta da salvare con il motivo", async () => {
      finti.put = vi.fn().mockRejectedValue(new Error("Istanta non ha aggiornato la promozione: servizio non raggiungibile"));
      apri();
      trascina(BARRA("p1"), 400, 427);

      await salvaConConferma();

      expect(await within(modifiche()!).findByRole("alert")).toHaveTextContent("Non salvata. Istanta non ha aggiornato la promozione: servizio non raggiungibile");
      expect(finti.notifica).toHaveBeenCalledWith(expect.objectContaining({ titolo: "Una promozione non è stata salvata" }), { variant: "error" });
    });

    it("gli avvisi del salvataggio (Correggo) arrivano in una notifica", async () => {
      finti.put = vi.fn().mockResolvedValue({ avvisi: ["Correggo non ha ricevuto le nuove date."] });
      apri();
      trascina(BARRA("p1"), 400, 427);

      await salvaConConferma();

      await waitFor(() =>
        expect(finti.notifica).toHaveBeenCalledWith(
          { titolo: "Promozioni aggiornate con avvisi", dettaglio: "P2620 Primavera: Correggo non ha ricevuto le nuove date." },
          { variant: "warning", duration: 10000 }
        )
      );
    });

    it("se un altro utente ha cambiato le date non le sovrascrive; Tieni le mie date salva solo quelle cambiate qui", async () => {
      finti.get = vi.fn().mockResolvedValue({ ...SALVATA, validita_dal: "2027-04-02T22:00:00.000Z" });
      apri();
      trascina(BARRA("p1"), 400, 427);

      await salvaConConferma();

      expect(await within(modifiche()!).findByText(/Un altro utente ha cambiato le date: ora Valida 3 apr - 14 apr 2027/)).toBeInTheDocument();
      expect(finti.put).not.toHaveBeenCalled();
      expect(within(modifiche()!).getByRole("button", { name: "Salva" })).toBeDisabled();

      fireEvent.click(within(modifiche()!).getByRole("button", { name: "Tieni le mie date" }));
      await salvaConConferma();

      await waitFor(() => expect(finti.put).toHaveBeenCalledWith("/promo/p1", { validita_dal: "2027-04-04T00:00:00.000Z", validita_al: "2027-04-17T00:00:00.000Z" }));
    });

    it("con date da salvare chiede conferma prima di lasciare la pagina", async () => {
      const router = apri();
      trascina(BARRA("p1"), 400, 427);

      act(() => void router.navigate("/altrove"));
      const finestra = await screen.findByRole("dialog", { name: "Lasciare la pagina?" });
      fireEvent.click(within(finestra).getByRole("button", { name: "Annulla" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(router.state.location.pathname).toBe("/pianificazione-promo");

      act(() => void router.navigate("/altrove"));
      fireEvent.click(within(await screen.findByRole("dialog", { name: "Lasciare la pagina?" })).getByRole("button", { name: "Lascia la pagina" }));
      expect(await screen.findByText("Altrove")).toBeInTheDocument();
    });
  });

  describe("gesti", () => {
    it("al tocco un dito sulla barra scorre nel tempo; tenendo premuto prende la data", async () => {
      apri();

      trascina(BARRA("p1"), 400, 427, { pointerType: "touch" });
      expect(modifiche()).toBeNull();

      fireEvent.pointerDown(barra("p1"), { clientX: 400, clientY: 100, pointerId: 2, pointerType: "touch" });
      await act(() => new Promise(fatto => setTimeout(fatto, 500)));
      fireEvent.pointerMove(barra("p1"), { clientX: 427, clientY: 100, pointerId: 2, pointerType: "touch" });
      fireEvent.pointerUp(barra("p1"), { clientX: 427, clientY: 100, pointerId: 2, pointerType: "touch" });
      expect(modifiche()).toHaveTextContent("Valida");
    });

    it("con due dita si ingrandisce", () => {
      apri();
      const mesi = screen.getByRole("radio", { name: "Mesi" });
      const sfondo = document.querySelector('[data-traccia-riga="p2"]')!;

      fireEvent.pointerDown(sfondo, { clientX: 300, clientY: 100, pointerId: 3, pointerType: "touch" });
      fireEvent.pointerDown(sfondo, { clientX: 400, clientY: 100, pointerId: 4, pointerType: "touch" });
      fireEvent.pointerMove(sfondo, { clientX: 500, clientY: 100, pointerId: 4, pointerType: "touch" });
      fireEvent.pointerUp(sfondo, { clientX: 500, clientY: 100, pointerId: 4, pointerType: "touch" });
      fireEvent.pointerUp(sfondo, { clientX: 300, clientY: 100, pointerId: 3, pointerType: "touch" });

      expect(mesi).toHaveAttribute("aria-checked", "false");
      expect(document.querySelector("[data-giorno]")).not.toBeNull();
      expect(modifiche()).toBeNull();
    });

    it("trascinando lo sfondo in verticale si scorrono le righe, non il tempo", () => {
      apri();
      const prima = finti.anni.length;

      fireEvent.pointerDown(document.querySelector('[data-traccia-riga="p2"]')!, { button: 0, clientX: 400, clientY: 300, pointerId: 1 });
      fireEvent.pointerMove(document.querySelector('[data-traccia-riga="p2"]')!, { clientX: 402, clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(document.querySelector('[data-traccia-riga="p2"]')!, { clientX: 900, clientY: 100, pointerId: 1 });
      fireEvent.pointerUp(document.querySelector('[data-traccia-riga="p2"]')!, { clientX: 900, clientY: 100, pointerId: 1 });

      expect(finti.anni.slice(prima).every(anni => anni === "2027")).toBe(true);
    });

    it("portando una data vicino al bordo la linea del tempo scorre da sola e la data la segue", () => {
      const fotogrammi: FrameRequestCallback[] = [];
      vi.stubGlobal("requestAnimationFrame", (passo: FrameRequestCallback) => fotogrammi.push(passo));
      vi.stubGlobal("cancelAnimationFrame", vi.fn());
      apri();

      fireEvent.pointerDown(barra("p1"), { button: 0, clientX: 400, clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(barra("p1"), { clientX: 955, clientY: 100, pointerId: 1 });
      // Al puntatore fermo bastano 62 giorni; i fotogrammi scorrono e ne aggiungono
      act(() => fotogrammi.shift()?.(performance.now() + 500));
      fireEvent.pointerUp(barra("p1"), { clientX: 955, clientY: 100, pointerId: 1 });

      // Senza lo scorrimento da sé la validità comincerebbe il 2 giugno (62 giorni dopo)
      expect(modifiche()?.textContent).toMatch(/Valida \d+ lug - /);
    });
  });
});
