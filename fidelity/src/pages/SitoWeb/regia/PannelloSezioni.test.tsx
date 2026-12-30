// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CAPITOLO_SENZA_SCELTE, type AnteprimaRegia, type CapitoloDelVolantino, type ContenutoRegia, type OrfanoRegia } from "../../../../lib/sitoWeb/regia/tipi";
import type { Pubblico } from "./ChiLoVede";
import { anteprimaDiProva, CAPITOLI, conScrittaIncerta, contenutoDiProva, LAZIO, offertaDiProva, SUPERPROVA, UMBRIA } from "./datiDiProva";
import { PannelloSezioni } from "./PannelloSezioni";
import type { Altrove } from "./sezioni";

// Le sezioni nell'ordine della pagina: spostarle, nasconderle, aggiungerne, e sistemare le scelte rimaste
// senza la loro sezione.

vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: vi.fn(), notifica: {} }) }));
vi.mock("../../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn() } }));

const PUBBLICO: Pubblico = { insegne: [], aree: [LAZIO, UMBRIA], negozi: [], reparti: ["Cantina"] };
/** La sezione non c'è in nessun'altra area. */
const DA_NESSUNA_PARTE: Altrove = { presente: [], incerto: [] };
let ultimo: ContenutoRegia;

interface PartiDiProva {
  partenza: ContenutoRegia;
  prova: AnteprimaRegia;
  capitoli: readonly CapitoloDelVolantino[];
  altrove: Altrove;
}

function Prova({ partenza, prova, capitoli, altrove }: PartiDiProva) {
  const [contenuto, setContenuto] = useState(partenza);
  const [aperta, setAperta] = useState<string | null>(null);
  ultimo = contenuto;
  return (
    <PannelloSezioni
      capitoli={capitoli}
      contenuto={contenuto}
      cambia={setContenuto}
      prova={prova}
      altroveDi={() => altrove}
      pubblico={PUBBLICO}
      pubblicoDiTutte={{ ...PUBBLICO, insegne: [SUPERPROVA, { id: "i2", nome: "Miniprova" }] }}
      aperta={aperta}
      onApri={setAperta}
    />
  );
}

const apri = (partenza = contenutoDiProva(), prova = anteprimaDiProva(), capitoli: readonly CapitoloDelVolantino[] = CAPITOLI, altrove = DA_NESSUNA_PARTE) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Prova partenza={partenza} prova={prova} capitoli={capitoli} altrove={altrove} />
    </QueryClientProvider>
  );

const elenco = () => screen.getByRole("list", { name: "Sezioni della pagina" });
const righe = () => Array.from(elenco().querySelectorAll<HTMLElement>("[data-sezione-riga]"));
const ordine = () => righe().map(riga => riga.dataset.sezioneRiga);
const maniglia = (nome: string) => screen.getByRole("button", { name: new RegExp(`^Sposta ${nome}: trascina`) });
/** La riga che si apre, non i pulsanti con lo stesso nome dentro. */
const apriSezione = (id: string) =>
  userEvent.click(within(righe().find(riga => riga.dataset.sezioneRiga === id)!).getAllByRole("button").find(pulsante => pulsante.hasAttribute("aria-expanded"))!);

const orfano = (altro: Partial<OrfanoRegia> = {}): OrfanoRegia => ({
  idCapitolo: "g-vecchia",
  scelta: { ...CAPITOLO_SENZA_SCELTE, nome: "Vini", nascosto: true },
  blocca: false,
  ...altro,
});
const conOrfano = (voce: OrfanoRegia, altrove?: Altrove) =>
  apri(
    contenutoDiProva({ capitoli: { [voce.idCapitolo]: voce.scelta }, ordine: ["g-1", "g-vecchia", "g-2"] }),
    anteprimaDiProva({ orfani: [voce] }),
    CAPITOLI,
    altrove
  );
/** Dà un nome ma non nasconde e non riserva. */
const SOLO_IL_NOME = { ...CAPITOLO_SENZA_SCELTE, nome: "Vini" };

beforeEach(() => vi.clearAllMocks());

describe("riordinare", () => {
  it("con le frecce sulla maniglia: il focus resta e la posizione si annuncia", async () => {
    apri();
    expect(ordine()).toEqual(["g-1", "g-2", "g-3", "b-sfogliabile"]);
    maniglia("Cantina").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(ordine()).toEqual(["g-2", "g-1", "g-3", "b-sfogliabile"]);
    expect(maniglia("Cantina")).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Cantina: posizione 2 di 4.");

    await userEvent.keyboard("{End}");
    expect(ordine()).toEqual(["g-2", "g-3", "b-sfogliabile", "g-1"]);
    await userEvent.keyboard("{Home}{ArrowUp}");
    expect(ordine()[0]).toBe("g-1");
    expect(ultimo.regia.ordine).toEqual(["g-1", "g-2", "g-3", "b-sfogliabile"]);
  });

  it("con i pulsanti su e giù dentro la sezione; agli estremi non si va oltre", async () => {
    apri();
    await apriSezione("g-1");
    expect(screen.getByRole("button", { name: "Sposta su" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Sposta giù" }));
    expect(ordine()).toEqual(["g-2", "g-1", "g-3", "b-sfogliabile"]);
    expect(screen.getByRole("button", { name: "Sposta giù" })).toHaveFocus();
    // Arrivata in cima "Sposta su" si spegne: chi usa la tastiera resta lì accanto
    await userEvent.click(screen.getByRole("button", { name: "Sposta su" }));
    expect(ordine()[0]).toBe("g-1");
    expect(screen.getByRole("button", { name: "Sposta giù" })).toHaveFocus();
  });

  it("trascinando: va dove si lascia, sopra o sotto la riga secondo la metà", () => {
    apri();
    const dataTransfer = { effectAllowed: "", setData: vi.fn() };
    const lascia = (bersaglio: number, clientY: number) => {
      const riga = righe()[bersaglio];
      vi.spyOn(riga, "getBoundingClientRect").mockReturnValue({ top: 100, height: 40 } as DOMRect);
      const sopra = createEvent.dragOver(riga);
      // jsdom non ha DragEvent: la posizione del puntatore si aggiunge a mano
      Object.defineProperty(sopra, "clientY", { value: clientY });
      fireEvent(riga, sopra);
      fireEvent.drop(riga, { dataTransfer });
    };
    fireEvent.dragStart(maniglia("Cantina").parentElement!, { dataTransfer });
    lascia(2, 135);
    expect(ordine()).toEqual(["g-2", "g-3", "g-1", "b-sfogliabile"]);

    fireEvent.dragStart(maniglia("Cantina").parentElement!, { dataTransfer });
    lascia(0, 105);
    expect(ordine()).toEqual(["g-1", "g-2", "g-3", "b-sfogliabile"]);
  });
});

describe("una sezione del volantino", () => {
  it("si nasconde e si rimette; tornata com'era, la scelta non resta", async () => {
    apri();
    await userEvent.click(screen.getByRole("button", { name: "Nascondi Cantina" }));
    expect(ultimo.regia.capitoli["g-1"]).toMatchObject({ nascosto: true });
    await userEvent.click(screen.getByRole("button", { name: "Rimetti Cantina" }));
    expect(ultimo.regia.capitoli).toEqual({});
  });

  it("cambia nome, aspetto e testo: il campo del testo c'è solo dove serve", async () => {
    apri();
    await apriSezione("g-1");
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "I nostri vini" } });
    expect(within(righe()[0]).getByText("I nostri vini")).toBeInTheDocument();
    expect(screen.queryByLabelText("Testo")).not.toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Aspetto"), "racconto");
    expect(screen.getByText("Finché non lo scrivi, la sezione tiene l'aspetto consigliato.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Testo"), { target: { value: "Dalle colline qui vicino." } });
    expect(ultimo.regia.capitoli["g-1"]).toMatchObject({ nome: "I nostri vini", forma: "racconto", testo: "Dalle colline qui vicino." });
  });

  it("dice perché oggi non si vede", () => {
    const voci = anteprimaDiProva().voci.map(voce => (voce.id === "g-2" ? { ...voce, nonSiVede: "vuoto" as const } : voce));
    apri(contenutoDiProva(), anteprimaDiProva({ voci }));
    expect(within(righe()[1]).getByText("Nessuna offerta in questo giorno")).toBeInTheDocument();
    expect(within(righe()[0]).queryByText("Nessuna offerta in questo giorno")).not.toBeInTheDocument();
  });

  it("se è da decidere chiede se va sul sito; mostrandola tornano anche le offerte tenute fuori", async () => {
    const voci = anteprimaDiProva().voci.map(voce => (voce.id === "g-2" ? { ...voce, nonSiVede: "da-decidere" as const, trattenute: [offertaDiProva(21)] } : voce));
    const voce = orfano({ blocca: true });
    apri(contenutoDiProva({ capitoli: { [voce.idCapitolo]: voce.scelta } }), anteprimaDiProva({ voci, orfani: [voce] }));
    await apriSezione("g-2");
    await userEvent.click(screen.getByRole("button", { name: "Mostrala" }));
    // Una scelta che per il resto è quella di partenza, ma salvata: vuol dire "guardata, va bene così"
    expect(ultimo.regia.capitoli["g-2"]).toEqual({ ...CAPITOLO_SENZA_SCELTE, mostrate: [offertaDiProva(21)] });
    expect(screen.queryByText("Questa sezione va sul sito?")).not.toBeInTheDocument();
  });

  it("dice quante offerte restano fuori per un'altra sezione nascosta, e le rimette", async () => {
    const voci = anteprimaDiProva().voci.map(voce => (voce.id === "g-2" ? { ...voce, nonSiVede: "vuoto" as const, trattenute: [offertaDiProva(21), offertaDiProva(22)] } : voce));
    apri(contenutoDiProva(), anteprimaDiProva({ voci }));
    expect(within(righe()[1]).getByText("2 offerte restano fuori: erano in una sezione nascosta o riservata")).toBeInTheDocument();
    expect(screen.queryByText("Nessuna offerta in questo giorno")).not.toBeInTheDocument();

    await apriSezione("g-2");
    await userEvent.click(screen.getByRole("button", { name: "Rimettile" }));
    expect(ultimo.regia.capitoli["g-2"].mostrate).toEqual([offertaDiProva(21), offertaDiProva(22)]);
    expect(screen.queryByText(/restano fuori/)).not.toBeInTheDocument();
  });
});

describe("scritte da confermare", () => {
  const apriIncerte = (partenza = contenutoDiProva()) =>
    apri(partenza, anteprimaDiProva(), [conScrittaIncerta("g-1", "Ortofrutta"), CAPITOLI[1], conScrittaIncerta("g-3", "Pane")]);
  const riga = (id: string) => righe().find(voce => voce.dataset.sezioneRiga === id)!;
  const campo = () => screen.getByLabelText("Che cosa c'è scritto?");

  it("le segna nell'elenco, dice quante sono e apre la prima, con l'immagine da leggere", async () => {
    apriIncerte();
    expect(within(riga("g-1")).getByText("Scritta da confermare")).toBeInTheDocument();
    expect(within(riga("g-2")).queryByText("Scritta da confermare")).not.toBeInTheDocument();
    expect(screen.getByText("2 scritte da confermare")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Comincia" }));
    expect(riga("g-1")).toContainElement(campo());
    expect(campo()).toHaveFocus();
    expect(campo()).toHaveAccessibleDescription("Una volta confermata, la scritta disegnata si usa da sola in ogni promozione.");
    expect(screen.getByRole("img", { name: "Scritta del volantino, pagina 2" })).toHaveAttribute("src", expect.stringContaining("a".repeat(16)));
  });

  it("si confermano di seguito dalla tastiera: Invio passa alla prossima", async () => {
    apriIncerte();
    await userEvent.click(screen.getByRole("button", { name: "Comincia" }));
    // Senza testo Invio non conferma niente
    await userEvent.keyboard("{Enter}");
    expect(riga("g-1")).toContainElement(campo());

    await userEvent.keyboard("I freschissimi");
    // Vale già: l'anteprima la disegna mentre si scrive
    expect(ultimo.regia.capitoli["g-1"]).toMatchObject({ nome: "I freschissimi", senzaTestata: false });
    expect(within(riga("g-1")).getByText("Scritta confermata")).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    expect(riga("g-3")).toContainElement(campo());
    expect(campo()).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Ne resta una.");

    await userEvent.keyboard("Il forno{Enter}");
    expect(screen.getByText("Scritte confermate")).toBeInTheDocument();
    expect(screen.getByText("Sul sito si vedono quando pubblichi.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Non ci sono altre scritte da confermare.");
    expect(Object.values(ultimo.regia.capitoli).map(({ nome }) => nome)).toEqual(["I freschissimi", "Il forno"]);
  });

  it("quella che non è un titolo si lascia: resta il nome del reparto, e si passa alla prossima", async () => {
    apriIncerte();
    await userEvent.click(screen.getByRole("button", { name: "Comincia" }));
    await userEvent.keyboard("un fare le{Tab}{Tab}{Enter}");
    expect(ultimo.regia.capitoli["g-1"]).toEqual({ ...CAPITOLO_SENZA_SCELTE, senzaTestata: true });
    expect(within(riga("g-1")).getByText("Ortofrutta")).toBeInTheDocument();
    expect(within(riga("g-1")).queryByText(/^Scritta/)).not.toBeInTheDocument();
    expect(riga("g-3")).toContainElement(campo());
    expect(campo()).toHaveFocus();
    expect(screen.getByText("1 scritta da confermare")).toBeInTheDocument();
  });

  it("dopo l'ultima si torna a quelle saltate; nelle sezioni senza dubbi resta il nome", async () => {
    apriIncerte();
    await apriSezione("g-3");
    await userEvent.type(campo(), "Il forno{Enter}");
    expect(riga("g-1")).toContainElement(campo());

    await apriSezione("g-2");
    expect(screen.queryByLabelText("Che cosa c'è scritto?")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toBeInTheDocument();
  });
});

describe("scelte rimaste senza la loro sezione", () => {
  it("si passano alla sezione di adesso, che ne prende il posto", async () => {
    conOrfano(orfano());
    expect(screen.getByText("Sezioni che non ritrovo")).toBeInTheDocument();
    expect(screen.queryByText(/non le vede nessuno/)).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Vini: quale sezione è adesso"), "g-3");
    expect(ultimo.regia.capitoli).toEqual({ "g-3": { ...CAPITOLO_SENZA_SCELTE, nome: "Vini", nascosto: true, offerte: [offertaDiProva(31), offertaDiProva(32)] } });
    expect(ultimo.regia.ordine).toEqual(["g-1", "g-3", "g-2"]);
    expect(screen.queryByText("Sezioni che non ritrovo")).not.toBeInTheDocument();
  });

  it("se non nascondeva niente si toglie subito", async () => {
    conOrfano(orfano({ scelta: SOLO_IL_NOME }));
    await userEvent.click(screen.getByRole("button", { name: "Togli: Vini" }));
    expect(ultimo.regia.capitoli).toEqual({});
  });

  it("se era nascosta chiede conferma, anche quando adesso non tiene fuori niente", async () => {
    conOrfano(orfano());
    await userEvent.click(screen.getByRole("button", { name: "Togli: Vini" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("le sue offerte tornano sul sito per tutti, se ci sono ancora");
    expect(ultimo.regia.capitoli).toHaveProperty("g-vecchia");
  });

  it("se in un'altra area c'è ancora non si toglie e non si riassegna da qui", () => {
    const altrove = { presente: ["Lazio"], incerto: [] };
    conOrfano(orfano({ blocca: true }), altrove);
    expect(screen.getByText("Sezioni di altre aree")).toBeInTheDocument();
    expect(screen.getByText(/C'è solo nel volantino di Lazio/)).toBeInTheDocument();
    expect(screen.queryByText("Sezioni che non ritrovo")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Togli: Vini" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Vini: quale sezione è adesso")).not.toBeInTheDocument();
  });

  it("e se qui non cambia niente non se ne parla", () => {
    conOrfano(orfano(), { presente: ["Lazio"], incerto: [] });
    expect(screen.queryByText("Sezioni di altre aree")).not.toBeInTheDocument();
  });

  it("se non si sa se un'altra area ce l'ha lo dice prima di toglierla o di riassegnarla", async () => {
    conOrfano(orfano({ scelta: SOLO_IL_NOME }), { presente: [], incerto: ["Umbria"] });
    await userEvent.click(screen.getByRole("button", { name: "Togli: Vini" }));
    let domanda = await screen.findByRole("dialog");
    expect(domanda).toHaveTextContent(`Non so se "Vini" c'è ancora nel volantino di Umbria`);
    await userEvent.click(within(domanda).getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await userEvent.selectOptions(screen.getByLabelText("Vini: quale sezione è adesso"), "g-3");
    domanda = await screen.findByRole("dialog");
    expect(domanda).toHaveTextContent(`Non so se "Vini" c'è ancora nel volantino di Umbria`);
    expect(ultimo.regia.capitoli).toHaveProperty("g-vecchia");
    await userEvent.click(within(domanda).getByRole("button", { name: "Passa la scelta" }));
    await waitFor(() => expect(ultimo.regia.capitoli).toEqual({ "g-3": SOLO_IL_NOME }));
  });

  it("se blocca lo dice, e prima di toglierla avvisa che le offerte tornano sul sito", async () => {
    conOrfano(orfano({ blocca: true }));
    expect(screen.getByText(/finché non decidi, le loro offerte qui non le vede nessuno/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Togli: Vini" }));
    const domanda = await screen.findByRole("dialog");
    expect(domanda).toHaveTextContent("le sue offerte tornano sul sito per tutti");
    await userEvent.click(within(domanda).getByRole("button", { name: "Annulla" }));
    expect(ultimo.regia.capitoli).toHaveProperty("g-vecchia");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Togli: Vini" }));
    await userEvent.click(await screen.findByRole("button", { name: "Togli e mostra le offerte" }));
    await waitFor(() => expect(ultimo.regia.capitoli).toEqual({}));
  });
});

describe("le sezioni della GDO", () => {
  it("una nuova si apre da completare, vale per questa promozione e si può passare a tutte", async () => {
    apri();
    await userEvent.click(screen.getByRole("button", { name: "Testo" }));
    expect(screen.getByRole("status")).toHaveTextContent("Sezione aggiunta: completala qui.");
    expect(ultimo.regia.blocchi).toMatchObject([{ tipo: "testo", testo: "" }]);
    expect(screen.getAllByText(/^Da completare: /).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText(/^Testo/), { target: { value: "Domenica siamo aperti." } });
    expect(screen.queryByText(/^Da completare: /)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Tutte" }));
    expect(ultimo.regia.blocchi).toEqual([]);
    expect(ultimo.fissi.blocchi).toHaveLength(2);
    expect(screen.getByText(/Sta in ogni promozione, di tutte le insegne/)).toBeInTheDocument();
  });

  it("eliminarne una di tutte le promozioni lo dice prima", async () => {
    apri();
    // Il volantino da sfogliare c'è già: non si aggiunge due volte
    expect(screen.queryByRole("button", { name: "Volantino da sfogliare" })).not.toBeInTheDocument();
    await apriSezione("b-sfogliabile");
    await userEvent.click(screen.getByRole("button", { name: "Elimina" }));
    const domanda = await screen.findByRole("dialog");
    expect(domanda).toHaveTextContent("sparisce da tutte le promozioni, non solo da questa");
    await userEvent.click(within(domanda).getByRole("button", { name: "Elimina" }));
    await waitFor(() => expect(ultimo.fissi.blocchi).toEqual([]));
    expect(await screen.findByRole("button", { name: "Volantino da sfogliare" })).toBeInTheDocument();
  });
});
