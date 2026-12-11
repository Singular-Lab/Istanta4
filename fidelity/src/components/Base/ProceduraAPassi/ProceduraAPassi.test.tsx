// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import ProceduraAPassi, { IndicatorePassi } from ".";

const PASSI = [{ titolo: "Dati essenziali" }, { titolo: "Lista file" }];

function Procedura({ onInvia }: { onInvia: () => void }) {
  const [passo, setPasso] = useState(0);
  return (
    <form
      onSubmit={(evento) => {
        evento.preventDefault();
        onInvia();
      }}
    >
      <ProceduraAPassi
        passi={PASSI}
        passoCorrente={passo}
        onSuccessivo={() => setPasso((p) => p + 1)}
        onPrecedente={() => setPasso((p) => p - 1)}
        etichettaInvio="Crea kit design"
      >
        <p>Contenuto del passo {passo + 1}</p>
      </ProceduraAPassi>
    </form>
  );
}

describe("ProceduraAPassi", () => {
  it("passa al passo successivo, torna indietro e all'ultimo passo invia il form", async () => {
    const onInvia = vi.fn();
    render(<Procedura onInvia={onInvia} />);

    expect(screen.queryByRole("button", { name: "Precedente" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Successivo" }));
    expect(await screen.findByText("Contenuto del passo 2")).toBeInTheDocument();
    expect(onInvia).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Crea kit design" }));
    expect(onInvia).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Precedente" }));
    expect(await screen.findByRole("button", { name: "Successivo" })).toBeInTheDocument();
  });
});

describe("IndicatorePassi", () => {
  it("segna il passo corrente con aria-current e dice quelli completati", () => {
    render(<IndicatorePassi passi={[...PASSI, { titolo: "Riepilogo" }]} passoCorrente={1} />);

    const passi = within(screen.getByRole("navigation", { name: "Passi della procedura" })).getAllByRole("listitem");
    expect(passi).toHaveLength(3);
    expect(passi[0]).toHaveTextContent("Dati essenziali (completato)");
    expect(within(passi[1]).getByText("Lista file").closest("[aria-current]")).toHaveAttribute("aria-current", "step");
    expect(passi[2].querySelector("[aria-current]")).toBeNull();
  });
});
