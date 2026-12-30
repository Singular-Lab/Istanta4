// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const finti = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  showNotification: vi.fn(),
  permessi: { superadmin: false, tutti: false, negati: [] as string[] },
}));

vi.mock("../../../../lib/server_call", () => ({
  ServerCall: {
    get: finti.get, getUrl: () => "", post: vi.fn(), put: finti.put, delete: vi.fn(),
    ensureCSRFToken: async () => "token", getCSRFToken: () => "token",
  },
}));
vi.mock("../../../components/SessionChecker", () => ({ withSessionCheckOptimized: <T,>(Componente: T) => Componente }));
// Come il vero PermissionContext: il Superadmin ha tutti i permessi
vi.mock("../../../context/PermissionContext", () => ({
  usePermissionContext: () => ({
    superadmin: finti.permessi.superadmin,
    hasPermission: (permesso: string) =>
      finti.permessi.superadmin || (finti.permessi.tutti && !finti.permessi.negati.includes(permesso)),
  }),
  usePermission: () => finti.permessi.superadmin || finti.permessi.tutti,
}));
vi.mock("../../../components/PermissionGate", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("../../../context/UserContext", () => ({ useUser: () => ({ user: null, setUser: vi.fn() }) }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: finti.showNotification }) }));
vi.mock("../../../components/Lazy/LazyChart", () => ({ default: () => null }));
// Dropzone.js non gira in jsdom: il pulsante passa un file come farebbe il trascinamento
vi.mock("@/components/Base/Dropzone", () => ({
  default: ({ options }: { options: { addedfiles: (file: File[]) => void } }) => (
    <button type="button" onClick={() => options.addedfiles([new File(["xlsx"], "lista.xlsx")])}>Scegli la lista</button>
  ),
}));
vi.mock("./GestioneMomenti", () => ({ default: () => null }));
vi.mock("./CollegamentiMateriali", () => ({ default: () => null }));
vi.mock("./TracciatoCard", () => ({
  default: ({ tracciato, azioniBloccate }: { tracciato: { nome: string }; azioniBloccate?: boolean }) => (
    <p>Tracciato: {tracciato.nome}{azioniBloccate ? " (sola lettura)" : ""}</p>
  ),
}));

import DettagliLavorazioneInCorso from ".";

const PROMO = "11111111-2222-4333-8444-555555555555";
const TRACCIATI = `/tracciati/promo/${PROMO}?page=1&pageSize=20`;

const tracciato = (nome: string) => ({ id: nome, nome, filename: `${nome}.xlsx`, createdat: "2026-10-01T10:00:00Z", id_promo: PROMO });

const PROMO_IN_CORSO = { id: PROMO, nome: "Promo di Natale", stato: "IN_LAVORAZIONE", data_registrazione: "2026-10-01", validita_dal: "2026-12-01", validita_al: "2026-12-31", context: [] };
const PROMO_ARCHIVIATA = { ...PROMO_IN_CORSO, nome: "Promo di Pasqua", stato: "ARCHIVIATA", data_scadenza: "2025-03-25", validita_dal: "2025-04-01", validita_al: "2025-04-15" };

let promoRisposta: Record<string, unknown> = PROMO_IN_CORSO;

const rispostaPer = async (url: string) => {
  if (url === `/promo/${PROMO}`) return promoRisposta;
  if (url === TRACCIATI) return [tracciato("dal servizio")];
  if (url === "/funzionalita") return {};
  return [];
};

// Stessa forma del loader della rotta (funzioneDettagliLavorazioniInCorso)
const loader = (tracciati: Promise<unknown>) => () => ({
  lavorazioni: Promise.resolve([]),
  volantini: Promise.resolve([]),
  datiTracciatiCaricati: tracciati,
  datoGraficoPaginaLavorazioni: Promise.resolve({ datasets: [], labels: [] }),
});

const apri = (tracciatiDelLoader: Promise<unknown>, sezione: "in-corso" | "storico" = "in-corso") => {
  const router = createMemoryRouter(
    [
      { path: "/promozioni/:sezione/dettagli/:idPromo", Component: DettagliLavorazioneInCorso, loader: loader(tracciatiDelLoader) },
      { path: "/promozioni/:sezione/dettagli/:idPromo/kits", element: <p>Kit dalla sezione corretta</p> },
    ],
    { initialEntries: [`/promozioni/${sezione}/dettagli/${PROMO}`] }
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
};

const chiamateA = (url: string) => finti.get.mock.calls.filter(([chiamato]) => chiamato === url).length;

describe("dettaglio della promo: richieste al caricamento", () => {
  beforeEach(() => {
    promoRisposta = PROMO_IN_CORSO;
    finti.permessi = { superadmin: false, tutti: false, negati: [] };
    finti.get.mockReset();
    finti.get.mockImplementation(rispostaPer);
  });

  it("mostra i tracciati letti dal loader senza chiederli una seconda volta", async () => {
    apri(Promise.resolve([tracciato("dal loader")]));

    expect(await screen.findByText("Tracciato: dal loader")).toBeInTheDocument();
    expect(chiamateA(TRACCIATI)).toBe(0);
  });

  it("chiede la promo una volta sola e il contesto d'importazione insieme a lei, senza attese artificiali", async () => {
    apri(Promise.resolve([]));

    await waitFor(() => expect(chiamateA(`/promo/${PROMO}`)).toBe(1));
    // Prima c'erano 300 ms di attesa prima di questa richiesta
    expect(chiamateA(`/promo/contesto-importazione?guidId=${PROMO}`)).toBe(1);
    expect((await screen.findAllByText(/Promo di Natale/)).length).toBeGreaterThan(0);
    expect(chiamateA(`/promo/${PROMO}`)).toBe(1);
  });

  it("se i tracciati del loader non arrivano mostra l'errore e Riprova li chiede al servizio", async () => {
    const rifiutata = Promise.reject(new Error("Servizio non raggiungibile"));
    rifiutata.catch(() => undefined);

    apri(rifiutata);

    expect(await screen.findByText("Tracciati non caricati")).toBeInTheDocument();
    expect(chiamateA(TRACCIATI)).toBe(0);

    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));

    expect(await screen.findByText("Tracciato: dal servizio")).toBeInTheDocument();
    expect(chiamateA(TRACCIATI)).toBeGreaterThanOrEqual(1);
  });
});

describe("dettaglio della promo: modifica delle date", () => {
  beforeEach(() => {
    promoRisposta = { ...PROMO_IN_CORSO, data_scadenza: "2026-11-25", offset_visibilita: 0 };
    finti.permessi = { superadmin: false, tutti: true, negati: [] };
    finti.get.mockReset();
    finti.get.mockImplementation(rispostaPer);
    finti.put.mockReset().mockResolvedValue({});
  });

  it("salva una scadenza successiva alla data di inizio (IST-660)", async () => {
    const utente = userEvent.setup();
    apri(Promise.resolve([]));

    await utente.click(await screen.findByRole("button", { name: "Modifica" }));
    const scadenza = screen.getByLabelText("Data Scadenza");
    await utente.clear(scadenza);
    await utente.type(scadenza, "05/12/2026");
    await utente.tab();
    await utente.click(screen.getByRole("button", { name: "Salva Modifiche" }));

    await waitFor(() => expect(finti.put).toHaveBeenCalledTimes(1));
    const [indirizzo, dati] = finti.put.mock.calls[0];
    expect(indirizzo).toBe(`/promo/${PROMO}`);
    expect(new Date(dati.data_scadenza).toISOString()).toBe("2026-12-05T00:00:00.000Z");
    expect(dati.validita_dal).toBe("2026-12-01");
  });
});

describe("dettaglio della promo: rinomina al caricamento del tracciato", () => {
  const CONTESTO = { nome_field: "tema", titolo_field: "Tema", tipo_field: "cmb", nullable: false, valore: [{ titolo: "Magazine", valore: "MZ" }], dipendenze: [], user_value: "" };
  // Ordine delle scritture: la rinomina deve finire prima del caricamento
  let scritture: string[] = [];

  beforeEach(() => {
    scritture = [];
    promoRisposta = { ...PROMO_IN_CORSO, validita_dal: "2099-12-01", validita_al: "2099-12-31", data_scadenza: "2099-11-25" };
    finti.permessi = { superadmin: false, tutti: true, negati: [] };
    finti.showNotification.mockReset();
    finti.get.mockReset();
    finti.get.mockImplementation(async (url: string) =>
      url === `/promo/contesto-importazione?guidId=${PROMO}` ? [CONTESTO] : rispostaPer(url)
    );
    finti.put.mockReset().mockImplementation(async (_url: string, dati: { nome: string }) => {
      scritture.push(`rinomina ${dati.nome}`);
      promoRisposta = { ...promoRisposta, nome: dati.nome };
      return promoRisposta;
    });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      scritture.push(`carica ${url}`);
      return new Response(JSON.stringify(tracciato("lista")), { status: 201 });
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const scegliLista = async () => {
    const utente = userEvent.setup();
    apri(Promise.resolve([]));
    await utente.click(await screen.findByRole("button", { name: "Scegli la lista" }));
    await utente.selectOptions(await screen.findByLabelText("Tema"), "MZ");
    return utente;
  };
  const campoNome = () => screen.getByRole("textbox", { name: /Nome della promozione/ });

  it("rinomina la promo e poi carica la lista", async () => {
    const utente = await scegliLista();
    expect(campoNome()).toHaveValue("Promo di Natale");

    await utente.clear(campoNome());
    await utente.type(campoNome(), " Promo di Natale Lazio ");
    await utente.click(screen.getByRole("button", { name: "Carica" }));

    await waitFor(() => expect(scritture).toEqual(["rinomina Promo di Natale Lazio", `carica /uploadTracciato/${PROMO}`]));
    expect(finti.put).toHaveBeenCalledWith(`/promo/${PROMO}`, { nome: "Promo di Natale Lazio" });
    expect((await screen.findAllByText(/Promo di Natale Lazio/)).length).toBeGreaterThan(0);
  });

  it("con il nome non cambiato carica la lista senza aggiornare la promo", async () => {
    const utente = await scegliLista();

    await utente.click(screen.getByRole("button", { name: "Carica" }));

    await waitFor(() => expect(scritture).toEqual([`carica /uploadTracciato/${PROMO}`]));
    expect(finti.put).not.toHaveBeenCalled();
  });

  it("se la rinomina è rifiutata non carica, mostra il motivo e conserva file e configurazione", async () => {
    finti.put.mockReset().mockRejectedValue(new Error('Esiste già la promo "Promo di Pasqua"'));
    const utente = await scegliLista();

    await utente.clear(campoNome());
    await utente.type(campoNome(), "Promo di Pasqua");
    await utente.click(screen.getByRole("button", { name: "Carica" }));

    expect(await screen.findByText('Esiste già la promo "Promo di Pasqua"')).toBeInTheDocument();
    expect(campoNome()).toHaveValue("Promo di Pasqua");
    expect(campoNome()).toBeInvalid();
    expect(screen.getByText("lista.xlsx")).toBeInTheDocument();
    expect(screen.getByLabelText("Tema")).toHaveValue("MZ");
    expect(scritture).toEqual([]);
  });

  it("un nome vuoto si segnala sul campo e non parte nulla", async () => {
    const utente = await scegliLista();

    await utente.clear(campoNome());
    await utente.click(screen.getByRole("button", { name: "Carica" }));

    expect(await screen.findByText("Il nome della promozione è obbligatorio")).toBeInTheDocument();
    expect(finti.put).not.toHaveBeenCalled();
    expect(scritture).toEqual([]);
  });

  it("senza promo.modifica il campo non c'è e la lista si carica", async () => {
    finti.permessi = { superadmin: false, tutti: true, negati: ["promo.modifica"] };
    const utente = await scegliLista();

    expect(screen.queryByRole("textbox", { name: /Nome della promozione/ })).not.toBeInTheDocument();
    await utente.click(screen.getByRole("button", { name: "Carica" }));

    await waitFor(() => expect(scritture).toEqual([`carica /uploadTracciato/${PROMO}`]));
  });
});

describe("dettaglio della promo: azioni su una promo archiviata", () => {
  beforeEach(() => {
    promoRisposta = PROMO_ARCHIVIATA;
    finti.get.mockReset();
    finti.get.mockImplementation(rispostaPer);
  });

  it("il Superadmin può modificarla, caricare e gestire i tracciati e aprire i kit dallo storico", async () => {
    finti.permessi = { superadmin: true, tutti: false, negati: [] };
    apri(Promise.resolve([tracciato("pasqua")]), "storico");

    expect(await screen.findByRole("button", { name: "Modifica" })).toBeInTheDocument();
    expect(screen.getByText("Promozione chiusa")).toBeInTheDocument();
    expect(screen.getByText("Carica nuovo tracciato")).toBeInTheDocument();
    expect(screen.queryByText("Lavorazione scaduta")).not.toBeInTheDocument();
    expect(screen.getByText("Tracciato: pasqua")).toBeInTheDocument();

    await userEvent.click(await screen.findByRole("button", { name: "Vai ai kit" }));
    expect(await screen.findByText("Kit dalla sezione corretta")).toBeInTheDocument();
  });

  it("un utente con tutti i permessi ma non Superadmin la vede in sola lettura", async () => {
    finti.permessi = { superadmin: false, tutti: true, negati: [] };
    apri(Promise.resolve([tracciato("pasqua")]), "storico");

    expect(await screen.findByText("Tracciato: pasqua (sola lettura)")).toBeInTheDocument();
    expect(screen.getByText("Lavorazione scaduta")).toBeInTheDocument();
    expect(screen.queryByText("Carica nuovo tracciato")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Modifica" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vai ai kit" })).not.toBeInTheDocument();
    expect(screen.queryByText("Promozione chiusa")).not.toBeInTheDocument();
  });
});
