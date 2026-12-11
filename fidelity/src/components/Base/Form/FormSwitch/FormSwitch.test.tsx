// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FormSwitch from ".";

const interruttore = (nome: string) => screen.getByRole("checkbox", { name: nome }) as HTMLInputElement;

describe("FormSwitch.Input", () => {
  it("con misto l'interruttore è indeterminato e dice aria-checked mixed", () => {
    render(<FormSwitch.Input type="checkbox" aria-label="Tutte le aree" misto checked={false} onChange={() => {}} />);

    expect(interruttore("Tutte le aree").indeterminate).toBe(true);
    expect(interruttore("Tutte le aree")).toHaveAttribute("aria-checked", "mixed");
    expect(interruttore("Tutte le aree")).toBePartiallyChecked();
  });

  it("nello stato misto il cursore sta a metà, il binario è primario al 50% e la lineetta del plugin forms non c'è", () => {
    render(<FormSwitch.Input type="checkbox" aria-label="Tutte le aree" misto checked={false} onChange={() => {}} />);

    expect(interruttore("Tutte le aree")).toHaveClass(
      "before:indeterminate:translate-x-2",
      "indeterminate:text-primary/50",
      "indeterminate:bg-none"
    );
  });

  it("acceso e spento restano come prima, senza stato misto", () => {
    render(
      <>
        <FormSwitch.Input type="checkbox" aria-label="Acceso" checked onChange={() => {}} />
        <FormSwitch.Input type="checkbox" aria-label="Spento" checked={false} onChange={() => {}} />
      </>
    );

    expect(interruttore("Acceso")).toBeChecked();
    expect(interruttore("Acceso").indeterminate).toBe(false);
    expect(interruttore("Acceso")).not.toHaveAttribute("aria-checked");
    expect(interruttore("Spento")).not.toBeChecked();
    expect(interruttore("Spento")).not.toBePartiallyChecked();
  });

  it("quando misto torna falso l'interruttore riprende il suo stato", () => {
    const { rerender } = render(<FormSwitch.Input type="checkbox" aria-label="Aree" misto checked={false} onChange={() => {}} />);

    rerender(<FormSwitch.Input type="checkbox" aria-label="Aree" checked={false} onChange={() => {}} />);

    expect(interruttore("Aree").indeterminate).toBe(false);
    expect(interruttore("Aree")).not.toHaveAttribute("aria-checked");
    expect(interruttore("Aree")).not.toBeChecked();
  });

  it("inoltra il ref all'input", () => {
    const ref = createRef<HTMLInputElement>();
    render(<FormSwitch.Input ref={ref} type="checkbox" aria-label="Notifiche" />);

    expect(ref.current).toBe(interruttore("Notifiche"));
  });
});
