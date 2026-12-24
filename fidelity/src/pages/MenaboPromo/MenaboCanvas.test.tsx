// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MenaboLayoutDivisioneSalvata, MenaboLayoutSalvato, MenaboRisultatoCanale } from "../../../lib/types";
import MenaboCanvas from "./MenaboCanvas";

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

function apri(savedLayout: MenaboLayoutSalvato) {
    const onSaveLayout = vi.fn<(divisione: MenaboLayoutDivisioneSalvata) => void>();
    const onCanvasItemsRemoved = vi.fn();
    render(
        <MenaboCanvas
            idPromo="P1"
            canaleSelezionato={canale}
            savedLayout={savedLayout}
            onSaveLayout={onSaveLayout}
            onCanvasItemsRemoved={onCanvasItemsRemoved}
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

function trascina(groupId: string, da: number, a: number) {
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
afterEach(() => { vi.unstubAllGlobals(); });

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
        fireEvent.click(screen.getByRole("button", { name: /^Annulla/ }));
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

        fireEvent.click(screen.getByRole("button", { name: /^Annulla/ }));
        expect(contenuto(3)).toEqual([["SPRINT", 1]]);
        expect(onHydratedRecordsChange).toHaveBeenLastCalledWith(DIVISIONE, [{ sourceKey, recordKeys: [chiave(1)] }]);
    });

    it("riaperto con una lista aggiornata risulta da salvare, con la stessa lista no", () => {
        expect(apriConLista(conLista("100,200")).onDirtyChange).toHaveBeenLastCalledWith(false);
        expect(apriConLista(conLista("100,200,300")).onDirtyChange).toHaveBeenLastCalledWith(true);
    });
});
