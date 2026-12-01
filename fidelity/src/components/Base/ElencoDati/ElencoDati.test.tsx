// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ElencoDati from ".";

describe("ElencoDati", () => {
  it("è una lista di definizioni con etichetta e valore in coppia", () => {
    const { container } = render(
      <ElencoDati
        voci={[
          { etichetta: "Formato", valore: "A4" },
          { etichetta: "Quantità", valore: 12 },
        ]}
      />
    );

    const termini = container.querySelectorAll("dl dt");
    const valori = container.querySelectorAll("dl dd");
    expect([...termini].map((t) => t.textContent)).toEqual(["Formato", "Quantità"]);
    expect([...valori].map((v) => v.textContent)).toEqual(["A4", "12"]);
  });

  it("mostra N/D per i valori mancanti, ma non per lo zero", () => {
    render(
      <ElencoDati
        voci={[
          { etichetta: "Scadenza", valore: null },
          { etichetta: "Note", valore: "" },
          { etichetta: "Export", valore: 0 },
        ]}
      />
    );

    expect(screen.getAllByText("N/D")).toHaveLength(2);
    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("nella disposizione a righe allinea i valori a destra", () => {
    const { container } = render(<ElencoDati disposizione="righe" voci={[{ etichetta: "Totale", valore: "1.250" }]} />);

    expect(container.querySelector("dd")).toHaveClass("text-right", "tabular-nums");
  });

  it("valoriInEvidenza mette i valori in medium e aria-label dà il nome al gruppo", () => {
    const { container } = render(<ElencoDati aria-label="Prezzi" valoriInEvidenza voci={[{ etichetta: "Prezzo", valore: "2,49 €" }]} />);

    expect(container.querySelector("dl")).toHaveAttribute("aria-label", "Prezzi");
    expect(container.querySelector("dd")).toHaveClass("font-medium");
  });
});
