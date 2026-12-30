// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiSito } from "../../../lib/sitoWeb/percorsi";
import type { NegozioWeb } from "../../../lib/sitoWeb/regia/tipi";
import { STILE_PREDEFINITO, type ImpostazioniSito, type IndirizziSito } from "../../../lib/sitoWeb/tipi";

// Gli indirizzi stabili di insegne e aree, e quelli dei punti vendita, con i QR da stampare.

vi.mock("@/context/NotificationContext", () => ({
  useNotification: () => ({ showNotification: vi.fn(), notifica: { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() } }),
}));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), put: vi.fn() } }));

import { ServerCall } from "../../../lib/server_call";
import { SchedaIndirizzi } from "./SchedaIndirizzi";

const IMPOSTAZIONI: ImpostazioniSito = {
  versione: 4,
  fase: "in-linea",
  conCliente: true,
  nomeGdo: "Mercati Uniti",
  referente: null,
  dataAvvio: "2027-01-01",
  urlPubblico: "https://offerte.esempio.it",
  urlProposto: null,
  legale: { ragioneSociale: "", privacy: "", note: "" },
  stile: { ...STILE_PREDEFINITO, logo: null, firma: null },
};
const INSEGNA = { id: "c1", nome: "Superprova" };
const LAZIO = { id: "a1", nome: "Lazio" };
const INDIRIZZI: IndirizziSito = {
  fase: "in-linea",
  indirizzi: [{ id: "i1", insegna: INSEGNA, area: LAZIO, percorso: "superprova/lazio", url: "https://offerte.esempio.it/offerte/superprova/lazio", volantino: null }],
};
const negozio = (numero: number, altro: Partial<NegozioWeb> = {}): NegozioWeb => ({
  id: `n${numero}`,
  nome: `Negozio ${numero}`,
  indirizzo: `Via di Prova ${numero}`,
  insegna: INSEGNA,
  area: LAZIO,
  href: `/offerte/superprova/lazio/negozio-${numero}`,
  url: `https://offerte.esempio.it/offerte/superprova/lazio/negozio-${numero}`,
  ...altro,
});

let negozi: NegozioWeb[] | Error;

const apri = (altro: Partial<ImpostazioniSito> = {}, puoModificare = true) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SchedaIndirizzi impostazioni={{ ...IMPOSTAZIONI, ...altro }} puoModificare={puoModificare} />
    </QueryClientProvider>
  );
const puntiVendita = () => screen.findByRole("list", { name: "Punti vendita" });

beforeEach(() => {
  vi.clearAllMocks();
  negozi = [negozio(1), negozio(2, { nome: "Negozio della Stazione" })];
  vi.mocked(ServerCall.get).mockImplementation(async (percorso: string) => {
    if (percorso === apiSito.indirizzi) return INDIRIZZI;
    if (percorso !== apiSito.negozi) throw new Error(`Lettura non prevista: ${percorso}`);
    if (negozi instanceof Error) throw negozi;
    return negozi;
  });
});

describe("insegne e aree", () => {
  it("a sito spento dice quando nascono, senza chiedere i punti vendita", () => {
    apri({ fase: "spento", dataAvvio: null });
    expect(screen.getByText(/Gli indirizzi nascono quando salvi la data di avvio/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Punti vendita" })).not.toBeInTheDocument();
    expect(ServerCall.get).not.toHaveBeenCalledWith(apiSito.negozi);
  });

  it("cambia un indirizzo dicendo che i QR stampati restano validi", async () => {
    apri();
    vi.mocked(ServerCall.put).mockResolvedValue(INDIRIZZI);
    await userEvent.click(await screen.findByRole("button", { name: "Cambia l'indirizzo di Superprova, Lazio" }));
    const finestra = within(await screen.findByRole("dialog"));
    expect(finestra.getByText("Il vecchio indirizzo rimanda al nuovo: i QR già stampati restano validi.")).toBeInTheDocument();

    const campo = finestra.getByLabelText("Insegna e area nell'indirizzo");
    await userEvent.clear(campo);
    await userEvent.type(campo, "Superprova Roma");
    expect(finestra.getByRole("button", { name: "Salva l'indirizzo" })).toBeDisabled();

    await userEvent.clear(campo);
    await userEvent.type(campo, "superprova/roma");
    await userEvent.click(finestra.getByRole("button", { name: "Salva l'indirizzo" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(ServerCall.put).toHaveBeenCalledWith(apiSito.indirizzo("i1"), { percorso: "superprova/roma" });
  });

  it("in sola lettura il QR si apre e niente si cambia", async () => {
    apri({}, false);
    await userEvent.click(await screen.findByRole("button", { name: "QR di Superprova, Lazio" }));
    expect(within(await screen.findByRole("dialog")).getByRole("img", { name: "QR di Superprova, Lazio" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cambia l'indirizzo/ })).not.toBeInTheDocument();
  });
});

describe("punti vendita", () => {
  it("si cercano per nome o via e ognuno ha il suo QR", async () => {
    apri();
    expect(within(await puntiVendita()).getAllByRole("listitem")).toHaveLength(2);

    await userEvent.type(screen.getByRole("searchbox", { name: "Cerca un punto vendita" }), "stazione");
    await waitFor(async () => expect(within(await puntiVendita()).getAllByRole("listitem")).toHaveLength(1));
    await userEvent.click(screen.getByRole("button", { name: "QR di Negozio della Stazione" }));
    expect(within(await screen.findByRole("dialog")).getByRole("img", { name: "QR di Negozio della Stazione" })).toBeInTheDocument();
  });

  it("una ricerca senza risultati lo dice", async () => {
    apri();
    await puntiVendita();
    await userEvent.type(screen.getByRole("searchbox", { name: "Cerca un punto vendita" }), "porto");
    expect(await screen.findByText("Nessun punto vendita con queste parole.")).toBeInTheDocument();
  });

  it("quando sono tanti ne mostra venti e dice quanti ne restano", async () => {
    negozi = Array.from({ length: 23 }, (_, i) => negozio(i + 1));
    apri();
    expect(within(await puntiVendita()).getAllByRole("listitem")).toHaveLength(20);
    expect(screen.getByText(/^Altri 3:/)).toBeInTheDocument();
  });

  it("se non arrivano dice il motivo e fa riprovare; gli indirizzi restano", async () => {
    negozi = new Error("Servizio non raggiungibile");
    apri();
    expect(await screen.findByText("Servizio non raggiungibile")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "QR di Superprova, Lazio" })).toBeInTheDocument();

    negozi = [negozio(1)];
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    expect(within(await puntiVendita()).getByRole("listitem")).toHaveTextContent("Negozio 1");
  });
});
