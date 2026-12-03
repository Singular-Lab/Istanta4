import { describe, expect, it } from "vitest";
import {
  aggiungiGiorni,
  aggiungiMesi,
  componiGiorno,
  formattaGiorno,
  formattaIntervallo,
  giornoPerEsteso,
  leggiGiorno,
  leggiIntervallo,
  leggiOra,
  neiLimiti,
  orariDelGiorno,
  partiGiornoOra,
  settimaneDelMese,
} from "./date";

// Date dei campi di Fidelity: testi AAAA-MM-GG e HH:MM, calcoli senza ora legale né librerie.

const DICEMBRE_2026 = new Date(2026, 11, 3, 12, 0);

describe("giorni", () => {
  it("un giorno che non esiste non si compone", () => {
    expect(componiGiorno(2027, 2, 29)).toBeNull();
    expect(componiGiorno(2028, 2, 29)).toBe("2028-02-29");
    expect(componiGiorno(2026, 4, 31)).toBeNull();
  });

  it("si somma senza che l'ora legale sposti il giorno; il mese più corto prende l'ultimo giorno", () => {
    expect(aggiungiGiorni("2026-03-28", 2)).toBe("2026-03-30");
    expect(aggiungiGiorni("2026-10-24", 2)).toBe("2026-10-26");
    expect(aggiungiGiorni("2026-12-31", 1)).toBe("2027-01-01");
    expect(aggiungiMesi("2026-01-31", 1)).toBe("2026-02-28");
    expect(aggiungiMesi("2026-12-15", -12)).toBe("2025-12-15");
  });

  it("il calendario di un mese ha sei settimane da lunedì", () => {
    const settimane = settimaneDelMese(2026, 12);
    expect(settimane).toHaveLength(6);
    expect(settimane.every((s) => s.length === 7)).toBe(true);
    expect(settimane[0][0]).toBe("2026-11-30");
    expect(settimane[0][1]).toBe("2026-12-01");
  });

  it("dentro i limiti e per esteso", () => {
    expect(neiLimiti("2026-01-01", "2026-02-01", "2026-03-01")).toBe("2026-02-01");
    expect(neiLimiti("2026-04-01", "2026-02-01", "2026-03-01")).toBe("2026-03-01");
    expect(giornoPerEsteso("2026-12-03")).toBe("giovedì 3 dicembre 2026");
  });
});

describe("leggiGiorno", () => {
  it("capisce le forme che si scrivono in Italia e l'ISO", () => {
    for (const testo of ["03/12/2026", "3/12/2026", "3-12-2026", "3.12.2026", "3/12/26", "03122026", "2026-12-03", " 3 / 12 / 2026 "]) {
      expect(leggiGiorno(testo, DICEMBRE_2026), testo).toBe("2026-12-03");
    }
    expect(leggiGiorno("3/12", DICEMBRE_2026)).toBe("2026-12-03");
  });

  it("un giorno che non esiste o un testo qualunque non è una data", () => {
    for (const testo of ["31/04/2026", "29/02/2027", "13/13/2026", "oggi", "", "3/12/2026/1", "2026-13-01"]) {
      expect(leggiGiorno(testo, DICEMBRE_2026), testo).toBeNull();
    }
  });

  it("si scrive gg/mm/aaaa", () => {
    expect(formattaGiorno("2026-12-03")).toBe("03/12/2026");
    expect(formattaGiorno("")).toBe("");
    expect(formattaGiorno("oggi")).toBe("");
  });
});

describe("intervalli", () => {
  it("si leggono con trattino, lineetta o «al»; gli estremi al contrario si scambiano", () => {
    expect(leggiIntervallo("01/12/2026 - 07/12/2026")).toEqual({ dal: "2026-12-01", al: "2026-12-07" });
    expect(leggiIntervallo("01/12/2026 – 07/12/2026")).toEqual({ dal: "2026-12-01", al: "2026-12-07" });
    expect(leggiIntervallo("dal 1/12/2026 al 7/12/2026")).toEqual({ dal: "2026-12-01", al: "2026-12-07" });
    expect(leggiIntervallo("2026-12-07 - 2026-12-01")).toEqual({ dal: "2026-12-01", al: "2026-12-07" });
    expect(leggiIntervallo("fino al 7/12/2026")).toEqual({ dal: "", al: "2026-12-07" });
  });

  it("un giorno solo vale come intervallo di un giorno; il resto non si capisce", () => {
    expect(leggiIntervallo("3/12/2026")).toEqual({ dal: "2026-12-03", al: "2026-12-03" });
    expect(leggiIntervallo("3/12/2026 - boh")).toBeNull();
    expect(leggiIntervallo("1/12/2026 - 2/12/2026 - 3/12/2026")).toBeNull();
    expect(leggiIntervallo("")).toBeNull();
  });

  it("si scrivono con la lineetta, o con un solo estremo", () => {
    expect(formattaIntervallo({ dal: "2026-12-01", al: "2026-12-07" })).toBe("01/12/2026 - 07/12/2026");
    expect(formattaIntervallo({ dal: "2026-12-01", al: "" })).toBe("dal 01/12/2026");
    expect(formattaIntervallo({ dal: "", al: "2026-12-07" })).toBe("fino al 07/12/2026");
    expect(formattaIntervallo({ dal: "", al: "" })).toBe("");
  });
});

describe("ore", () => {
  it("si scrivono come capita e diventano HH:MM", () => {
    expect(leggiOra("9")).toBe("09:00");
    expect(leggiOra("930")).toBe("09:30");
    expect(leggiOra("0930")).toBe("09:30");
    expect(leggiOra("9.30")).toBe("09:30");
    expect(leggiOra("23:59")).toBe("23:59");
    for (const testo of ["24:00", "12:60", "9:3", "boh", ""]) expect(leggiOra(testo), testo).toBeNull();
  });

  it("l'elenco degli orari segue il passo; giorno e ora si separano", () => {
    expect(orariDelGiorno(30)).toHaveLength(48);
    expect(orariDelGiorno(30).slice(0, 3)).toEqual(["00:00", "00:30", "01:00"]);
    expect(orariDelGiorno(15).at(-1)).toBe("23:45");
    expect(partiGiornoOra("2026-12-03T09:30:00")).toEqual({ giorno: "2026-12-03", ora: "09:30" });
    expect(partiGiornoOra("")).toEqual({ giorno: "", ora: "" });
  });
});
