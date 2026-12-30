// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { giornoDaNumero, giornoDiRoma, numeroGiorno } from "../../../lib/pianificazione/lineaDelTempo";
import { apiSito, testoGiorno } from "../../../lib/sitoWeb/percorsi";
import { STILE_PREDEFINITO, type ImpostazioniSito } from "../../../lib/sitoWeb/tipi";

// Le impostazioni del sito: la data di avvio, che chiede prima i dati legali e l'indirizzo pubblico. In fondo
// la bozza condivisa con l'insegna e i ritocchi.

const { notifica } = vi.hoisted(() => ({ notifica: { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() } }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: vi.fn(), notifica }) }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() } }));

import { ServerCall } from "../../../lib/server_call";
import { SchedaImpostazioni, useBozza } from "./SchedaImpostazioni";

const OGGI = giornoDiRoma(new Date());
const FRA_UN_MESE = giornoDaNumero(numeroGiorno(OGGI) + 30);
const scritta = (giorno: string) => giorno.split("-").reverse().join("/");

const PRONTE: ImpostazioniSito = {
  versione: 4,
  fase: "spento",
  conCliente: true,
  nomeGdo: "Mercati Uniti",
  referente: "Ufficio marketing",
  dataAvvio: null,
  urlPubblico: "https://offerte.esempio.it",
  urlProposto: null,
  legale: { ragioneSociale: "Mercati Uniti S.p.A.", privacy: "Testo della privacy", note: "" },
  stile: { ...STILE_PREDEFINITO, logo: null, firma: null },
};

const apri = (altro: Partial<ImpostazioniSito> = {}, puoModificare = true) => {
  const onModifiche = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SchedaImpostazioni impostazioni={{ ...PRONTE, ...altro }} puoModificare={puoModificare} onModifiche={onModifiche} />
    </QueryClientProvider>
  );
  return onModifiche;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("avvio del sito", () => {
  it("la data non si sceglie finché manca qualcosa, e l'elenco segue quello che si scrive", async () => {
    apri({ urlPubblico: null, urlProposto: "https://istanta.esempio.it" });
    expect(screen.getByLabelText("Data di avvio")).toBeDisabled();
    expect(screen.getByText("Indirizzo pubblico", { selector: "li *" }).closest("li")).toHaveTextContent("(da fare)");

    await userEvent.click(screen.getByRole("button", { name: "Usa https://istanta.esempio.it" }));

    expect(screen.getByLabelText(/^Indirizzo pubblico/)).toHaveValue("https://istanta.esempio.it");
    expect(screen.getByText("Indirizzo pubblico", { selector: "li *" }).closest("li")).toHaveTextContent("(fatto)");
    expect(screen.getByLabelText("Data di avvio")).toBeEnabled();
  });

  it("senza cliente spiega perché la data non c'è", () => {
    apri({ conCliente: false });
    expect(screen.queryByLabelText("Data di avvio")).not.toBeInTheDocument();
    expect(screen.getByText(/non è collegata a un cliente/)).toBeInTheDocument();
  });

  it("chiede conferma prima di salvare la data, e manda tutto con la versione letta", async () => {
    const onModifiche = apri();
    vi.mocked(ServerCall.put).mockResolvedValue({ ...PRONTE, versione: 5, dataAvvio: FRA_UN_MESE });
    fireEvent.change(screen.getByLabelText("Data di avvio"), { target: { value: scritta(FRA_UN_MESE) } });
    expect(onModifiche).toHaveBeenLastCalledWith(true);

    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    const domanda = await screen.findByRole("dialog");
    expect(domanda).toHaveTextContent(`Avviare il sito ${testoGiorno("dal", FRA_UN_MESE)}?`);
    await userEvent.click(within(domanda).getByRole("button", { name: "Annulla" }));
    expect(ServerCall.put).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await userEvent.click(await screen.findByRole("button", { name: "Salva la data" }));

    await waitFor(() => expect(notifica.successo).toHaveBeenCalledWith("Impostazioni del sito salvate", undefined));
    expect(ServerCall.put).toHaveBeenCalledWith(apiSito.impostazioni, {
      versione: 4,
      referente: "Ufficio marketing",
      dataAvvio: FRA_UN_MESE,
      urlPubblico: "https://offerte.esempio.it",
      legale: PRONTE.legale,
    });
    expect(onModifiche).toHaveBeenLastCalledWith(false);
  });

  it.each([
    ["una data già arrivata mette online subito", null, OGGI, "Mettere online il sito adesso?"],
    ["togliere la data spegne il sito", OGGI, "", "Spegnere il sito delle offerte?"],
  ])("%s", async (_caso, prima, dopo, titolo) => {
    apri({ dataAvvio: prima });
    const campo = screen.getByLabelText("Data di avvio");
    fireEvent.change(campo, { target: { value: dopo && scritta(dopo) } });
    fireEvent.blur(campo);

    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(titolo);
  });

  it("senza data ricorda che il sito resta spento", async () => {
    apri();
    vi.mocked(ServerCall.put).mockResolvedValue({ ...PRONTE, versione: 5 });
    await userEvent.type(screen.getByLabelText("Note a piè di pagina"), "Salvo esaurimento scorte");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));

    await waitFor(() =>
      expect(notifica.successo).toHaveBeenCalledWith("Impostazioni del sito salvate", "Il sito resta spento finché non scegli la data di avvio.")
    );
  });

  it("un dato legale si salva senza domande; un indirizzo sbagliato non si salva", async () => {
    apri();
    vi.mocked(ServerCall.put).mockRejectedValue(new Error("Qualcuno ha già cambiato le impostazioni"));
    await userEvent.type(screen.getByLabelText("Note a piè di pagina"), "Salvo esaurimento scorte");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));

    await waitFor(() => expect(notifica.errore).toHaveBeenCalledWith("Impostazioni non salvate", "Qualcuno ha già cambiato le impostazioni"));
    expect(screen.getByLabelText("Note a piè di pagina")).toHaveValue("Salvo esaurimento scorte");

    await userEvent.type(screen.getByLabelText(/^Indirizzo pubblico/), "/offerte");
    expect(screen.getByRole("button", { name: "Salva" })).toBeDisabled();
  });

  it("in sola lettura non si cambia niente", () => {
    apri({}, false);
    expect(screen.getByLabelText("Informativa privacy")).toBeDisabled();
    expect(screen.getByLabelText("Data di avvio")).toBeDisabled();
  });
});

describe("useBozza", () => {
  const SALVATI = { titolo: "Uno", colore: "rosso" };

  it("una rilettura non cancella quello che si sta scrivendo e dice se altri hanno cambiato gli stessi dati", () => {
    const { result, rerender } = renderHook(({ salvati }) => useBozza(salvati), { initialProps: { salvati: SALVATI } });
    act(() => result.current.cambia({ titolo: "Mio" }));

    rerender({ salvati: { ...SALVATI } });
    expect(result.current).toMatchObject({ bozza: { titolo: "Mio", colore: "rosso" }, modificata: true, cambiatiDaAltri: false });

    rerender({ salvati: { titolo: "Uno", colore: "verde" } });
    expect(result.current).toMatchObject({ bozza: { titolo: "Mio", colore: "rosso" }, cambiatiDaAltri: true });

    act(() => result.current.riallinea());
    expect(result.current).toMatchObject({ bozza: { titolo: "Mio", colore: "verde" }, modificata: true, cambiatiDaAltri: false });
  });

  it("una modifica che arriva tardi non cancella quelle fatte intanto", () => {
    const { result } = renderHook(() => useBozza(SALVATI));
    const { cambia: inRitardo } = result.current;
    act(() => result.current.cambia({ titolo: "Mio" }));
    act(() => inRitardo({ colore: "verde" }));
    expect(result.current.bozza).toEqual({ titolo: "Mio", colore: "verde" });
  });

  it("tornando ai valori di prima non c'è più niente da salvare", () => {
    const { result } = renderHook(() => useBozza(SALVATI));
    act(() => result.current.cambia({ titolo: "Mio" }));
    act(() => result.current.cambia({ titolo: "Uno" }));
    expect(result.current.modificata).toBe(false);
  });
});
