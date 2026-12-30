// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { isScontoGigante, Prezzo, testoPerChi, testoSconto } from "./Prezzo";

describe("testoSconto", () => {
  it.each([
    [40, "-40%"],
    [32.03, "-32%"],
    [27.89, "-27%"],
    [99.99, "-99%"],
    [100, "-100%"],
    [0.5, null],
    [0, null],
    [null, null],
  ])("%s si scrive %s: mai uno sconto più alto del vero", (sconto, atteso) => {
    expect(testoSconto(sconto)).toBe(atteso);
  });
});

describe("isScontoGigante", () => {
  it("solo un numero intero di due cifre", () => {
    expect([1, 40, 99].every(isScontoGigante)).toBe(true);
    expect([0, 0.5, 27.89, 100].some(isScontoGigante)).toBe(false);
  });
});

describe("testoPerChi", () => {
  it.each([
    [false, null, ""],
    [true, null, " con la carta"],
    [false, "50", " con i punti (50)"],
    [true, "50", " con la carta e i punti (50)"],
  ])("carta %s, punti %s", (conCarta, punti, atteso) => {
    expect(testoPerChi({ conCarta, punti })).toBe(atteso);
  });
});

describe("Prezzo", () => {
  const cifre = (prezzo: number) => render(<Prezzo prezzo={prezzo} unita="pezzo" className="text-5xl" />).container.querySelector('[aria-hidden="true"]');

  it("un prezzo lungo si stringe per stare nello stesso posto, e chi ascolta lo sente intero", () => {
    expect(cifre(999.9)).not.toHaveClass("text-[.85em]");
    expect(cifre(1299)).toHaveClass("text-[.85em]");
    expect(cifre(12999)).toHaveClass("text-[.7em]");
    expect(cifre(1299)?.parentElement).toHaveTextContent("1.299,00 € al pezzo");
  });
});
