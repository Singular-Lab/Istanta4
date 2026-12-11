// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FormCheck from ".";

const casella = (nome: string) => screen.getByRole("checkbox", { name: nome }) as HTMLInputElement;

describe("FormCheck.Input", () => {
  it("con misto la casella è indeterminata e dice aria-checked mixed", () => {
    render(<FormCheck.Input type="checkbox" aria-label="Seleziona la pagina" misto checked={false} onChange={() => {}} />);

    expect(casella("Seleziona la pagina").indeterminate).toBe(true);
    expect(casella("Seleziona la pagina")).toHaveAttribute("aria-checked", "mixed");
    expect(casella("Seleziona la pagina")).toBePartiallyChecked();
    // La casella tiene la lineetta del plugin forms: niente regole dell'interruttore
    expect(casella("Seleziona la pagina")).not.toHaveClass("indeterminate:bg-none");
  });

  it("quando misto torna falso la casella non è più indeterminata", () => {
    const { rerender } = render(<FormCheck.Input type="checkbox" aria-label="Pagina" misto checked={false} onChange={() => {}} />);
    expect(casella("Pagina").indeterminate).toBe(true);

    rerender(<FormCheck.Input type="checkbox" aria-label="Pagina" misto={false} checked onChange={() => {}} />);

    expect(casella("Pagina").indeterminate).toBe(false);
    expect(casella("Pagina")).not.toHaveAttribute("aria-checked");
    expect(casella("Pagina")).toBeChecked();
  });

  it("selezionata e non selezionata restano come prima, senza aria-checked", () => {
    render(
      <>
        <FormCheck.Input type="checkbox" aria-label="Scelta" checked onChange={() => {}} />
        <FormCheck.Input type="checkbox" aria-label="Non scelta" checked={false} onChange={() => {}} />
      </>
    );

    expect(casella("Scelta")).toBeChecked();
    expect(casella("Scelta")).not.toHaveAttribute("aria-checked");
    expect(casella("Non scelta")).not.toBeChecked();
    expect(casella("Non scelta")).not.toBePartiallyChecked();
    expect(casella("Non scelta").indeterminate).toBe(false);
  });

  it("un clic sulla casella mista la seleziona", () => {
    const scelte: boolean[] = [];
    render(
      <FormCheck.Input type="checkbox" aria-label="Pagina" misto checked={false} onChange={(evento) => scelte.push(evento.target.checked)} />
    );

    fireEvent.click(casella("Pagina"));

    expect(scelte).toEqual([true]);
  });

  it("inoltra il ref all'input, come oggetto o come funzione", () => {
    const ref = createRef<HTMLInputElement>();
    let daFunzione: HTMLInputElement | null = null;
    render(
      <>
        <FormCheck.Input ref={ref} type="checkbox" aria-label="Con oggetto" />
        <FormCheck.Input
          ref={(nodo) => {
            daFunzione = nodo;
          }}
          type="radio"
          aria-label="Con funzione"
        />
      </>
    );

    expect(ref.current).toBe(casella("Con oggetto"));
    expect(daFunzione).toBe(screen.getByRole("radio", { name: "Con funzione" }));
  });
});
