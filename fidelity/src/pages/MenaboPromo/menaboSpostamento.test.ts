import { describe, expect, it } from "vitest";
import {
    elencoPagine,
    messaggioSpostato,
    messaggioTrascinamento,
    pagineOltreIlMassimo,
    prevediSpostamento,
    primaPaginaDelGruppo,
    spostaGruppo,
} from "./menaboSpostamento";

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

    it("segna il gruppo da tenere sulla pagina oltre il massimo, e lo toglie allo spostamento dopo", () => {
        const elementi: Array<ReturnType<typeof elemento> & { oltreMassimo?: boolean }> = [elemento("a", 2)];
        const tenuto = spostaGruppo(elementi, "a", 6, true)!;
        expect(tenuto[0]).toEqual({ ...elemento("a", 6), oltreMassimo: true });
        expect(spostaGruppo(tenuto, "a", 7)![0].oltreMassimo).toBeUndefined();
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

describe("prevediSpostamento", () => {
    const prevedi = (usate: number, referenze: number, restaSullaPagina: boolean) =>
        prevediSpostamento({ usate, massimo: 12, referenze, restaSullaPagina });

    it("dove il gruppo resta sulla pagina, conta le referenze oltre il massimo", () => {
        expect(prevedi(12, 5, true)).toEqual({ massimo: 12, sullaPagina: 5, totale: 17, diTroppo: 5, altrove: 0 });
        expect(prevedi(10, 5, true)).toEqual({ massimo: 12, sullaPagina: 5, totale: 15, diTroppo: 3, altrove: 0 });
    });

    it("un gruppo più grande di una pagina ne lascia un massimo e prosegue", () => {
        expect(prevedi(2, 15, true)).toEqual({ massimo: 12, sullaPagina: 12, totale: 14, diTroppo: 2, altrove: 3 });
        expect(prevedi(0, 15, true)).toEqual({ massimo: 12, sullaPagina: 12, totale: 12, diTroppo: 0, altrove: 3 });
    });

    it("per gli altri clienti la pagina non supera mai il massimo", () => {
        expect(prevedi(10, 5, false)).toEqual({ massimo: 12, sullaPagina: 2, totale: 12, diTroppo: 0, altrove: 3 });
        expect(prevedi(12, 5, false)).toEqual({ massimo: 12, sullaPagina: 0, totale: 12, diTroppo: 0, altrove: 5 });
    });

    it("con posto sufficiente non c'è differenza fra i clienti", () => {
        expect(prevedi(5, 4, true)).toEqual(prevedi(5, 4, false));
    });
});

describe("pagineOltreIlMassimo", () => {
    const porzione = (quante: number) => ({ records: Array.from({ length: quante }, () => ({})) });

    it("elenca solo le pagine sopra il loro massimo, con quante referenze sono di troppo", () => {
        const pagine = [[porzione(12)], [porzione(10), porzione(5)], [], [porzione(5)]];
        expect(pagineOltreIlMassimo(pagine, i => (i === 3 ? 4 : 12))).toEqual([
            { pageIndex: 1, diTroppo: 3 },
            { pageIndex: 3, diTroppo: 1 },
        ]);
    });
});

describe("elencoPagine", () => {
    it("nomina una o più pagine", () => {
        expect(elencoPagine([7])).toBe("pagina 7");
        expect(elencoPagine([7, 8])).toBe("pagine 7 e 8");
        expect(elencoPagine([7, 8, 9])).toBe("pagine 7, 8 e 9");
    });
});

describe("messaggioTrascinamento", () => {
    const SPRINT = { nome: "SPRINT", referenze: 5 };
    const sopra = (usate: number, restaSullaPagina: boolean) => messaggioTrascinamento(SPRINT, {
        pagina: 7,
        previsione: prevediSpostamento({ usate, massimo: 12, referenze: 5, restaSullaPagina }),
    });

    it("fuori dalle pagine invita a rilasciare il gruppo", () => {
        expect(messaggioTrascinamento(SPRINT, null)).toEqual({
            tono: "info", titolo: "SPRINT, 5 referenze", dettaglio: "Rilascia il gruppo su una pagina",
        });
    });

    it("con posto dice quante referenze avrà la pagina", () => {
        expect(sopra(4, true)).toEqual({ tono: "info", titolo: "SPRINT a pagina 7: 9 referenze su 12" });
    });

    it("oltre il massimo dice quante saranno di troppo", () => {
        expect(sopra(12, true)).toEqual({
            tono: "attenzione",
            titolo: "SPRINT a pagina 7: 17 referenze su 12",
            dettaglio: "5 di troppo: dovrai togliere o spostare qualcosa",
        });
    });

    it("dove la pagina non si supera dice che il gruppo prosegue o va altrove", () => {
        expect(sopra(11, false).dettaglio).toBe("4 referenze proseguono sulle pagine successive");
        expect(sopra(8, false).dettaglio).toBe("1 referenza prosegue sulle pagine successive");
        expect(sopra(12, false)).toMatchObject({ tono: "attenzione", titolo: "Pagina 7 piena" });
    });

    it("distingue la pagina bloccata e quella in cui il gruppo sta già", () => {
        expect(messaggioTrascinamento(SPRINT, { pagina: 5, etichetta: "COPERTINA" }))
            .toMatchObject({ tono: "errore", titolo: "Pagina 5 bloccata da COPERTINA" });
        expect(messaggioTrascinamento(SPRINT, { pagina: 3, giaQui: true }))
            .toEqual({ tono: "info", titolo: "SPRINT è già a pagina 3" });
    });
});

describe("messaggioSpostato", () => {
    const spostato = (da: number[], a: number[], diTroppo = 0) =>
        messaggioSpostato({ nome: "SPRINT", da, scelta: 7, a, diTroppo });

    it("dice da dove a dove è passato il gruppo", () => {
        expect(spostato([3], [7])).toEqual({ tono: "info", titolo: "SPRINT spostato da pagina 3 a pagina 7" });
        expect(spostato([3, 4], [7]).titolo).toBe("SPRINT spostato dalle pagine 3 e 4 a pagina 7");
    });

    it("oltre il massimo dice cosa fare", () => {
        expect(spostato([3], [7], 1)).toEqual({
            tono: "attenzione",
            titolo: "SPRINT spostato da pagina 3 a pagina 7",
            dettaglio: "Pagina 7 ha 1 referenza di troppo: togli o sposta un gruppo, oppure alza il massimo",
        });
    });

    it("dice quando il gruppo finisce, tutto o in parte, su altre pagine", () => {
        expect(spostato([3], [8])).toEqual({
            tono: "attenzione", titolo: "SPRINT spostato da pagina 3 a pagina 8", dettaglio: "Pagina 7 è piena",
        });
        expect(spostato([3], [7, 8])).toEqual({
            tono: "attenzione",
            titolo: "SPRINT spostato da pagina 3 alle pagine 7 e 8",
            dettaglio: "A pagina 7 non c'è posto per tutte le referenze",
        });
    });

    it("se il gruppo torna dov'era lo dice", () => {
        expect(spostato([8], [8])).toEqual({ tono: "attenzione", titolo: "SPRINT resta a pagina 8", dettaglio: "Pagina 7 è piena" });
    });
});
