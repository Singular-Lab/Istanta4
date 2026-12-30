import { expect, it } from "vitest";
import { VISIBILE_A_TUTTI, type Visibilita } from "../../../../lib/sitoWeb/regia/tipi";
import { commuta, testoVisibilita, type Nomi } from "./frasi";

const NOMI: Nomi = {
  insegne: [{ id: "i1", nome: "Superprova" }],
  aree: [
    { id: "a1", nome: "Lazio" },
    { id: "a2", nome: "Umbria" },
  ],
  negozi: [{ id: "n1", nome: "Via Prova 1" }],
};
const frase = (scelta: Partial<Visibilita>) => testoVisibilita({ ...VISIBILE_A_TUTTI, ...scelta }, NOMI);
const QUALUNQUE = { reparto: null, meccanica: null, scontoMinimo: null, prezzoMassimo: null };

it.each<[string, Partial<Visibilita>]>([
  ["Lo vedono tutti, sempre.", {}],
  ["Lo vede chi apre il volantino nell'area Lazio.", { aree: ["a1"] }],
  ["Lo vede chi apre il volantino di Superprova nelle aree Lazio e Umbria.", { insegne: ["i1"], aree: ["a1", "a2"] }],
  ["Lo vede chi apre il volantino nelle aree scelte (4).", { aree: ["a1", "a2", "a3", "a4"] }],
  ["Lo vede solo chi ha scelto il punto vendita: Via Prova 1.", { puntiVendita: ["n1"] }],
  ["Lo vede solo chi ha scelto uno dei 5 punti vendita elencati.", { puntiVendita: ["n1", "n2", "n3", "n4", "n5"] }],
  ["Lo vedono tutti, dal 5 al 18 gennaio.", { dal: "2027-01-05", al: "2027-01-18" }],
  ["Lo vedono tutti, dall'8 gennaio in poi.", { dal: "2027-01-08" }],
  ["Lo vedono tutti, fino all'11 gennaio.", { al: "2027-01-11" }],
  ["Lo vedono tutti, ogni lunedì e giovedì.", { ricorrenza: { tipo: "settimana", giorni: [4, 1] } }],
  ["Lo vedono tutti, il giorno 1 e 15 di ogni mese.", { ricorrenza: { tipo: "mese", giorni: [15, 1] } }],
  ["Lo vedono tutti, ogni anno dal 1 dicembre al 6 gennaio.", { ricorrenza: { tipo: "anno", dal: "12-01", al: "01-06" } }],
  ["Lo vedono tutti, solo se quel giorno c'è almeno un'offerta.", { seOfferte: QUALUNQUE }],
  [
    "Lo vedono tutti, solo se quel giorno c'è almeno un'offerta del reparto Vini, con la carta, con uno sconto di almeno il 30%, fino a 2,50 €.",
    { seOfferte: { reparto: "Vini", meccanica: "carta", scontoMinimo: 30, prezzoMassimo: 2.5 } },
  ],
])("%s", (attesa, scelta) => {
  expect(frase(scelta)).toBe(attesa);
});

it("un punto vendita che non c'è più non fa sparire la frase", () => {
  expect(frase({ puntiVendita: ["tolto"] })).toContain("una voce che non c'è più");
});

it("commuta aggiunge e toglie", () => {
  expect(commuta([1, 2], 3)).toEqual([1, 2, 3]);
  expect(commuta([1, 2], 1)).toEqual([2]);
});
