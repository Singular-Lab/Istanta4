// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import MostraTutte from ".";

function Elenco({ voci }: { voci: number }) {
  const [aperto, setAperto] = useState(false);
  const visibili = aperto ? voci : Math.min(voci, 3);
  return (
    <>
      <ul id="elenco">
        {Array.from({ length: visibili }, (_, i) => (
          <li key={i}>Voce {i + 1}</li>
        ))}
      </ul>
      <MostraTutte totale={voci} aperto={aperto} onCambia={setAperto} iniziali={3} controlla="elenco" />
    </>
  );
}

describe("MostraTutte", () => {
  it("allunga e riaccorcia l'elenco, con aria-expanded e aria-controls", async () => {
    render(<Elenco voci={12} />);

    const comando = screen.getByRole("button", { name: "Mostra tutti (12)" });
    expect(comando).toHaveAttribute("aria-expanded", "false");
    expect(comando).toHaveAttribute("aria-controls", "elenco");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    await userEvent.click(comando);
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    expect(screen.getByRole("button", { name: "Mostra meno" })).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(screen.getByRole("button", { name: "Mostra meno" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("non compare se l'elenco sta tutto nelle voci iniziali", () => {
    render(<Elenco voci={3} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("accetta testi propri", () => {
    render(
      <MostraTutte totale={40} aperto={false} onCambia={() => {}} iniziali={10} etichettaChiuso="Mostra tutte le 40 referenze" />
    );

    expect(screen.getByRole("button", { name: "Mostra tutte le 40 referenze" })).toBeInTheDocument();
  });
});
