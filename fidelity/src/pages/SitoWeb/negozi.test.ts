import { describe, expect, it } from "vitest";
import type { NegozioWeb } from "../../../lib/sitoWeb/regia/tipi";
import { cercaNegozi } from "./negozi";

const negozio = (id: string, nome: string, indirizzo: string, area: string): NegozioWeb => ({
  id,
  nome,
  indirizzo,
  insegna: { id: "i1", nome: "Superprova" },
  area: { id: area, nome: area },
  href: `/offerte/superprova/${id}`,
  url: null,
});
const NEGOZI = [
  negozio("n1", "Prova Centro", "Via Roma 1, Città Alta", "Lazio"),
  negozio("n2", "Prova Stazione", "Piazza Dante 4, Città Alta", "Umbria"),
];
const trovati = (testo: string) => cercaNegozi(NEGOZI, testo).map(({ id }) => id);

describe("cercaNegozi", () => {
  it("trova le parole nel nome, nella via, nell'insegna e nell'area, senza badare ad accenti e maiuscole", () => {
    expect(trovati("citta alta")).toEqual(["n1", "n2"]);
    expect(trovati("DANTE")).toEqual(["n2"]);
    expect(trovati("superprova lazio")).toEqual(["n1"]);
  });

  it("servono tutte le parole", () => {
    expect(trovati("roma umbria")).toEqual([]);
  });

  it("senza parole ci sono tutti", () => {
    expect(trovati("")).toEqual(["n1", "n2"]);
    expect(trovati("  ")).toEqual(["n1", "n2"]);
  });
});
