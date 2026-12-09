import { describe, expect, it } from "vitest";
import { contieneTesto, etichettaFonte, schedaDelleFonti, schedaDellaFonte, testoFonti } from "./fontiLeggibili";

const VOCI = [
  { indice: 0, label_name: "prezzo", paragraph_name: "" },
  { indice: 1, label_name: "", paragraph_name: "descrizione" },
  { indice: 2, label_name: "", paragraph_name: "" },
];

describe("fonti della lettura scritte per chi corregge", () => {
  it("un campo dati, anche un suo sottocampo, si chiama per nome", () => {
    expect(etichettaFonte("data_fields.codice_referenza", VOCI)).toBe("campo codice_referenza");
    expect(etichettaFonte("data_fields.prezzo.valore", VOCI)).toBe("campo prezzo");
  });

  it("un testo impaginato prende l'etichetta, o il paragrafo, o il numero", () => {
    expect(etichettaFonte("compiled_fields[0]", VOCI)).toBe("testo prezzo");
    expect(etichettaFonte("compiled_fields[1].content", VOCI)).toBe("testo descrizione");
    expect(etichettaFonte("compiled_fields[2]", VOCI)).toBe("testo 3");
  });

  it("meccanica, foto e prodotti del gruppo hanno il loro nome; il resto resta com'è", () => {
    expect(etichettaFonte("meccanica", VOCI)).toBe("meccanica");
    expect(etichettaFonte("foto[0]", VOCI)).toBe("foto");
    expect(etichettaFonte("group_elements[1].prezzo", VOCI)).toBe("prodotti del gruppo");
    expect(etichettaFonte("altro", VOCI)).toBe("altro");
  });

  it("le fonti di un valore in una riga, senza ripetizioni; senza fonti il valore è calcolato", () => {
    expect(testoFonti(["data_fields.prezzo", "compiled_fields[0]", "data_fields.prezzo.valore"], VOCI)).toBe("da campo prezzo, testo prezzo");
    expect(testoFonti([], VOCI)).toBe("calcolato");
  });

  it("dice in quale scheda dei campi si corregge una fonte", () => {
    expect(schedaDellaFonte("data_fields.nome")).toBe("dati");
    expect(schedaDellaFonte("compiled_fields[3]")).toBe("testi");
    expect(schedaDellaFonte("meccanica")).toBe("altro");
    expect(schedaDellaFonte("foto[0]")).toBe("altro");
    expect(schedaDellaFonte("group_elements[0]")).toBeNull();
    expect(schedaDelleFonti(["group_elements[0]", "compiled_fields[1]"])).toBe("testi");
    expect(schedaDelleFonti([])).toBeNull();
  });

  it("la ricerca non bada a maiuscole e accenti, e un testo vuoto trova tutto", () => {
    expect(contieneTesto("Qualità", "QUALITA")).toBe(true);
    expect(contieneTesto("codice_referenza", "refer")).toBe(true);
    expect(contieneTesto("nome", "prezzo")).toBe(false);
    expect(contieneTesto("nome", "  ")).toBe(true);
  });
});
