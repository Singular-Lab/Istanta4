// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { nomeDelVolantino, testoPeriodo } from "../../lib/sitoWeb/percorsi";
import { nomeNellaFrase, Quando, volantiniNellaFrase } from "./Quando";

const mostra = (oggi: string, dal = "2026-12-28", al = "2027-01-10") => render(<Quando dal={dal} al={al} oggi={oggi} />).container;

describe("Quando", () => {
  it.each([
    ["2026-12-24", "Comincia fra 4 giorni"],
    ["2026-12-27", "Comincia domani"],
    ["2026-12-28", "Ancora 13 giorni"],
    ["2027-01-07", "Ancora 3 giorni"],
    ["2027-01-09", "Finisce domani"],
    ["2027-01-10", "Ultimo giorno"],
    ["2027-01-11", "Promozione terminata"],
  ])("il %s dice: %s", (oggi, testo) => {
    const contenitore = mostra(oggi);
    expect(contenitore).toHaveTextContent("Da lunedì 28 dicembre a domenica 10 gennaio");
    expect(contenitore).toHaveTextContent(testo);
  });

  it("gli ultimi tre giorni si fanno notare", () => {
    const testo = (oggi: string) => mostra(oggi).querySelector("p:last-child");
    expect(testo("2027-01-06")).not.toHaveClass("bg-stone-900");
    expect(testo("2027-01-07")).toHaveClass("bg-stone-900");
    expect(testo("2027-01-11")).not.toHaveClass("bg-stone-900");
  });

  it("una tacca per giorno, nascosta a chi ascolta; oltre un mese nessuna", () => {
    const tacche = mostra("2026-12-29").querySelector("ol");
    expect(tacche?.children).toHaveLength(14);
    expect(tacche).toHaveAttribute("aria-hidden", "true");
    expect(mostra("2026-12-29", "2026-12-01", "2027-01-31").querySelector("ol")).toBeNull();
  });

  it("i giorni da oggi in poi hanno il colore che si legge sul bianco, non la tinta, che può essere bianca", () => {
    const tacche = Array.from(mostra("2026-12-29").querySelectorAll("li"));
    expect(tacche.map(({ className }) => className.includes("var(--sito-veste)"))).toEqual([false, ...Array.from({ length: 13 }, () => true)]);
  });

  it("un giorno solo si scrive una volta", () => {
    expect(mostra("2027-01-06", "2027-01-06", "2027-01-06")).toHaveTextContent("Solo mercoledì 6 gennaio");
  });
});

describe("il nome di un volantino dentro una frase", () => {
  const frase = (...nomi: string[]) => `Anche${volantiniNellaFrase(nomi.map(nome => ({ nome }))).map(({ prima, nome }) => prima + nome).join("")}`;

  it("un volantino senza titolo si chiama con il suo periodo, uno con un titolo com'è scritto", () => {
    expect(frase("Dal 17 al 29 dicembre")).toBe("Anche nel volantino dal 17 al 29 dicembre");
    expect(frase("Buone Feste")).toBe("Anche in Buone Feste");
    expect(frase("Dal mare alla tavola")).toBe("Anche in Dal mare alla tavola");
  });

  it("più volantini stanno in una frase sola, prima quelli con un titolo", () => {
    expect(frase("Dal 26 al 31 dicembre", "Dal 17 al 29 dicembre")).toBe("Anche nei volantini dal 26 al 31 dicembre e dal 17 al 29 dicembre");
    expect(frase("L'8 marzo", "Festa della donna")).toBe("Anche in Festa della donna e nel volantino l'8 marzo");
  });

  it("riconosce ogni periodo che nomeDelVolantino scrive", () => {
    const giorni = Array.from({ length: 31 }, (_, indice) => `2027-01-${String(indice + 1).padStart(2, "0")}`);
    for (const giorno of giorni) {
      for (const [dal, al] of [[giorno, giorno], [giorno, "2027-01-31"], [giorno, "2027-02-11"], ["2026-12-08", giorno]]) {
        expect(nomeNellaFrase(nomeDelVolantino(null, dal, al))).toBe(testoPeriodo(dal, al));
      }
    }
  });
});
