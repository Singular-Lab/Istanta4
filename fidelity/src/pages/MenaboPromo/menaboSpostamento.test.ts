import { describe, expect, it } from "vitest";
import { primaPaginaDelGruppo, spostaGruppo } from "./menaboSpostamento";

// Spostamento di un gruppo già collocato su un'altra pagina (spec menabo-promo, proposta SGP-AD963AF93FE5).

const elemento = (groupId: string, pageIndex: number, unioneId?: string) => ({
    groupId,
    pageIndex,
    recordKeys: [`${groupId}-1`, `${groupId}-2`],
    ...(unioneId ? { unioneId } : {}),
});

describe("spostaGruppo", () => {
    it("porta il gruppo sulla pagina indicata, dopo i gruppi già presenti", () => {
        const spostati = spostaGruppo([elemento("a", 2), elemento("b", 6)], "a", 6);
        expect(spostati?.map(e => [e.groupId, e.pageIndex])).toEqual([["b", 6], ["a", 6]]);
    });

    it("conserva referenze e unione, e lascia gli altri gruppi dove sono", () => {
        const altro = elemento("b", 4, "u1");
        const spostati = spostaGruppo([elemento("a", 4, "u1"), altro], "a", 5);
        expect(spostati).toEqual([altro, elemento("a", 5, "u1")]);
        expect(spostati?.[0]).toBe(altro);
    });

    it("non modifica gli elementi ricevuti, che restano nella cronologia di Annulla", () => {
        const elementi = [elemento("a", 2)];
        spostaGruppo(elementi, "a", 6);
        expect(elementi).toEqual([elemento("a", 2)]);
    });

    it("con un gruppo che non esiste restituisce null", () => {
        expect(spostaGruppo([elemento("a", 2)], "altro", 6)).toBeNull();
    });
});

describe("primaPaginaDelGruppo", () => {
    const pagine = [[], [{ groupId: "a" }], [{ groupId: "b" }, { groupId: "a" }]];

    it("è la prima pagina su cui il gruppo compare", () => {
        expect(primaPaginaDelGruppo(pagine, "a")).toBe(1);
        expect(primaPaginaDelGruppo(pagine, "b")).toBe(2);
    });

    it("è null se il gruppo non è collocato", () => {
        expect(primaPaginaDelGruppo(pagine, "altro")).toBeNull();
    });
});
