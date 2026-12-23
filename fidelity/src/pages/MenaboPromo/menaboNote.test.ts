import { describe, expect, it } from "vitest";
import { anteprimaNote, notaConTesto } from "./menaboNote";

describe("suggerimento della linguetta delle note (task 769e2865)", () => {
    it("una nota: il conteggio al singolare e la sua prima riga", () => {
        expect(anteprimaNote([{ text: "Controllare il prezzo\nsecondo rigo" }])).toBe("1 nota - \"Controllare il prezzo\", clicca per aprire");
    });

    it("più note: il conteggio al plurale e la prima riga della prima nota con testo", () => {
        expect(anteprimaNote([{ text: "  \n " }, { text: "\n  Foto da cambiare" }, { text: "Altro" }]))
            .toBe("3 note - \"Foto da cambiare\", clicca per aprire");
    });

    it("note tutte vuote: solo il conteggio", () => {
        expect(anteprimaNote([{ text: "" }])).toBe("1 nota - clicca per aprire");
    });

    it("la riga lunga si accorcia con i puntini", () => {
        const lunga = "x".repeat(100);
        const r = anteprimaNote([{ text: lunga }]);
        expect(r).toContain("...");
        expect(r.length).toBeLessThan(100);
    });

    it("di una nota formattata mostra il testo, senza i tag", () => {
        expect(anteprimaNote([{ text: "<p><strong>Foto</strong> da cambiare</p><p>altro</p>" }])).toBe("1 nota - \"Foto da cambiare\", clicca per aprire");
    });
});

describe("notaConTesto", () => {
    it("scarta le note vuote, anche formattate", () => {
        expect([{ text: " " }, { text: "<p><br></p>" }, {}, null].some(notaConTesto)).toBe(false);
        expect(notaConTesto({ text: "<p>Foto</p>" })).toBe(true);
    });
});
