import { describe, expect, it } from "vitest";
import { FieldType } from "../../../../lib/enums";
import { applyFiltriPolicyVisualizzazione, codiciDelleReferenze } from "../utils";

/** Come arrivano al WebPliant pubblico: referenze normalizzate, con il codice in dataFields.codice_referenza. */
const REFERENZE = [
  { id: "r1", dataFields: { codice_referenza: "100200" } },
  { id: "r2", dataFields: { codice_referenza: 300400 } },
  { id: "r3", dataFields: {} },
];

const conRegola = (tipo: "inclusione" | "esclusione", codice: string) => ({
  policy: {
    locked: true,
    visualizzazione: [{
      inclusione: tipo === "inclusione" ? [{ tipo: FieldType.REFERENZE, valore: codice }] : [],
      esclusione: tipo === "esclusione" ? [{ tipo: FieldType.REFERENZE, valore: codice }] : [],
    }],
  },
});

describe("regola REFERENZE della policy nel WebPliant pubblico", () => {
  it("legge i codici da dataFields.codice_referenza, come testo, senza le referenze prive di codice", () => {
    expect(codiciDelleReferenze(REFERENZE)).toEqual(["100200", "300400"]);
    expect(codiciDelleReferenze([null, undefined, { dataFields: { codice_referenza: "" } }])).toEqual([]);
  });

  it("un contenuto incluso per una referenza del kit si vede, per una referenza assente no", () => {
    expect(applyFiltriPolicyVisualizzazione(conRegola("inclusione", "300400"), null, null, null, REFERENZE, null)).toBe(true);
    expect(applyFiltriPolicyVisualizzazione(conRegola("inclusione", "999999"), null, null, null, REFERENZE, null)).toBe(false);
  });

  it("un contenuto escluso per una referenza del kit non si vede, per una referenza assente sì", () => {
    expect(applyFiltriPolicyVisualizzazione(conRegola("esclusione", "100200"), null, null, null, REFERENZE, null)).toBe(false);
    expect(applyFiltriPolicyVisualizzazione(conRegola("esclusione", "999999"), null, null, null, REFERENZE, null)).toBe(true);
  });
});
