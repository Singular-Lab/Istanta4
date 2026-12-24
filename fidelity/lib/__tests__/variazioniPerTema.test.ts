import { describe, expect, it } from "vitest";
import type { TracciatoWidgetPriceDiffRow } from "../types";
import { haVariazioniPerTema, raggruppaPerTema } from "../variazioniPerTema";

const voce = (codice: string, tema?: string): { row: TracciatoWidgetPriceDiffRow } => ({
  row: { codice, reparto: "Drogheria", tipo: "singolo", extraFields: { tema }, changes: [] },
});
const gruppi = (voci: ReturnType<typeof voce>[]) =>
  raggruppaPerTema(voci).map(({ row, intestazione }) => [row.codice, intestazione?.tema, intestazione?.conteggio]);

describe("variazioni per tema", () => {
  it("temi in ordine alfabetico, referenze nell'ordine ricevuto", () => {
    expect(gruppi([voce("1", "VINI"), voce("2", "CHIMICA"), voce("3", "VINI"), voce("4", "OCCHIO AL PREZZO")])).toEqual([
      ["2", "CHIMICA", 1],
      ["4", "OCCHIO AL PREZZO", 1],
      ["1", "VINI", 2],
      ["3", undefined, undefined],
    ]);
  });

  it("maiuscole e spazi non dividono un tema", () => {
    expect(gruppi([voce("1", "Occhio al prezzo"), voce("2", " OCCHIO  AL PREZZO ")])).toEqual([
      ["1", "Occhio al prezzo", 2],
      ["2", undefined, undefined],
    ]);
  });

  it("le referenze senza tema stanno in fondo, in un gruppo solo", () => {
    expect(gruppi([voce("1", "-"), voce("2", "VINI"), voce("3"), voce("4", " ")])).toEqual([
      ["2", "VINI", 1],
      ["1", "Senza tema", 3],
      ["3", undefined, undefined],
      ["4", undefined, undefined],
    ]);
  });

  it("vale solo per i report che dichiarano la colonna del tema", () => {
    expect(haVariazioniPerTema({ extraColumns: [{ key: "tema", label: "Tema" }] })).toBe(true);
    expect(haVariazioniPerTema({ extraColumns: [{ key: "descrizione", label: "Descrizione" }] })).toBe(false);
    expect(haVariazioniPerTema({})).toBe(false);
  });
});
