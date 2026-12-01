// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import GruppoCardSelezionabili from ".";

const OPZIONI = [
  { valore: "email", titolo: "Email e password", descrizione: "Accesso con le credenziali" },
  { valore: "ad", titolo: "Microsoft Entra ID", descrizione: "Accesso aziendale" },
  { valore: "otp", titolo: "Codice monouso", disabilitata: true },
];

function Gruppo({ onChange = vi.fn() }: { onChange?: (valore: string) => void }) {
  const [valore, setValore] = useState<string>("email");
  return (
    <GruppoCardSelezionabili
      etichetta="Metodo di accesso"
      opzioni={OPZIONI}
      valore={valore}
      onChange={(nuovo) => {
        setValore(nuovo);
        onChange(nuovo);
      }}
    />
  );
}

describe("GruppoCardSelezionabili", () => {
  it("è un gruppo radio con il nome del gruppo e la scelta corrente", () => {
    render(<Gruppo />);

    expect(screen.getByRole("radiogroup", { name: "Metodo di accesso" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Email e password" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Microsoft Entra ID" })).toHaveAttribute("aria-checked", "false");
  });

  it("si sceglie con un click sulla card", async () => {
    const onChange = vi.fn();
    render(<Gruppo onChange={onChange} />);

    await userEvent.click(screen.getByText("Microsoft Entra ID"));

    expect(onChange).toHaveBeenCalledWith("ad");
    expect(screen.getByRole("radio", { name: "Microsoft Entra ID" })).toHaveAttribute("aria-checked", "true");
  });

  it("si sceglie con le frecce, saltando le opzioni disattivate", async () => {
    const onChange = vi.fn();
    render(<Gruppo onChange={onChange} />);

    await userEvent.tab();
    expect(screen.getByRole("radio", { name: "Email e password" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(onChange).toHaveBeenLastCalledWith("ad");
    await userEvent.keyboard("{ArrowDown}");
    // L'opzione disattivata viene saltata: si torna alla prima
    expect(onChange).toHaveBeenLastCalledWith("email");
  });
});
