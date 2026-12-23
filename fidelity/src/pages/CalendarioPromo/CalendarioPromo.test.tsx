// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scriviNellEditor } from "@/components/Base/EditorCompatto/perTest";
import type { KitCalendario, PeriodoCalendario, PromoCalendario } from "../../../lib/consultazione/calendarioPromo";
import type { NotaLineaDelTempo } from "../../../lib/note/note";

// Spec calendario-volantini: la linea del tempo continua delle promozioni della GDO in
// Visualizzazione, con la sola validità e le date in sola lettura; il dettaglio a lato con volantini,
// POP e note; posizione, zoom, filtri e ricorrenze nell'indirizzo. Spec note-linea-del-tempo: la
// fascia delle note sui giorni e le note della promozione.

const finti = vi.hoisted(() => ({
  permessi: [] as string[],
  /** Le promozioni sul server: ogni anno chiesto restituisce quelle che lo toccano. */
  promozioni: [] as PromoCalendario[],
  /** Al posto delle promozioni, un calendario che non arriva. */
  errore: null as Record<string, unknown> | null,
  /** Gli anni chiesti a ogni giro, come "2026+2027". */
  anni: [] as string[],
  /** Le risposte già date per gli stessi anni: come la query vera, gli stessi dati restano gli stessi oggetti. */
  risposte: new Map<string, unknown>(),
  noteGiorni: [] as NotaLineaDelTempo[],
  notePromo: [] as NotaLineaDelTempo[],
  richiesteNoteGiorni: [] as Array<{ anni: string; attive: boolean }>,
  crea: vi.fn(),
  utente: { tipo: "MARKETING", id_gdo: "gdo" } as { tipo: string; id_gdo: string | null },
}));

/** Gli anni chiesti, come "2026+2027". */
const { nomeAnni } = vi.hoisted(() => ({ nomeAnni: (anni: ReadonlyArray<PeriodoCalendario>) => anni.map(anno => anno.dal.slice(0, 4)).join("+") }));

vi.mock("@/components/SessionChecker", () => ({ default: (Componente: unknown) => Componente }));
vi.mock("@/context/PermissionContext", () => ({ usePermission: (codice: string) => finti.permessi.includes(codice) }));
vi.mock("@/context/UserContext", () => ({ useUser: () => ({ user: finti.utente }) }));
vi.mock("@/query/promoNelTempo", async () => {
  // Le righe di più anni si uniscono come nella query vera
  const { righeDiPiuAnni } = await import("../../../lib/pianificazione/righeDegliAnni");
  return {
    useCalendarioPromo: (anni: PeriodoCalendario[]) => {
      const chiave = nomeAnni(anni);
      finti.anni.push(chiave);
      if (finti.errore) return finti.errore;
      if (!finti.risposte.has(chiave)) {
        const promozioni = righeDiPiuAnni(
          anni.map(anno => finti.promozioni.filter(promo => promo.dal <= anno.al && promo.al >= anno.dal)),
          (a, b) => (a.dal < b.dal ? -1 : a.dal > b.dal ? 1 : 0)
        );
        const data = { dal: anni[0].dal, al: anni[anni.length - 1].al, promozioni };
        finti.risposte.set(chiave, { isPending: false, isError: false, isFetching: false, isPlaceholderData: false, data, refetch: vi.fn() });
      }
      return finti.risposte.get(chiave);
    },
  };
});
vi.mock("@/query/noteLineaDelTempo", () => {
  const mutazione = (mutateAsync: unknown) => ({ mutateAsync, isPending: false });
  return {
    useNoteDegliAnni: (anni: PeriodoCalendario[], attive: boolean) => {
      finti.richiesteNoteGiorni.push({ anni: nomeAnni(anni), attive });
      const negliAnni = (giorno: string) => anni.some(anno => giorno >= anno.dal && giorno <= anno.al);
      return { isPending: false, isError: false, data: attive ? { note: finti.noteGiorni.filter(nota => negliAnni(nota.giorno!)) } : undefined };
    },
    useNoteDeiGiorni: (periodo: PeriodoCalendario) => ({
      isPending: false,
      isError: false,
      data: { note: finti.noteGiorni.filter(nota => nota.giorno! >= periodo.dal && nota.giorno! <= periodo.al) },
    }),
    useNoteDellaPromo: (idPromo: string | null) => ({ isPending: false, isError: false, data: { note: finti.notePromo.filter(nota => nota.idPromo === idPromo) } }),
    useScritturaNote: () => ({ crea: mutazione(finti.crea), modifica: mutazione(vi.fn()), elimina: mutazione(vi.fn()) }),
  };
});

import CalendarioPromo from ".";

const kit = (id: string, tipo: "VOL" | "POP", canale: string, area: string): KitCalendario => ({
  id,
  tipo,
  nome: `${tipo === "VOL" ? "Volantino" : "Cartello"}, ${canale} ${area}`,
  canale: { id: `c-${canale}`, nome: canale },
  area: { id: `a-${area}`, nome: area },
});

const promo = (id: string, nome: string, dal: string, al: string, volantiniPubblicati: number, altro: Partial<PromoCalendario> = {}): PromoCalendario => ({
  id,
  nome,
  dal,
  al,
  idGdo: "gdo",
  nomeGdo: null,
  volantiniPubblicati,
  kit: [],
  ...altro,
});

const nota = (id: string, testo: string, altro: Partial<NotaLineaDelTempo> = {}): NotaLineaDelTempo => ({
  id,
  idGdo: "gdo",
  nomeGdo: null,
  idPromo: null,
  giorno: null,
  testo,
  autore: "Anna Rossi",
  creataIl: "2027-03-10T09:30:00.000Z",
  modificataIl: null,
  modificabile: false,
  eliminabile: false,
  ...altro,
});

const PROMOZIONI = [
  promo("p2611", "P2611 Pasqua", "2027-02-01", "2027-04-30", 2, {
    kit: [kit("k1", "VOL", "Superstore", "Toscana"), kit("k2", "VOL", "Conad", "Emilia"), kit("k3", "POP", "Superstore", "Toscana")],
  }),
  promo("p2610", "P2610 Primavera", "2027-03-01", "2027-03-14", 1, { kit: [kit("k4", "VOL", "Conad", "Emilia")] }),
  promo("p2614", "P2614 Pianificata", "2027-04-10", "2027-04-24", 0),
];

const conPromozioni = (promozioni: PromoCalendario[]) => {
  finti.promozioni = promozioni;
  finti.errore = null;
  finti.risposte = new Map();
};

function Posizione() {
  const posizione = useLocation();
  return <p data-testid="posizione">{`${posizione.pathname}${posizione.search}`}</p>;
}

/** L'indirizzo della pagina, per vedere che posizione, zoom e filtri ci restano. */
function Indirizzo() {
  const posizione = useLocation();
  return <p data-testid="indirizzo">{posizione.search}</p>;
}

const apri = (indirizzo = "/calendario-promo") =>
  render(
    <MemoryRouter initialEntries={[indirizzo]}>
      <Routes>
        <Route
          path="/calendario-promo"
          element={
            <>
              <CalendarioPromo />
              <Indirizzo />
            </>
          }
        />
        <Route path="*" element={<Posizione />} />
      </Routes>
    </MemoryRouter>
  );

const nomiRighe = () => [...document.querySelectorAll("[data-riga]")].map(riga => riga.getAttribute("data-riga"));
const fase = (idRiga: string) => document.querySelector(`[data-riga="${idRiga}"] [data-fase]`);
const nome = (testo: string) => screen.getByRole("button", { name: new RegExp(`^${testo}`) });
const traccia = () => screen.getByRole("group", { name: /^Calendario delle promozioni: frecce per scorrere/ });
/** L'elenco che scorre in verticale, con l'intestazione fissa in alto. */
const elenco = () => traccia().closest(".overflow-y-auto") as HTMLElement;
const ALTEZZA_RIGA = 60;
/** jsdom non impagina: ogni riga è alta 60 pixel, una sotto l'altra, e l'elenco ne mostra `altezzaElenco`. */
const impagina = (altezzaElenco = 0) => {
  const posizione = (elemento: HTMLElement) => [...document.querySelectorAll("[data-riga]")].indexOf(elemento) * ALTEZZA_RIGA;
  vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
    return this.dataset.riga ? posizione(this) : 0;
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.dataset.riga ? ALTEZZA_RIGA : 0;
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return this.classList.contains("overflow-y-auto") ? altezzaElenco : 0;
  });
};
/** Un tocco del puntatore (giù e su nello stesso punto). */
const tocca = (elemento: Element, clientX: number) => {
  fireEvent.pointerDown(elemento, { button: 0, clientX, pointerId: 1 });
  fireEvent.pointerUp(elemento, { button: 0, clientX, pointerId: 1 });
};

describe("Calendario promo", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 2, 15, 10, 0));
    // jsdom non misura: la traccia dei giorni è larga 960 pixel e parte da 0
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 960, bottom: 40, width: 960, height: 40, toJSON: () => ({}) } as DOMRect);
    // Con "riduci movimento" la linea del tempo arriva subito, senza animazioni né lanci
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn() }));
    finti.permessi = ["volantini.visualizza"];
    finti.anni = [];
    finti.noteGiorni = [];
    finti.notePromo = [];
    finti.richiesteNoteGiorni = [];
    finti.crea = vi.fn().mockResolvedValue({});
    finti.utente = { tipo: "MARKETING", id_gdo: "gdo" };
    conPromozioni(PROMOZIONI);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("si apre su oggi alla scala Mesi, carica gli anni toccati dal visibile, una riga per promozione", () => {
    apri();

    // Dal 21 febbraio all'8 giugno 2027: solo il 2027
    expect(finti.anni.at(-1)).toBe("2027");
    expect(screen.getByRole("radio", { name: "Mesi" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Settimane" })).toHaveAttribute("aria-checked", "false");
    expect(document.querySelector('[data-oggi="2027-03-15"]')).not.toBeNull();
    expect(document.querySelector('[data-settimana="11"]')).toHaveAttribute("title", "S11 15-21 mar");
    expect(screen.getByRole("heading", { name: "Calendario promo" })).toBeInTheDocument();
    expect(nomiRighe()).toEqual(["p2611", "p2610", "p2614"]);
  });

  it("mostra solo la validità: piena con volantini pubblicati, grigia senza, e le date non si trascinano", () => {
    apri();

    expect(fase("p2610")).toHaveAttribute("data-fase", "validita");
    expect(fase("p2614")).toHaveAttribute("data-fase", "validita-neutra");
    expect(document.querySelector("[data-punto]")).toBeNull();
    expect(document.querySelector("[data-maniglia]")).toBeNull();
    expect(screen.getByRole("list", { name: "Legenda" })).toHaveTextContent("Valida, volantini non ancora pubblicati");
    expect(screen.getByText("1 mar - 14 mar 2027, 1 volantino pubblicato")).toBeInTheDocument();
    expect(screen.getByText("10 apr - 24 apr 2027, Volantini non ancora pubblicati")).toBeInTheDocument();
  });

  it("segna le ricorrenze; l'interruttore le toglie e lo scrive nell'indirizzo", () => {
    apri();

    expect(document.querySelector('[data-ricorrenza="2027-03-28"]')).toHaveTextContent("Pasqua");
    fireEvent.click(screen.getByRole("checkbox", { name: "Ricorrenze" }));

    expect(document.querySelector("[data-ricorrenza]")).toBeNull();
    expect(screen.getByTestId("indirizzo")).toHaveTextContent("ricorrenze=no");
  });

  it("da tastiera scorre nel tempo e carica anche l'anno prima appena la vista ci entra; Oggi e Home tornano a oggi", () => {
    apri();

    // Tre passi indietro: dal 12 gennaio al 29 aprile 2027, sempre e solo il 2027
    for (let passo = 0; passo < 3; passo += 1) fireEvent.keyDown(traccia(), { key: "ArrowLeft" });
    expect(new Set(finti.anni)).toEqual(new Set(["2027"]));
    // Il quarto: dal 30 dicembre 2026 al 16 aprile 2027, il 2026 e il 2027
    fireEvent.keyDown(traccia(), { key: "ArrowLeft" });
    expect(finti.anni.at(-1)).toBe("2026+2027");
    expect(nomiRighe()).toEqual(["p2611", "p2610", "p2614"]);

    fireEvent.click(screen.getByRole("button", { name: "Oggi" }));
    expect(finti.anni.at(-1)).toBe("2027");

    fireEvent.keyDown(traccia(), { key: "ArrowLeft" });
    fireEvent.keyDown(traccia(), { key: "Home" });
    expect(document.querySelector('[data-oggi="2027-03-15"]')).not.toBeNull();
  });

  it("i livelli di zoom cambiano scala e la scrivono nell'indirizzo poco dopo", async () => {
    apri();

    fireEvent.click(screen.getByRole("radio", { name: "Settimane" }));
    expect(screen.getByRole("radio", { name: "Settimane" })).toHaveAttribute("aria-checked", "true");
    expect(document.querySelector("[data-giorno]")).not.toBeNull();
    await waitFor(() => expect(screen.getByTestId("indirizzo")).toHaveTextContent("zoom=26"));
    expect(screen.getByTestId("indirizzo")).toHaveTextContent(/inizio=2027-0\d-\d\d/);

    fireEvent.click(screen.getByRole("radio", { name: "Trimestri" }));
    expect(screen.getByRole("radio", { name: "Trimestri" })).toHaveAttribute("aria-checked", "true");
    expect(document.querySelector("[data-giorno]")).toBeNull();
  });

  it("la rotella su e giù scorre le righe e lascia il tempo; Shift e rotella o lo scorrimento orizzontale scorrono nel tempo; Ctrl e rotella ingrandiscono", () => {
    apri();
    const contenitore = traccia().closest(".overflow-y-auto")!;
    const mesi = () => screen.getByRole("radio", { name: "Mesi" });

    const riquadro = () => screen.getByRole("slider", { name: /^Parte visibile della linea del tempo/ });

    expect(fireEvent.wheel(contenitore, { deltaY: 400, clientX: 400 })).toBe(true);
    expect(riquadro()).toHaveAttribute("aria-valuetext", "21 feb - 8 giu 2027");

    // 4 giri da 120 pixel indietro: 53 giorni, nel 2026, che non ha promozioni: le righe restano quelle
    for (let giro = 0; giro < 4; giro += 1) expect(fireEvent.wheel(contenitore, { deltaY: -120, shiftKey: true, clientX: 400 })).toBe(false);
    expect(riquadro()).toHaveAttribute("aria-valuetext", "30 dic 2026 - 16 apr 2027");
    expect(finti.anni.at(-1)).toBe("2026+2027");
    expect(nomiRighe()).toEqual(["p2611", "p2610", "p2614"]);
    expect(fireEvent.wheel(contenitore, { deltaX: 480, deltaY: 10, clientX: 400 })).toBe(false);
    expect(riquadro()).toHaveAttribute("aria-valuetext", "21 feb - 8 giu 2027");
    expect(finti.anni.at(-1)).toBe("2027");

    expect(fireEvent.wheel(contenitore, { deltaY: -300, ctrlKey: true, clientX: 400 })).toBe(false);
    expect(mesi()).toHaveAttribute("aria-checked", "false");
    expect(document.querySelector("[data-giorno]")).not.toBeNull();
  });

  it("il navigatore mostra l'anno e la parte visibile; il riquadro si sposta da tastiera e trascinandolo, e le frecce cambiano anno", () => {
    apri();
    const riquadro = screen.getByRole("slider", { name: "Parte visibile della linea del tempo, nel 2027" });
    expect(riquadro).toHaveAttribute("aria-valuetext", "21 feb - 8 giu 2027");

    fireEvent.keyDown(riquadro, { key: "PageDown" });
    expect(riquadro).toHaveAttribute("aria-valuetext", "23 mar - 8 lug 2027");
    fireEvent.keyDown(riquadro, { key: "Home" });
    expect(riquadro).toHaveAttribute("aria-valuetext", "21 feb - 8 giu 2027");

    fireEvent.click(screen.getByRole("button", { name: "Anno successivo" }));
    expect(finti.anni.at(-1)).toBe("2028");
    expect(screen.getByRole("slider", { name: /nel 2028$/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Anno precedente" }));
    expect(finti.anni.at(-1)).toBe("2027");

    // La striscia è larga 960 pixel per i 365 giorni del 2027: 96 pixel sono 36,5 giorni
    fireEvent.pointerDown(riquadro, { button: 0, clientX: 100, pointerId: 2 });
    fireEvent.pointerMove(riquadro, { clientX: 196, pointerId: 2 });
    fireEvent.pointerUp(riquadro, { clientX: 196, pointerId: 2 });
    expect(screen.getByRole("slider", { name: /nel 2027$/ })).toHaveAttribute("aria-valuetext", "30 mar - 14 lug 2027");
  });

  it("legge posizione e zoom dall'indirizzo, anche nella forma di prima con dal e vista", () => {
    const { unmount } = apri("/calendario-promo?inizio=2027-06-01&zoom=26");
    expect(finti.anni.at(-1)).toBe("2027");
    expect(screen.getByRole("slider", { name: /nel 2027$/ })).toHaveAttribute("aria-valuetext", "1 giu - 7 lug 2027");
    expect(screen.getByRole("radio", { name: "Settimane" })).toHaveAttribute("aria-checked", "true");
    unmount();

    apri("/calendario-promo?vista=settimane&dal=2027-06-07&al=2027-07-18");
    expect(finti.anni.at(-1)).toBe("2027");
    expect(screen.getByRole("slider", { name: /nel 2027$/ })).toHaveAttribute("aria-valuetext", expect.stringMatching(/^7 giu - /));
    expect(screen.getByRole("radio", { name: "Settimane" })).toHaveAttribute("aria-checked", "true");
  });

  it("filtra per canale, area, tipo e nome sui kit della promozione, e lo tiene nell'indirizzo", () => {
    apri();

    fireEvent.change(screen.getByRole("combobox", { name: "Canale" }), { target: { value: "c-Superstore" } });
    expect(nomiRighe()).toEqual(["p2611"]);
    expect(screen.getByTestId("indirizzo")).toHaveTextContent("canale=c-Superstore");
    expect(screen.getByRole("heading", { name: /Promozioni 1 di 3/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Azzera filtri/ }));
    expect(nomiRighe()).toHaveLength(3);

    fireEvent.change(screen.getByRole("searchbox", { name: "Cerca una promozione" }), { target: { value: "primav" } });
    expect(nomiRighe()).toEqual(["p2610"]);

    fireEvent.change(screen.getByRole("searchbox", { name: "Cerca una promozione" }), { target: { value: "" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Tipo di materiale" }), { target: { value: "POP" } });
    expect(nomiRighe()).toEqual(["p2611"]);
  });

  it("il nome apre il dettaglio a lato con i materiali: con materiali.visualizza un volantino apre canale e area, un POP no", () => {
    finti.permessi = ["volantini.visualizza", "materiali.visualizza"];
    apri();

    fireEvent.click(nome("P2611 Pasqua"));
    expect(nome("P2611 Pasqua")).toHaveAttribute("aria-expanded", "true");
    const dettaglio = screen.getByRole("complementary", { name: "Dettaglio: P2611 Pasqua" });
    expect(nome("P2611 Pasqua")).toHaveAttribute("aria-controls", dettaglio.id);
    expect(within(dettaglio).getByRole("heading", { name: "P2611 Pasqua" })).toHaveFocus();
    const materiali = within(dettaglio).getByRole("list", { name: "Materiali pubblicati di P2611 Pasqua" });
    expect(within(materiali).getAllByRole("listitem")).toHaveLength(3);
    expect(within(materiali).queryByRole("link", { name: /Cartello/ })).toBeNull();

    fireEvent.click(within(materiali).getByRole("link", { name: /Volantino, Superstore Toscana/ }));
    expect(screen.getByTestId("posizione")).toHaveTextContent("/volantini/promozioni/p2611?canale=c-Superstore&area=a-Toscana");
  });

  it("dal dettaglio si apre la consultazione della promozione, solo se ha volantini pubblicati", () => {
    finti.permessi = ["volantini.visualizza", "materiali.visualizza"];
    apri();

    fireEvent.click(nome("P2614 Pianificata"));
    expect(screen.queryByRole("link", { name: "Apri il dettaglio della promozione" })).toBeNull();
    expect(screen.getByText("Nessun materiale pubblicato.")).toBeInTheDocument();

    fireEvent.click(nome("P2611 Pasqua"));
    fireEvent.click(screen.getByRole("link", { name: "Apri il dettaglio della promozione" }));
    expect(screen.getByTestId("posizione")).toHaveTextContent("/volantini/promozioni/p2611");
  });

  it("senza materiali.visualizza niente porta altrove, ma il dettaglio mostra i materiali", () => {
    apri();

    fireEvent.click(nome("P2610 Primavera"));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByRole("list", { name: "Materiali pubblicati di P2610 Primavera" })).toHaveTextContent("Volantino, Conad Emilia");
  });

  it("con un filtro il dettaglio mostra solo i kit che lo rispettano", () => {
    apri("/calendario-promo?area=a-Toscana");

    fireEvent.click(nome("P2611 Pasqua"));
    const materiali = screen.getByRole("list", { name: "Materiali pubblicati di P2611 Pasqua" });
    expect(within(materiali).getAllByRole("listitem").map(voce => voce.textContent)).toEqual(["VOLVolantino, Superstore Toscana", "POPCartello, Superstore Toscana"]);
  });

  it("il dettaglio si chiude con la X, con Esc e scegliendo di nuovo lo stesso nome; il fuoco torna al nome", () => {
    apri();

    const pasqua = nome("P2611 Pasqua");
    pasqua.focus();
    fireEvent.click(pasqua);
    fireEvent.click(screen.getByRole("button", { name: "Chiudi il dettaglio" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(pasqua).toHaveFocus();

    fireEvent.click(pasqua);
    fireEvent.keyDown(screen.getByRole("complementary"), { key: "Escape" });
    expect(screen.queryByRole("complementary")).toBeNull();

    fireEvent.click(pasqua);
    fireEvent.click(pasqua);
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(pasqua).toHaveAttribute("aria-expanded", "false");
  });

  it("un tocco sulla barra apre il dettaglio; trascinarla scorre nel tempo e non lo apre", () => {
    apri();

    const barra = fase("p2610")!;
    tocca(barra, 120);
    expect(screen.getByRole("complementary", { name: "Dettaglio: P2610 Primavera" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi il dettaglio" }));

    fireEvent.pointerDown(barra, { button: 0, clientX: 120, pointerId: 1 });
    fireEvent.pointerMove(barra, { clientX: 900, pointerId: 1 });
    fireEvent.pointerUp(barra, { clientX: 900, pointerId: 1 });
    expect(screen.queryByRole("complementary")).toBeNull();
    // 780 pixel verso destra portano indietro di 86 giorni e due terzi
    expect(screen.getByRole("slider", { name: /^Parte visibile/ })).toHaveAttribute("aria-valuetext", "27 nov 2026 - 13 mar 2027");
  });

  it("la tastiera passa da un nome all'altro", () => {
    apri();

    const pasqua = nome("P2611 Pasqua");
    pasqua.focus();
    fireEvent.keyDown(pasqua, { key: "ArrowDown" });
    expect(nome("P2610 Primavera")).toHaveFocus();
    fireEvent.keyDown(nome("P2610 Primavera"), { key: "ArrowUp" });
    expect(pasqua).toHaveFocus();
  });

  it("con più GDO mostra il nome della GDO sotto quello della promozione e accanto a canali e aree", () => {
    conPromozioni([
      promo("a", "P2610 Conad", "2027-03-01", "2027-03-14", 1, { idGdo: "conad", nomeGdo: "Conad", kit: [kit("k1", "VOL", "Superstore", "Toscana")] }),
      promo("b", "P2611 Coop", "2027-03-01", "2027-03-14", 0, { idGdo: "coop", nomeGdo: "Coop" }),
    ]);
    apri();

    expect(screen.getByText("Coop, 1 mar - 14 mar 2027, Volantini non ancora pubblicati")).toBeInTheDocument();
    expect(within(screen.getByRole("combobox", { name: "Canale" })).getByRole("option", { name: "Superstore (Conad)" })).toBeInTheDocument();
  });

  it("senza promozioni negli anni in vista lo dice e la linea del tempo resta; con filtri che non lasciano niente lo dice in un altro modo", () => {
    conPromozioni([]);
    let { unmount } = apri();
    expect(screen.getByText("Nessuna promozione nel 2027")).toBeInTheDocument();
    expect(document.querySelector("[data-riga]")).toBeNull();
    expect(traccia()).toBeInTheDocument();
    unmount();

    // L'11 dicembre la vista tocca due anni: li nomina entrambi
    vi.setSystemTime(new Date(2026, 11, 11, 10, 0));
    ({ unmount } = apri());
    expect(screen.getByText("Nessuna promozione nel 2026 e nel 2027")).toBeInTheDocument();
    unmount();

    conPromozioni(PROMOZIONI);
    apri("/calendario-promo?cerca=natale");
    expect(screen.getByText("Nessuna promozione con questi filtri")).toBeInTheDocument();
  });

  it("se il calendario non arriva mostra l'errore con il pulsante per riprovare", () => {
    const refetch = vi.fn();
    finti.errore = { isPending: false, isError: true, isFetching: false, error: new Error("Servizio non raggiungibile"), refetch };
    apri();

    expect(screen.getByText("Servizio non raggiungibile")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Riprova/ }));
    expect(refetch).toHaveBeenCalled();
  });

  describe("righe degli anni in vista", () => {
    const DEL_2026 = [
      promo("q1", "P2601 Gennaio", "2026-01-04", "2026-01-17", 1),
      promo("q2", "P2605 Febbraio", "2026-02-01", "2026-02-14", 1),
      promo("q3", "P2610 Marzo", "2026-03-01", "2026-03-14", 1),
      promo("q4", "P2650 Natale", "2026-12-01", "2026-12-24", 1),
    ];
    /** Lascia girare i timer veri, per vedere che l'elenco non si muove. */
    const aspetta = (millisecondi: number) => act(() => new Promise<void>(risolvi => setTimeout(risolvi, millisecondi)));

    it("scorrendo nel tempo le righe restano quelle dell'anno, nello stesso ordine; una fuori vista si attenua e la sua data porta la barra in vista", () => {
      apri();
      expect(nomiRighe()).toEqual(["p2611", "p2610", "p2614"]);

      // Due passi avanti: dal 20 marzo al 5 luglio, Primavera (1-14 marzo) esce dalla vista ma resta al suo posto
      fireEvent.keyDown(traccia(), { key: "ArrowRight" });
      fireEvent.keyDown(traccia(), { key: "ArrowRight" });
      expect(nomiRighe()).toEqual(["p2611", "p2610", "p2614"]);
      expect(new Set(finti.anni)).toEqual(new Set(["2027"]));
      const primavera = document.querySelector('[data-riga="p2610"]')!;
      expect(primavera).toHaveAttribute("data-fuori-vista");
      expect(document.querySelector('[data-riga="p2611"]')).not.toHaveAttribute("data-fuori-vista");

      const portaInVista = primavera.querySelector('[data-comando="porta-in-vista"]')!;
      expect(portaInVista).toHaveTextContent("Valida fino al 14 mar 2027");
      // Il comando non fa partire un gesto: non apre il dettaglio e non scorre
      tocca(portaInVista, 40);
      fireEvent.click(portaInVista);
      expect(screen.queryByRole("complementary")).toBeNull();
      expect(primavera).not.toHaveAttribute("data-fuori-vista");
      expect(screen.getByRole("slider", { name: /^Parte visibile/ })).toHaveAttribute("aria-valuetext", "13 gen - 30 apr 2027");
    });

    it("aperta l'11 dicembre mostra le promozioni del 2026 e del 2027 insieme, senza giorni ombreggiati, e l'elenco va sulla prima in vista", async () => {
      vi.setSystemTime(new Date(2026, 11, 11, 10, 0));
      conPromozioni([...DEL_2026, ...PROMOZIONI]);
      impagina();
      apri();

      // Dal 19 novembre 2026 al 6 marzo 2027: Natale 2026, Pasqua e Primavera 2027 sono in vista
      expect(finti.anni.at(-1)).toBe("2026+2027");
      expect(nomiRighe()).toEqual(["q1", "q2", "q3", "q4", "p2611", "p2610", "p2614"]);
      expect(document.querySelector('[data-oggi="2026-12-11"]')).not.toBeNull();
      expect(document.querySelector('[data-riga="q4"]')).not.toHaveAttribute("data-fuori-vista");
      expect(document.querySelector('[data-riga="p2611"]')).not.toHaveAttribute("data-fuori-vista");
      expect(document.querySelector("[data-fuori-anno]")).toBeNull();
      expect(screen.queryByRole("button", { name: /^Vai al \d{4}$/ })).toBeNull();
      await waitFor(() => expect(elenco().scrollTop).toBe(3 * ALTEZZA_RIGA));
    });

    it("entrando nell'anno prima le sue righe arrivano sopra e l'elenco va sulla prima in vista; lasciato l'anno dopo, le sue righe escono", async () => {
      conPromozioni([...DEL_2026, ...PROMOZIONI]);
      impagina();
      apri();
      expect(nomiRighe()).toEqual(["p2611", "p2610", "p2614"]);

      // Nove passi indietro: dal 24 ottobre 2026 all'8 febbraio 2027, Natale 2026 è la prima in vista
      for (let passo = 0; passo < 9; passo += 1) fireEvent.keyDown(traccia(), { key: "ArrowLeft" });
      expect(finti.anni.at(-1)).toBe("2026+2027");
      expect(nomiRighe()).toEqual(["q1", "q2", "q3", "q4", "p2611", "p2610", "p2614"]);
      await waitFor(() => expect(elenco().scrollTop).toBe(3 * ALTEZZA_RIGA));

      // Altri tre: dal 14 settembre al 30 dicembre 2026, il 2027 esce dalla vista e le sue righe dal fondo
      for (let passo = 0; passo < 3; passo += 1) fireEvent.keyDown(traccia(), { key: "ArrowLeft" });
      expect(finti.anni.at(-1)).toBe("2026");
      expect(nomiRighe()).toEqual(["q1", "q2", "q3", "q4"]);

      // Oggi torna al solo 2027: le righe del 2026 escono dalla cima e l'elenco va su Pasqua
      fireEvent.click(screen.getByRole("button", { name: "Oggi" }));
      expect(finti.anni.at(-1)).toBe("2027");
      expect(nomiRighe()).toEqual(["p2611", "p2610", "p2614"]);
      await waitFor(() => expect(elenco().scrollTop).toBe(0));
    });

    it("entrando nell'anno dopo le sue righe si aggiungono in fondo e l'elenco resta dov'è; lasciato l'anno prima, le sue righe escono dalla cima e l'elenco va sulla prima in vista", async () => {
      conPromozioni([
        promo("e0", "P2701 Gennaio", "2027-01-04", "2027-01-17", 1),
        promo("a1", "P2730 Settembre", "2027-09-06", "2027-09-19", 1),
        promo("a2", "P2735 Ottobre", "2027-10-04", "2027-10-17", 1),
        promo("a3", "P2750 Natale", "2027-12-01", "2027-12-24", 1),
        promo("n1", "P2801 Gennaio", "2028-01-03", "2028-01-16", 1),
        promo("n2", "P2805 Febbraio", "2028-02-01", "2028-02-14", 1),
      ]);
      impagina(120);
      apri("/calendario-promo?inizio=2027-09-01");

      // Dal 1° settembre al 16 dicembre 2027: l'elenco va su Settembre, la prima in vista
      expect(finti.anni.at(-1)).toBe("2027");
      expect(nomiRighe()).toEqual(["e0", "a1", "a2", "a3"]);
      await waitFor(() => expect(elenco().scrollTop).toBe(ALTEZZA_RIGA));

      // Due passi avanti: dal 27 settembre 2027 al 12 gennaio 2028, Gennaio 2028 si aggiunge in fondo
      fireEvent.keyDown(traccia(), { key: "ArrowRight" });
      fireEvent.keyDown(traccia(), { key: "ArrowRight" });
      expect(finti.anni.at(-1)).toBe("2027+2028");
      expect(nomiRighe()).toEqual(["e0", "a1", "a2", "a3", "n1", "n2"]);
      await aspetta(300);
      expect(elenco().scrollTop).toBe(ALTEZZA_RIGA);

      // Altri otto: dal 12 gennaio al 27 aprile 2028, il 2027 esce dalla vista e le sue righe dalla cima
      for (let passo = 0; passo < 8; passo += 1) fireEvent.keyDown(traccia(), { key: "ArrowRight" });
      expect(finti.anni.at(-1)).toBe("2028");
      expect(nomiRighe()).toEqual(["n1", "n2"]);
      await waitFor(() => expect(elenco().scrollTop).toBe(0));
    });

    it("scorrendo nel tempo l'elenco non si muove da solo; senza promozioni in vista nell'elenco visibile, Promozioni in vista ce lo porta, e Oggi anche", async () => {
      conPromozioni([
        promo("g1", "P2701 Gennaio", "2027-01-04", "2027-01-17", 1),
        promo("g2", "P2702 Gennaio bis", "2027-01-18", "2027-01-31", 1),
        promo("f1", "P2705 Febbraio", "2027-02-01", "2027-02-14", 1),
        promo("m1", "P2710 Primavera", "2027-03-01", "2027-03-14", 1),
        promo("l1", "P2720 Estate", "2027-07-01", "2027-07-14", 1),
        promo("l2", "P2721 Estate bis", "2027-07-15", "2027-07-31", 1),
      ]);
      impagina(200);
      apri();

      // All'apertura (dal 21 febbraio all'8 giugno) l'elenco va su Primavera, la prima in vista
      await waitFor(() => expect(elenco().scrollTop).toBe(3 * ALTEZZA_RIGA));
      expect(screen.queryByRole("button", { name: "Promozioni in vista" })).toBeNull();

      // Dal 2 aprile al 18 luglio: le due Estate sono in vista e già nell'elenco visibile, che resta dov'è
      for (let passo = 0; passo < 3; passo += 1) fireEvent.keyDown(traccia(), { key: "ArrowRight" });
      expect(elenco().scrollTop).toBe(3 * ALTEZZA_RIGA);
      expect(screen.queryByRole("button", { name: "Promozioni in vista" })).toBeNull();

      // In cima all'elenco ci sono solo promozioni fuori vista
      elenco().scrollTop = 0;
      fireEvent.scroll(elenco());
      const inVista = screen.getByRole("button", { name: "Promozioni in vista" });
      expect(inVista).toHaveAttribute("data-in-vista", "giu");
      fireEvent.click(inVista);
      expect(elenco().scrollTop).toBe(4 * ALTEZZA_RIGA);
      fireEvent.scroll(elenco());
      expect(screen.queryByRole("button", { name: "Promozioni in vista" })).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Oggi" }));
      await waitFor(() => expect(elenco().scrollTop).toBe(3 * ALTEZZA_RIGA));
    });
  });

  describe("note", () => {
    it("la fascia delle note conta le note di ogni giorno caricato; un tocco sul giorno apre a lato promozioni e note del giorno", () => {
      finti.noteGiorni = [nota("n1", "Riunione con il buyer", { giorno: "2027-03-20" }), nota("n2", "Consegna anticipata", { giorno: "2027-03-20" })];
      apri();

      expect(finti.richiesteNoteGiorni.at(-1)).toEqual({ anni: "2027", attive: true });
      expect(document.querySelector('[data-nota-giorno="2027-03-20"]')).toHaveTextContent("2");

      // Il 20 marzo cade a 237 pixel dall'inizio della traccia (9 pixel al giorno)
      tocca(document.querySelector("[data-fascia-note]")!, 241);
      const giorno = screen.getByRole("complementary", { name: "Dettaglio: 20 mar 2027" });
      const promozioni = within(giorno).getByRole("region", { name: "Promozioni del giorno" });
      expect(within(promozioni).getAllByRole("button").map(pulsante => pulsante.textContent)).toEqual(["P2611 PasquaValida"]);
      const note = within(giorno).getByRole("region", { name: "Note del giorno" });
      expect(within(note).getByText("Riunione con il buyer")).toBeInTheDocument();
      expect(within(note).getByText("Consegna anticipata")).toBeInTheDocument();

      fireEvent.click(within(promozioni).getByRole("button", { name: /P2611 Pasqua/ }));
      expect(screen.getByRole("complementary", { name: "Dettaglio: P2611 Pasqua" })).toBeInTheDocument();
    });

    it("l'interruttore Note nasconde la fascia, smette di chiedere le note e lo scrive nell'indirizzo", () => {
      finti.noteGiorni = [nota("n1", "Riunione con il buyer", { giorno: "2027-03-20" })];
      apri();

      fireEvent.click(screen.getByRole("checkbox", { name: "Note" }));
      expect(document.querySelector("[data-fascia-note]")).toBeNull();
      expect(finti.richiesteNoteGiorni.at(-1)?.attive).toBe(false);
      expect(screen.getByTestId("indirizzo")).toHaveTextContent("note=no");
    });

    it("il dettaglio della promozione mostra le sue note e ne aggiunge una; il testo vuoto non parte", async () => {
      finti.notePromo = [nota("n3", "Controllare i prezzi", { idPromo: "p2611", autore: "Luca Bianchi" })];
      apri();

      fireEvent.click(nome("P2611 Pasqua"));
      const note = screen.getByRole("region", { name: "Note della promozione" });
      expect(within(note).getByText("Controllare i prezzi")).toBeInTheDocument();
      expect(within(note).getByText(/Luca Bianchi/)).toBeInTheDocument();
      expect(within(note).queryByRole("button", { name: "Modifica la nota" })).toBeNull();
      expect(within(note).queryByRole("button", { name: "Elimina la nota" })).toBeNull();

      fireEvent.click(within(note).getByRole("button", { name: "Aggiungi nota" }));
      expect(within(note).getByRole("alert")).toHaveTextContent("Scrivi il testo della nota.");
      expect(finti.crea).not.toHaveBeenCalled();

      const area = await within(note).findByRole("textbox", { name: "Nuova nota sulla promozione" });
      await scriviNellEditor(area, "  Volantino da rivedere  ");
      await act(async () => {
        fireEvent.click(within(note).getByRole("button", { name: "Aggiungi nota" }));
      });
      expect(finti.crea).toHaveBeenCalledWith({ idPromo: "p2611", testo: "Volantino da rivedere" });
      await waitFor(() => expect(area).toHaveTextContent(""));
    });

    it("il Superadmin senza GDO legge le note del giorno ma non ne scrive", () => {
      finti.utente = { tipo: "Superadmin", id_gdo: null };
      finti.noteGiorni = [nota("n1", "Riunione con il buyer", { giorno: "2027-03-20", nomeGdo: "Conad" })];
      apri();

      tocca(document.querySelector("[data-fascia-note]")!, 241);
      const note = screen.getByRole("region", { name: "Note del giorno" });
      expect(within(note).getByText(/Anna Rossi.*Conad/)).toBeInTheDocument();
      expect(within(note).queryByRole("textbox")).toBeNull();
      expect(within(note).getByText(/per scriverne una scegli prima la GDO/)).toBeInTheDocument();
    });
  });
});
