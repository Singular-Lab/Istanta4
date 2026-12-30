// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MenaboLayoutDivisioneSalvata, MenaboLayoutSalvato, MenaboRisultatoCanale } from "../../../lib/types";
import MenaboCanvas, { DRAG_TYPE_SIDEBAR } from "./MenaboCanvas";

// Spostamento di un gruppo già collocato su un'altra pagina (spec menabo-promo, proposta SGP-AD963AF93FE5).

vi.mock("../../context/UserContext", () => ({ useUser: () => ({ user: { id: 1 } }) }));

const DIVISIONE = "ufi";

const canale: MenaboRisultatoCanale = {
    id: DIVISIONE,
    label: "UFI",
    campi_filtro: [],
    campi_anteprima: [],
    raggruppamento: [],
};

/** Una porzione salvata: `da` è il numero della prima referenza del gruppo su quella pagina. */
function porzione(groupId: string, quante: number, extra: { da?: number; unioneId?: string } = {}) {
    const numeri = Array.from({ length: quante }, (_, i) => (extra.da ?? 1) + i);
    return {
        id: groupId,
        groupId,
        sourceKey: groupId,
        label: groupId,
        colorIdx: 0,
        recordKeys: numeri.map(n => `${groupId}-${n}`),
        records: numeri.map((n): Record<string, string> => ({ "Referenza.Codice": `${groupId}-${n}` })),
        recordCount: quante,
        ...(extra.unioneId ? { unioneId: extra.unioneId } : {}),
    };
}

/** Menabò salvato di 8 pagine: `pagine` ha per chiave il numero di pagina, da 1. */
function layout(pagine: Record<number, ReturnType<typeof porzione>[]>, etichette: Record<number, string> = {}): MenaboLayoutSalvato {
    return {
        schemaVersion: 1,
        idPromo: "P1",
        tipoDivisione: "canale",
        updatedAt: "2026-12-24T08:00:00.000Z",
        divisioni: {
            [DIVISIONE]: {
                divisionId: DIVISIONE,
                divisionLabel: "UFI",
                pageCount: 8,
                updatedAt: "2026-12-24T08:00:00.000Z",
                pages: Array.from({ length: 8 }, (_, pageIndex) => ({
                    pageIndex,
                    pageNumber: pageIndex + 1,
                    referenzePerPagina: 12,
                    groups: pagine[pageIndex + 1] ?? [],
                    ...(etichette[pageIndex + 1]
                        ? { label: { text: etichette[pageIndex + 1], colorIdx: 0, source: "manuale" as const } }
                        : {}),
                })),
            },
        },
    };
}

function apri(savedLayout: MenaboLayoutSalvato, props: { spostaOltreMassimo?: boolean } = {}) {
    const onSaveLayout = vi.fn<(divisione: MenaboLayoutDivisioneSalvata) => void>();
    const onCanvasItemsRemoved = vi.fn();
    render(
        <MenaboCanvas
            idPromo="P1"
            canaleSelezionato={canale}
            savedLayout={savedLayout}
            onSaveLayout={onSaveLayout}
            onCanvasItemsRemoved={onCanvasItemsRemoved}
            {...props}
        />,
    );
    return { onSaveLayout, onCanvasItemsRemoved };
}

const pagina = (numero: number) => document.querySelector<HTMLElement>(`[data-pagina="${numero}"]`)!;
const gruppoInPagina = (numero: number, groupId: string) =>
    pagina(numero).querySelector<HTMLElement>(`[data-gruppo="${groupId}"]`);

/** Gruppi e numero di referenze della pagina, nell'ordine in cui compaiono. */
const contenuto = (numero: number) =>
    Array.from(pagina(numero).querySelectorAll<HTMLElement>("[data-gruppo]")).map(scheda => [
        scheda.dataset.gruppo,
        Number(/(\d+) referenz[ae]/.exec(scheda.textContent ?? "")?.[1]),
    ]);

/** Inizia a trascinare il gruppo e lo porta sopra la pagina `a`, senza rilasciarlo. */
function trascinaSopra(groupId: string, da: number, a: number) {
    const dati = new Map<string, string>();
    const dataTransfer = {
        setData: (tipo: string, valore: string) => { dati.set(tipo, valore); },
        getData: (tipo: string) => dati.get(tipo) ?? "",
        get types() { return Array.from(dati.keys()); },
        effectAllowed: "none",
        dropEffect: "none",
    };
    fireEvent.dragStart(gruppoInPagina(da, groupId)!, { dataTransfer });
    const sopra = createEvent.dragOver(pagina(a), { dataTransfer });
    fireEvent(pagina(a), sopra);
    return { dataTransfer, sopra };
}

function trascina(groupId: string, da: number, a: number) {
    const { dataTransfer, sopra } = trascinaSopra(groupId, da, a);
    // Come nel browser: senza preventDefault sul dragover il rilascio non arriva
    if (sopra.defaultPrevented) fireEvent.drop(pagina(a), { dataTransfer });
    return sopra.defaultPrevented;
}

async function apriFinestraDiSpostamento(groupId: string, numero: number) {
    fireEvent.contextMenu(gruppoInPagina(numero, groupId)!);
    fireEvent.click(await screen.findByRole("menuitem", { name: /Sposta in un'altra pagina/ }));
    return screen.findByLabelText("Pagina");
}

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
const scrollIntoViewOriginale = Element.prototype.scrollIntoView;
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Element.prototype.scrollIntoView = scrollIntoViewOriginale;
});

describe("trascinamento di un gruppo su un'altra pagina", () => {
    it("sposta il gruppo, senza restituire le referenze all'elenco, e lo salva sulla pagina nuova", async () => {
        const { onSaveLayout, onCanvasItemsRemoved } = apri(layout({ 3: [porzione("SPRINT", 4)] }));
        trascina("SPRINT", 3, 7);
        expect(contenuto(3)).toEqual([]);
        expect(contenuto(7)).toEqual([["SPRINT", 4]]);
        expect(onCanvasItemsRemoved).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: /^Salva/ }));
        await waitFor(() => expect(onSaveLayout).toHaveBeenCalled());
        const pagine = onSaveLayout.mock.calls[0][0].pages;
        expect(pagine[2].groups).toEqual([]);
        expect(pagine[6].groups[0].recordKeys).toEqual(["SPRINT-1", "SPRINT-2", "SPRINT-3", "SPRINT-4"]);
    });

    it("mette il gruppo dopo quelli presenti e prosegue sulla pagina dopo se non ci sta", () => {
        apri(layout({ 3: [porzione("SPRINT", 5)], 7: [porzione("EXTRA", 10)] }));
        trascina("SPRINT", 3, 7);
        expect(contenuto(7)).toEqual([["EXTRA", 10], ["SPRINT", 2]]);
        expect(contenuto(8)).toEqual([["SPRINT", 3]]);
    });

    it("trascinando una porzione sposta il gruppo intero", () => {
        apri(layout({ 3: [porzione("SPRINT", 12)], 4: [porzione("SPRINT", 3, { da: 13 })] }));
        trascina("SPRINT", 4, 7);
        expect(contenuto(3)).toEqual([]);
        expect(contenuto(4)).toEqual([]);
        expect(contenuto(7)).toEqual([["SPRINT", 12]]);
        expect(contenuto(8)).toEqual([["SPRINT", 3]]);
    });

    it("una pagina con etichetta non riceve il gruppo", () => {
        apri(layout({ 3: [porzione("SPRINT", 4)] }, { 5: "COPERTINA" }));
        expect(trascina("SPRINT", 3, 5)).toBe(false);
        expect(contenuto(3)).toEqual([["SPRINT", 4]]);
    });

    it("rilasciato sulla sua pagina non cambia niente", () => {
        apri(layout({ 3: [porzione("SPRINT", 4), porzione("EXTRA", 2)] }));
        trascina("SPRINT", 3, 3);
        expect(contenuto(3)).toEqual([["SPRINT", 4], ["EXTRA", 2]]);
        expect(screen.getByRole("button", { name: /^Annulla/ })).toBeDisabled();
    });

    it("conserva l'unione dei gruppi", () => {
        apri(layout({ 5: [porzione("A", 2, { unioneId: "u1" }), porzione("B", 2, { unioneId: "u1" })] }));
        trascina("A", 5, 6);
        expect(within(pagina(5)).getByText("Unione 1")).toBeInTheDocument();
        expect(within(pagina(6)).getByText("Unione 1")).toBeInTheDocument();
    });

    it("Annulla riporta il gruppo sulla pagina di prima", () => {
        apri(layout({ 3: [porzione("SPRINT", 4)] }));
        trascina("SPRINT", 3, 7);
        fireEvent.click(screen.getByRole("button", { name: "Annulla (Ctrl+Z)" }));
        expect(contenuto(3)).toEqual([["SPRINT", 4]]);
        expect(contenuto(7)).toEqual([]);
    });

    it("con lo strumento Mano i gruppi non si trascinano", () => {
        apri(layout({ 3: [porzione("SPRINT", 4)] }));
        expect(gruppoInPagina(3, "SPRINT")).toHaveAttribute("draggable", "true");
        fireEvent.keyDown(window, { key: "h" });
        expect(gruppoInPagina(3, "SPRINT")).toHaveAttribute("draggable", "false");
    });
});

describe("pagina scelta dal menu del tasto destro", () => {
    it("sposta il gruppo sulla pagina scelta", async () => {
        apri(layout({ 2: [porzione("SPRINT", 4)] }));
        fireEvent.change(await apriFinestraDiSpostamento("SPRINT", 2), { target: { value: "7" } });
        fireEvent.click(screen.getByRole("button", { name: "Sposta" }));
        expect(contenuto(2)).toEqual([]);
        expect(contenuto(8)).toEqual([["SPRINT", 4]]);
    });

    it("non fa scegliere la pagina attuale né quelle con etichetta", async () => {
        apri(layout({ 2: [porzione("SPRINT", 4)] }, { 5: "COPERTINA" }));
        await apriFinestraDiSpostamento("SPRINT", 2);
        expect(screen.getByRole("option", { name: /Pagina 2, pagina attuale/ })).toBeDisabled();
        expect(screen.getByRole("option", { name: /Pagina 5, bloccata da COPERTINA/ })).toBeDisabled();
        expect(screen.getByRole("option", { name: /Pagina 7, 0 referenze su 12/ })).toBeEnabled();
        expect(screen.getByRole("button", { name: "Sposta" })).toBeDisabled();
    });
});

// Coop: il gruppo spostato resta sulla pagina piena (proposta SGP-74B289D6061F)
describe("pagina di arrivo senza spazio, per il cliente che lo dichiara", () => {
    const COOP = { spostaOltreMassimo: true };
    const avviso = (numero: number) =>
        pagina(numero).parentElement!.parentElement!.querySelector<HTMLElement>("[data-eccedenza]");

    it("sulla pagina piena il gruppo resta intero, e la pagina dice quante referenze sono di troppo", () => {
        apri(layout({ 3: [porzione("SPRINT", 5)], 7: [porzione("EXTRA", 12)] }), COOP);
        trascina("SPRINT", 3, 7);
        expect(contenuto(7)).toEqual([["EXTRA", 12], ["SPRINT", 5]]);
        expect(contenuto(8)).toEqual([]);
        expect(avviso(7)).toHaveTextContent("5 referenze di troppo: togli o sposta un gruppo, oppure alza il massimo");
        expect(screen.getByText("1 pagina supera il massimo di referenze: pagina 7")).toBeInTheDocument();
    });

    it("con poco posto non divide il gruppo e non sposta quelli della pagina dopo", () => {
        apri(layout({ 3: [porzione("SPRINT", 5)], 7: [porzione("EXTRA", 10)], 8: [porzione("ALTRO", 12)] }), COOP);
        trascina("SPRINT", 3, 7);
        expect(contenuto(7)).toEqual([["EXTRA", 10], ["SPRINT", 5]]);
        expect(contenuto(8)).toEqual([["ALTRO", 12]]);
        expect(avviso(7)).toHaveAttribute("data-eccedenza", "3");
    });

    it("un gruppo più grande di una pagina ne lascia un massimo e prosegue sulla pagina dopo", () => {
        apri(layout({
            3: [porzione("SPRINT", 12)],
            4: [porzione("SPRINT", 3, { da: 13 })],
            7: [porzione("EXTRA", 2)],
        }), COOP);
        trascina("SPRINT", 3, 7);
        expect(contenuto(7)).toEqual([["EXTRA", 2], ["SPRINT", 12]]);
        expect(contenuto(8)).toEqual([["SPRINT", 3]]);
        expect(avviso(7)).toHaveAttribute("data-eccedenza", "2");
    });

    it("la parte finita sulla pagina dopo si può riportare sulla prima, anche se è piena", () => {
        apri(layout({ 3: [porzione("EXTRA", 10), porzione("SPRINT", 2)], 4: [porzione("SPRINT", 3, { da: 3 })] }), COOP);
        trascina("SPRINT", 4, 3);
        expect(contenuto(3)).toEqual([["EXTRA", 10], ["SPRINT", 5]]);
        expect(contenuto(4)).toEqual([]);
    });

    it("l'avviso sparisce togliendo un gruppo, oppure alzando il massimo", () => {
        apri(layout({ 3: [porzione("SPRINT", 5)], 7: [porzione("EXTRA", 12)] }), COOP);
        trascina("SPRINT", 3, 7);
        fireEvent.click(within(gruppoInPagina(7, "SPRINT")!).getByRole("button", { name: "Rimuovi" }));
        expect(avviso(7)).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Annulla (Ctrl+Z)" }));
        expect(avviso(7)).toHaveAttribute("data-eccedenza", "5");
        fireEvent.change(within(pagina(7).parentElement!.parentElement!).getByTitle("Massimo referenze in pagina"), { target: { value: "17" } });
        expect(avviso(7)).toBeNull();
        expect(screen.queryByText(/il massimo di referenze:/)).toBeNull();
    });

    it("salvato e riaperto, il gruppo sta ancora sulla pagina con lo stesso avviso", async () => {
        const { onSaveLayout } = apri(layout({ 3: [porzione("SPRINT", 5)], 7: [porzione("EXTRA", 12)] }), COOP);
        trascina("SPRINT", 3, 7);
        fireEvent.click(screen.getByRole("button", { name: /^Salva/ }));
        await waitFor(() => expect(onSaveLayout).toHaveBeenCalled());
        const salvata = onSaveLayout.mock.calls[0][0];
        expect(salvata.pages[6].referenzePerPagina).toBe(12);
        expect(salvata.pages[6].groups.map(g => [g.groupId, g.recordCount, g.oltreMassimo]))
            .toEqual([["EXTRA", 12, undefined], ["SPRINT", 5, true]]);

        cleanup();
        apri({ ...layout({}), divisioni: { [DIVISIONE]: salvata } }, COOP);
        expect(contenuto(7)).toEqual([["EXTRA", 12], ["SPRINT", 5]]);
        expect(avviso(7)).toHaveAttribute("data-eccedenza", "5");
    });

    it("spostato poi su una pagina con posto, il gruppo torna a seguire il massimo", async () => {
        const { onSaveLayout } = apri(layout({ 3: [porzione("SPRINT", 5)], 7: [porzione("EXTRA", 12)] }), COOP);
        trascina("SPRINT", 3, 7);
        trascina("SPRINT", 7, 2);
        expect(contenuto(2)).toEqual([["SPRINT", 5]]);
        expect(avviso(7)).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: /^Salva/ }));
        await waitFor(() => expect(onSaveLayout).toHaveBeenCalled());
        expect(onSaveLayout.mock.calls[0][0].pages[1].groups[0]).not.toHaveProperty("oltreMassimo");
    });

    it("con più pagine oltre il massimo le elenca e porta alla prima", () => {
        const portate: string[] = [];
        Element.prototype.scrollIntoView = function (this: Element) { portate.push((this as HTMLElement).dataset.pagina ?? ""); };
        apri(layout({
            1: [porzione("A", 1)], 2: [porzione("B", 1)], 4: [porzione("C", 12)], 7: [porzione("D", 12)],
        }), COOP);
        trascina("A", 1, 7);
        trascina("B", 2, 4);
        expect(screen.getByText("2 pagine superano il massimo di referenze: pagine 4 e 7")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Vai a pagina 4" }));
        expect(portate).toEqual(["4"]);
    });

    it("un gruppo dalla colonna, su una pagina piena, va ancora alla pagina dopo", () => {
        apri(layout({ 7: [porzione("EXTRA", 12)] }), COOP);
        const dati = JSON.stringify({
            valore_campo: "NUOVO", nome_campo: "tema", records: [{ "Referenza.Codice": "1" }], recordKeys: ["n-1"], colorIdx: 0, sourceKey: "n",
        });
        fireEvent.drop(pagina(7), {
            dataTransfer: { types: [DRAG_TYPE_SIDEBAR], getData: (tipo: string) => (tipo === DRAG_TYPE_SIDEBAR ? dati : "") },
        });
        expect(contenuto(7)).toEqual([["EXTRA", 12]]);
        expect(contenuto(8).map(([, quante]) => quante)).toEqual([1]);
        expect(avviso(7)).toBeNull();
    });
});

// Riscontro dello spostamento, per tutti i clienti (proposta SGP-32FA06D4CA57)
describe("riscontro dello spostamento", () => {
    const messaggio = () => screen.getByRole("status", { name: "Spostamento del gruppo" });
    const velo = (numero: number) => pagina(numero).querySelector<HTMLElement>("[data-pagina-di-arrivo]");

    it("durante il trascinamento evidenzia la pagina, attenua il gruppo e dice cosa succede", () => {
        apri(layout({ 3: [porzione("SPRINT", 4)], 7: [porzione("EXTRA", 5)] }));
        expect(messaggio()).toBeEmptyDOMElement();
        trascinaSopra("SPRINT", 3, 7);
        expect(velo(7)).toHaveAttribute("data-pagina-di-arrivo", "info");
        expect(velo(3)).toBeNull();
        expect(gruppoInPagina(3, "SPRINT")).toHaveStyle({ opacity: "0.35" });
        expect(messaggio()).toHaveTextContent("SPRINT a pagina 7: 9 referenze su 12");
        expect(within(messaggio()).queryByRole("button")).toBeNull();
    });

    it("prima del rilascio avvisa che la pagina avrà referenze di troppo", () => {
        apri(layout({ 3: [porzione("SPRINT", 5)], 7: [porzione("EXTRA", 12)] }), { spostaOltreMassimo: true });
        trascinaSopra("SPRINT", 3, 7);
        expect(velo(7)).toHaveAttribute("data-pagina-di-arrivo", "attenzione");
        expect(messaggio()).toHaveTextContent("5 di troppo: dovrai togliere o spostare qualcosa");
    });

    it("sulla pagina bloccata dice da quale etichetta, e il rilascio resta vietato", () => {
        apri(layout({ 3: [porzione("SPRINT", 4)] }, { 5: "COPERTINA" }));
        const { sopra } = trascinaSopra("SPRINT", 3, 5);
        expect(sopra.defaultPrevented).toBe(false);
        expect(velo(5)).toHaveAttribute("data-pagina-di-arrivo", "errore");
        expect(messaggio()).toHaveTextContent("Pagina 5 bloccata da COPERTINA");
    });

    it("abbandonando il trascinamento spariscono velo, messaggio e attenuazione", () => {
        apri(layout({ 3: [porzione("SPRINT", 4)] }));
        trascinaSopra("SPRINT", 3, 7);
        fireEvent.dragEnd(gruppoInPagina(3, "SPRINT")!);
        expect(velo(7)).toBeNull();
        expect(messaggio()).toBeEmptyDOMElement();
        expect(gruppoInPagina(3, "SPRINT")).toHaveStyle({ opacity: "1" });
    });

    it("dopo il rilascio dice da dove a dove, evidenzia il gruppo e fa annullare", () => {
        apri(layout({ 3: [porzione("SPRINT", 4)] }));
        trascina("SPRINT", 3, 7);
        expect(velo(7)).toBeNull();
        expect(messaggio()).toHaveTextContent("SPRINT spostato da pagina 3 a pagina 7");
        expect(gruppoInPagina(7, "SPRINT")).toHaveAttribute("data-appena-spostato", "true");

        fireEvent.click(within(messaggio()).getByRole("button", { name: "Annulla" }));
        expect(contenuto(3)).toEqual([["SPRINT", 4]]);
        expect(messaggio()).toBeEmptyDOMElement();
    });

    it("se la pagina scelta è piena dice dove è finito il gruppo", () => {
        apri(layout({ 3: [porzione("SPRINT", 4)], 7: [porzione("EXTRA", 12)] }));
        trascina("SPRINT", 3, 7);
        expect(contenuto(8)).toEqual([["SPRINT", 4]]);
        expect(messaggio()).toHaveTextContent("SPRINT spostato da pagina 3 a pagina 8");
        expect(messaggio()).toHaveTextContent("Pagina 7 è piena");
    });

    it("il messaggio sparisce con un'altra modifica, che Annulla riguarderebbe al suo posto", () => {
        apri(layout({ 3: [porzione("SPRINT", 4), porzione("EXTRA", 2)] }));
        trascina("SPRINT", 3, 7);
        fireEvent.click(within(gruppoInPagina(3, "EXTRA")!).getByRole("button", { name: "Rimuovi" }));
        expect(messaggio()).toBeEmptyDOMElement();
    });

    it("il messaggio sparisce da solo dopo qualche secondo", () => {
        vi.useFakeTimers();
        try {
            apri(layout({ 3: [porzione("SPRINT", 4)] }));
            trascina("SPRINT", 3, 7);
            act(() => { vi.advanceTimersByTime(7000); });
            expect(messaggio()).toHaveTextContent("SPRINT spostato");
            act(() => { vi.advanceTimersByTime(1500); });
            expect(messaggio()).toBeEmptyDOMElement();
            expect(gruppoInPagina(7, "SPRINT")).not.toHaveAttribute("data-appena-spostato");
        } finally {
            vi.useRealTimers();
        }
    });

    it("dal menu, su una pagina fuori vista, scorre fino al gruppo", async () => {
        const portati: string[] = [];
        Element.prototype.scrollIntoView = function (this: Element) { portati.push((this as HTMLElement).dataset.gruppo ?? ""); };
        // La finestra dell'area è alta 600 px e i gruppi delle ultime pagine stanno sotto
        vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
            const sotto = this instanceof HTMLElement && this.dataset.gruppo && this.closest('[data-pagina="8"]');
            return sotto ? new DOMRect(0, 5000, 400, 200) : new DOMRect(0, 0, 800, 600);
        });
        apri(layout({ 2: [porzione("SPRINT", 4)] }));
        fireEvent.change(await apriFinestraDiSpostamento("SPRINT", 2), { target: { value: "7" } });
        fireEvent.click(screen.getByRole("button", { name: "Sposta" }));
        await waitFor(() => expect(portati).toContain("SPRINT"));
        expect(screen.getByText("SPRINT spostato da pagina 2 a pagina 8")).toBeInTheDocument();
    });

    it("nella finestra dice com'è la pagina scelta prima di confermare", async () => {
        apri(layout({ 2: [porzione("SPRINT", 5)], 7: [porzione("EXTRA", 12)] }), { spostaOltreMassimo: true });
        fireEvent.change(await apriFinestraDiSpostamento("SPRINT", 2), { target: { value: "6" } });
        expect(screen.getByText("SPRINT a pagina 7: 17 referenze su 12. 5 di troppo: dovrai togliere o spostare qualcosa.")).toBeInTheDocument();
    });
});

describe("lista aggiornata con il menabò aperto", () => {
    const CAMPI = ["Scatto.CodiceGruppo", "Referenza.Codice"];
    const conLista = (...codici: string[]): MenaboRisultatoCanale => ({
        ...canale,
        raggruppamento: [{
            nome_campo: "tema",
            valore_campo: "SPRINT",
            conteggio: codici.length,
            records: codici.map(c => ({ "Scatto.CodiceGruppo": c, "Referenza.Codice": c.split(",")[0], tema: "SPRINT" })),
            chiavi_sottogruppi: [],
        }],
    });
    const sourceKey = JSON.stringify([DIVISIONE, "tema", "SPRINT", 0]);
    const chiave = (posizione: number) => JSON.stringify([sourceKey, posizione]);
    const salvato = () => layout({
        3: [{
            ...porzione("SPRINT", 1),
            sourceKey,
            recordKeys: [chiave(0)],
            records: [{ "Scatto.CodiceGruppo": "100,200", "Referenza.Codice": "100", tema: "SPRINT" }],
        }],
    });

    function apriConLista(prima: MenaboRisultatoCanale) {
        const onHydratedRecordsChange = vi.fn();
        const onSaveLayout = vi.fn<(divisione: MenaboLayoutDivisioneSalvata) => void>();
        const onDirtyChange = vi.fn();
        const savedLayout = salvato();
        const vista = (lista: MenaboRisultatoCanale) => (
            <MenaboCanvas
                idPromo="P1"
                canaleSelezionato={lista}
                campiIdentita={CAMPI}
                savedLayout={savedLayout}
                onHydratedRecordsChange={onHydratedRecordsChange}
                onSaveLayout={onSaveLayout}
                onDirtyChange={onDirtyChange}
            />
        );
        const { rerender } = render(vista(prima));
        return { onHydratedRecordsChange, onSaveLayout, onDirtyChange, aggiorna: (lista: MenaboRisultatoCanale) => rerender(vista(lista)) };
    }

    it("ricollega le referenze senza perdere lo spostamento non salvato, e lo può annullare", async () => {
        const { aggiorna, onHydratedRecordsChange, onSaveLayout } = apriConLista(conLista("100,200"));
        trascina("SPRINT", 3, 7);

        aggiorna(conLista("50", "100,200,300"));

        expect(contenuto(7)).toEqual([["SPRINT", 1]]);
        expect(onHydratedRecordsChange).toHaveBeenLastCalledWith(DIVISIONE, [{ sourceKey, recordKeys: [chiave(1)] }]);
        fireEvent.click(screen.getByRole("button", { name: /^Salva/ }));
        await waitFor(() => expect(onSaveLayout).toHaveBeenCalled());
        expect(onSaveLayout.mock.calls[0][0].pages[6].groups[0].records[0]["Scatto.CodiceGruppo"]).toBe("100,200,300");

        fireEvent.click(screen.getByRole("button", { name: "Annulla (Ctrl+Z)" }));
        expect(contenuto(3)).toEqual([["SPRINT", 1]]);
        expect(onHydratedRecordsChange).toHaveBeenLastCalledWith(DIVISIONE, [{ sourceKey, recordKeys: [chiave(1)] }]);
    });

    it("riaperto con una lista aggiornata risulta da salvare, con la stessa lista no", () => {
        expect(apriConLista(conLista("100,200")).onDirtyChange).toHaveBeenLastCalledWith(false);
        expect(apriConLista(conLista("100,200,300")).onDirtyChange).toHaveBeenLastCalledWith(true);
    });
});
