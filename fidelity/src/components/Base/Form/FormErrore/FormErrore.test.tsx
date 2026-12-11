// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FormErrore from ".";

describe("FormErrore", () => {
  it("mostra il messaggio con l'id da collegare al campo", () => {
    render(
      <>
        <input aria-label="Canali" aria-describedby="canali-errore" aria-invalid />
        <FormErrore id="canali-errore">Scegli almeno un canale</FormErrore>
      </>
    );

    expect(screen.getByRole("textbox", { name: "Canali" })).toHaveAccessibleDescription("Scegli almeno un canale");
  });

  it("senza messaggio non lascia spazio vuoto", () => {
    const { container } = render(
      <>
        <FormErrore />
        <FormErrore>{""}</FormErrore>
        <FormErrore>{false}</FormErrore>
      </>
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("con role alert si annuncia appena compare", () => {
    render(<FormErrore role="alert">Il file non è un PDF</FormErrore>);

    expect(screen.getByRole("alert")).toHaveTextContent("Il file non è un PDF");
  });
});
