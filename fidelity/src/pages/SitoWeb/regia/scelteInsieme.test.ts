import { describe, expect, it } from "vitest";
import { CAPITOLO_SENZA_SCELTE, VISIBILE_A_TUTTI, type SceltaCapitolo, type Visibilita } from "../../../../lib/sitoWeb/regia/tipi";
import { scelteInsieme } from "./scelteInsieme";

const scelta = (modifica: Partial<SceltaCapitolo>): SceltaCapitolo => ({ ...CAPITOLO_SENZA_SCELTE, ...modifica });
const per = (limiti: Partial<Visibilita>) => scelta({ visibilita: { ...VISIBILE_A_TUTTI, ...limiti } });
const REGOLA = { reparto: "Cantina", meccanica: null, scontoMinimo: null, prezzoMassimo: null };

describe("due scelte sulla stessa sezione", () => {
  it("nascosta da una delle due, resta nascosta", () => {
    expect(scelteInsieme(scelta({ nascosto: true }), scelta({ nome: "Vini" })).nascosto).toBe(true);
    expect(scelteInsieme(scelta({ nome: "Vini" }), scelta({ nascosto: true })).nascosto).toBe(true);
  });

  it("nome, forma e testo della sezione restano i suoi; dove non ne ha, quelli ritrovati", () => {
    const ritrovata = scelta({ nome: "Vini", forma: "racconto", testo: "Dalle colline.", senzaTestata: true });
    expect(scelteInsieme(scelta({ nome: "Cantina" }), ritrovata)).toEqual({ ...ritrovata, nome: "Cantina", senzaTestata: false });
    expect(scelteInsieme(CAPITOLO_SENZA_SCELTE, ritrovata)).toEqual(ritrovata);
  });

  it("le offerte ricordate si sommano; restano rimesse solo quelle rimesse in tutte e due", () => {
    const unita = scelteInsieme(scelta({ offerte: ["1", "2"], mostrate: ["7", "8"] }), scelta({ offerte: ["2", "3"], mostrate: ["8", "9"] }));
    expect(unita).toMatchObject({ offerte: ["1", "2", "3"], mostrate: ["8"] });
  });

  it.each<[string, Partial<Visibilita>, Partial<Visibilita>, Partial<Visibilita>]>([
    ["il periodo in comune", { dal: "2027-01-10", al: "2027-01-20" }, { dal: "2027-01-15", al: "2027-01-31" }, { dal: "2027-01-15", al: "2027-01-20" }],
    ["un limite solo da una parte", { aree: ["a1"] }, { puntiVendita: ["n1"] }, { aree: ["a1"], puntiVendita: ["n1"] }],
    ["le aree in comune", { aree: ["a1", "a2"] }, { aree: ["a2", "a3"] }, { aree: ["a2"] }],
    [
      "i giorni in comune",
      { ricorrenza: { tipo: "settimana", giorni: [1, 2] } },
      { ricorrenza: { tipo: "settimana", giorni: [2, 3] } },
      { ricorrenza: { tipo: "settimana", giorni: [2] } },
    ],
    ["la stessa condizione", { seOfferte: REGOLA }, { seOfferte: REGOLA }, { seOfferte: REGOLA }],
  ])("la vede solo chi la vedeva con tutte e due: %s", (_caso, propria, ritrovata, atteso) => {
    expect(scelteInsieme(per(propria), per(ritrovata))).toEqual(per(atteso));
  });

  it.each<[string, Partial<Visibilita>, Partial<Visibilita>]>([
    ["periodi separati", { al: "2027-01-10" }, { dal: "2027-01-15" }],
    ["nessun punto vendita in comune", { puntiVendita: ["n1"] }, { puntiVendita: ["n2"] }],
    ["nessun giorno in comune", { ricorrenza: { tipo: "mese", giorni: [1] } }, { ricorrenza: { tipo: "mese", giorni: [2] } }],
    ["ricorrenze di tipo diverso", { ricorrenza: { tipo: "mese", giorni: [1] } }, { ricorrenza: { tipo: "anno", dal: "12-01", al: "01-06" } }],
    ["condizioni diverse sulle offerte", { seOfferte: REGOLA }, { seOfferte: { ...REGOLA, reparto: "Orto" } }],
  ])("se insieme non lasciano nessuno, o non si possono dire con un limite solo, si nasconde: %s", (_caso, propria, ritrovata) => {
    expect(scelteInsieme(per(propria), per(ritrovata))).toEqual({ ...per(propria), nascosto: true });
  });
});
