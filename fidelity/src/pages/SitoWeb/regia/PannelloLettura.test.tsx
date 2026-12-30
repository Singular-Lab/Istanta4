// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRegia } from "../../../../lib/sitoWeb/percorsi";
import type { ContenutoRegia, PromoInRegia, RegiaAperta } from "../../../../lib/sitoWeb/regia/tipi";
import type { GraficaConosciuta } from "../../../../lib/sitoWeb/veste/tipi";
import { anteprimaDiProva, contenutoDiProva, LAZIO, promoDiProva, regiaDiProva } from "./datiDiProva";
import { PannelloLettura } from "./PannelloLettura";

// Titolo, colore e forma presi dal volantino: si tengono, si correggono per tutte le aree o per una sola, e il
// titolo si indica sulla copertina con il puntatore o con la tastiera.

const { notifica } = vi.hoisted(() => ({ notifica: { successo: vi.fn(), errore: vi.fn(), info: vi.fn() } }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: vi.fn(), notifica }) }));
vi.mock("../../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn() } }));
import { ServerCall } from "../../../../lib/server_call";

const GRAFICA = { id: "t1", ruolo: "titolo", testo: "Speciale inverno" } as GraficaConosciuta;
let ultimo: ContenutoRegia;

function Prova({ partenza, aperta, promo }: { partenza: ContenutoRegia; aperta: RegiaAperta; promo: PromoInRegia }) {
  const [contenuto, setContenuto] = useState(partenza);
  const [indicati, setIndicati] = useState<GraficaConosciuta[]>([]);
  ultimo = contenuto;
  return (
    <PannelloLettura
      promo={promo}
      idKit="k1"
      aperta={aperta}
      contenuto={contenuto}
      cambia={setContenuto}
      prova={anteprimaDiProva()}
      indicati={indicati}
      onIndicato={grafica => setIndicati(prima => [grafica, ...prima])}
    />
  );
}
const apri = (veste: Partial<RegiaAperta["veste"]> = {}, partenza = contenutoDiProva(), promo = promoDiProva("k1")) => {
  const partita = regiaDiProva("k1");
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Prova partenza={partenza} aperta={{ ...partita, veste: { ...partita.veste, ...veste } }} promo={promo} />
      </MemoryRouter>
    </QueryClientProvider>
  );
};
const apriRiga = (nome: string) => userEvent.click(screen.getByRole("button", { name: new RegExp(`^${nome}`), expanded: false }));
const indicaIlTitolo = async () => {
  await apriRiga("Titolo");
  await userEvent.click(screen.getByRole("button", { name: "Indica il titolo sulla copertina" }));
  return within(await screen.findByRole("dialog"));
};

beforeEach(() => vi.clearAllMocks());

describe("com'è andata la lettura", () => {
  it("con un dubbio dice quale, e che intanto si vede la copertina", async () => {
    apri({ stato: "da-confermare" });
    expect(screen.getByText("Il titolo è questo?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Va bene la copertina" }));
    expect(ultimo.regia.titolo).toEqual({ tipo: "copertina" });
    // Deciso: non c'è più niente da controllare
    expect(screen.queryByText("Il titolo è questo?")).not.toBeInTheDocument();
    expect(screen.getByText("Titolo scelto da te")).toBeInTheDocument();
  });

  it("mentre si legge non si può rileggere, e il lavoro non si ferma", () => {
    apri({ stato: "in-lettura", titolo: null });
    expect(screen.getByText(/Intanto puoi già lavorare/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rileggi il volantino" })).not.toBeInTheDocument();
  });

  it("se aspetta Olimpo dice perché, e si può riprovare subito", () => {
    apri({ stato: "da-leggere", motivo: "Olimpo non risponde." });
    expect(screen.getByText("Olimpo non risponde. Riprovo da solo; intanto puoi già lavorare.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rileggi il volantino" })).toBeEnabled();
  });

  it("se la prima pagina non si trova non lascia un'immagine rotta", () => {
    apri({ stato: "da-leggere", motivo: "Il PDF del volantino non si trova in Olimpo." });
    fireEvent.error(screen.getByRole("img", { name: "La prima pagina del volantino" }));
    expect(screen.queryByRole("img", { name: "La prima pagina del volantino" })).not.toBeInTheDocument();
    expect(screen.getByText(/Il PDF del volantino non si trova in Olimpo/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rileggi il volantino" })).toBeEnabled();
  });

  it("se non è riuscita dice perché e fa rileggere", async () => {
    apri({ stato: "non-letta", motivo: "Il PDF è protetto.", titolo: null });
    expect(screen.getByText(/Il PDF è protetto\. Il sito usa i colori dell'insegna/)).toBeInTheDocument();
    vi.mocked(ServerCall.post).mockResolvedValue(regiaDiProva("k1"));
    await userEvent.click(screen.getByRole("button", { name: "Rileggi il volantino" }));
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.rileggi("k1"), {});
    await waitFor(() => expect(notifica.info).toHaveBeenCalledWith("Rileggo il volantino", expect.any(String)));
  });

  it("senza PDF non propone di indicare il titolo", async () => {
    apri({ stato: "da-leggere", titolo: null, copertina: null });
    expect(screen.getByText("Manca il PDF del volantino")).toBeInTheDocument();
    await apriRiga("Titolo");
    expect(screen.queryByRole("button", { name: "Indica il titolo sulla copertina" })).not.toBeInTheDocument();
  });
});

describe("tutte le aree o una sola", () => {
  it("una correzione per una sola area non tocca le altre, e si può rimettere come le altre", async () => {
    apri();
    await userEvent.click(screen.getByRole("radio", { name: "Festa" }));
    expect(ultimo.regia).toMatchObject({ forma: "festa", aree: {} });

    await userEvent.click(screen.getByRole("radio", { name: "Solo Lazio" }));
    await userEvent.click(screen.getByRole("radio", { name: "Coppia" }));
    expect(ultimo.regia).toMatchObject({ forma: "festa", aree: { [LAZIO.id]: { titolo: null, fondo: null, forma: "coppia" } } });
    expect(screen.getByText("Ha una scelta diversa: Lazio.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Rimetti come le altre aree" }));
    expect(ultimo.regia).toMatchObject({ forma: "festa", aree: {} });
    await userEvent.click(screen.getByRole("radio", { name: "Tutte le aree" }));
    await userEvent.click(screen.getByRole("button", { name: /^Torna a quella consigliata/ }));
    expect(ultimo.regia.forma).toBeNull();
  });

  it("con un'area sola non lo chiede", () => {
    const promo = promoDiProva("k1");
    apri({}, contenutoDiProva(), { ...promo, aree: promo.aree.slice(0, 1) });
    expect(screen.queryByText("Quello che cambi qui sotto vale per")).not.toBeInTheDocument();
  });

  it("un colore scritto a metà non cambia la pagina", async () => {
    apri();
    await apriRiga("Colore di fondo");
    fireEvent.change(screen.getByLabelText("Colore"), { target: { value: "#aa0" } });
    expect(screen.getByText("Scrivi il colore come #rrggbb.")).toBeInTheDocument();
    expect(ultimo.regia.fondo).toBeNull();
    fireEvent.change(screen.getByLabelText("Colore"), { target: { value: "#aa0000" } });
    expect(ultimo.regia.fondo).toBe("#aa0000");
    await userEvent.click(screen.getByRole("button", { name: "Torna a quello del volantino" }));
    expect(ultimo.regia.fondo).toBeNull();
  });
});

describe("indicare il titolo", () => {
  it("con la tastiera: le frecce spostano il riquadro, con Maiusc lo allargano; il testo serve", async () => {
    vi.mocked(ServerCall.post).mockResolvedValue(GRAFICA);
    apri();
    const finestra = await indicaIlTitolo();
    expect(finestra.getByRole("button", { name: "Usa questo titolo" })).toBeDisabled();

    fireEvent.keyDown(finestra.getByRole("application", { name: "Riquadro del titolo" }), { key: "ArrowRight" });
    fireEvent.keyDown(finestra.getByRole("application", { name: "Riquadro del titolo" }), { key: "ArrowDown", shiftKey: true });
    await userEvent.type(finestra.getByLabelText(/^Che cosa c'è scritto/), "Speciale inverno");
    await userEvent.click(finestra.getByRole("button", { name: "Usa questo titolo" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const [percorso, corpo] = vi.mocked(ServerCall.post).mock.calls[0];
    expect(percorso).toBe(apiRegia.grafica("k1"));
    expect(corpo).toEqual({
      ruolo: "titolo",
      testo: "Speciale inverno",
      scelta: { tipo: "riquadro", riquadro: { x: expect.closeTo(0.11), y: 0.1, w: 0.5, h: expect.closeTo(0.21) } },
    });
    expect(ultimo.regia.titolo).toEqual({ tipo: "grafica", grafica: "t1" });
    expect(screen.getAllByText('"Speciale inverno"').length).toBeGreaterThan(0);
  });

  it("toccando i pezzi: si aggiungono e si tolgono", async () => {
    vi.mocked(ServerCall.get).mockResolvedValue({
      proporzione: 0.7,
      elementi: [
        { n: 4, tipo: "forma", riquadro: { x: 0, y: 0, w: 1, h: 0.5 } },
        { n: 2, tipo: "testo", riquadro: { x: 0.1, y: 0.1, w: 0.2, h: 0.1 } },
      ],
    });
    vi.mocked(ServerCall.post).mockResolvedValue(GRAFICA);
    apri();
    const finestra = await indicaIlTitolo();
    await userEvent.click(finestra.getByRole("radio", { name: "Tocca i pezzi" }));
    const copertina = (await finestra.findByRole("img", { name: "La prima pagina del volantino" })).parentElement!;
    await waitFor(() => expect(ServerCall.get).toHaveBeenCalledWith(apiRegia.elementi("k1")));
    await waitFor(() => expect(finestra.queryByRole("application")).not.toBeInTheDocument());
    vi.spyOn(copertina, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 100, height: 100 } as DOMRect);
    const tocca = (clientX: number, clientY: number) => {
      // jsdom non ha PointerEvent: la posizione si aggiunge a mano
      const evento = createEvent.pointerUp(copertina);
      Object.defineProperties(evento, { clientX: { value: clientX }, clientY: { value: clientY } });
      fireEvent(copertina, evento);
    };
    tocca(80, 40);
    tocca(15, 15);
    tocca(80, 40);
    await userEvent.type(finestra.getByLabelText(/^Che cosa c'è scritto/), "Speciale inverno");
    await userEvent.click(finestra.getByRole("button", { name: "Usa questo titolo" }));
    await waitFor(() =>
      expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.grafica("k1"), { ruolo: "titolo", testo: "Speciale inverno", scelta: { tipo: "elementi", elementi: [2] } })
    );
  });

  it("un riquadro di servizio: spiega che cosa succede, e non cambia il titolo scelto", async () => {
    vi.mocked(ServerCall.post).mockResolvedValue({ ...GRAFICA, ruolo: "servizio" });
    apri();
    const finestra = await indicaIlTitolo();
    await userEvent.click(finestra.getByRole("button", { name: "Non è il titolo, è un riquadro di servizio" }));
    expect(finestra.getByText(/neanche nei prossimi volantini/)).toBeInTheDocument();
    expect(ServerCall.post).not.toHaveBeenCalled();
    await userEvent.click(finestra.getByRole("button", { name: "Sì, escludilo" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.grafica("k1"), expect.objectContaining({ ruolo: "servizio" }));
    expect(ultimo.regia.titolo).toBeNull();
  });

  it("se il server non lo accetta la finestra resta aperta con il motivo", async () => {
    vi.mocked(ServerCall.post).mockRejectedValue(new Error("Nel riquadro non c'è niente di disegnato"));
    apri();
    const finestra = await indicaIlTitolo();
    await userEvent.type(finestra.getByLabelText(/^Che cosa c'è scritto/), "Speciale inverno");
    await userEvent.click(finestra.getByRole("button", { name: "Usa questo titolo" }));
    expect(await finestra.findByRole("alert")).toHaveTextContent("Nel riquadro non c'è niente di disegnato");
    expect(ultimo.regia.titolo).toBeNull();
  });
});
