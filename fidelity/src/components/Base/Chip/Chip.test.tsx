// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Chip from ".";

describe("Chip", () => {
  it("come filtro è un pulsante con lo stato acceso o spento", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Chip etichetta="Toscana" onClick={onClick} />);

    const filtro = screen.getByRole("button", { name: "Toscana" });
    expect(filtro).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(filtro);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<Chip etichetta="Toscana" onClick={onClick} selezionato />);
    expect(screen.getByRole("button", { name: "Toscana" })).toHaveAttribute("aria-pressed", "true");
  });

  it("mostra il conteggio nel formato dei numeri italiano", () => {
    render(<Chip etichetta="Punti vendita" conteggio={1250} onClick={vi.fn()} />);

    expect(screen.getByRole("button")).toHaveTextContent("Punti vendita1.250");
  });

  it("un filtro attivo si toglie con il comando che ne dice il nome", async () => {
    const onRimuovi = vi.fn();
    render(<Chip etichetta="Canale: Iper" etichettaRimuovi="Canale Iper" onRimuovi={onRimuovi} />);

    await userEvent.click(screen.getByRole("button", { name: "Rimuovi filtro Canale Iper" }));
    expect(onRimuovi).toHaveBeenCalledTimes(1);
  });

  it("senza etichettaRimuovi il nome del comando è l'etichetta", () => {
    render(<Chip etichetta="Iper" onRimuovi={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Rimuovi filtro Iper" })).toBeInTheDocument();
  });
});
