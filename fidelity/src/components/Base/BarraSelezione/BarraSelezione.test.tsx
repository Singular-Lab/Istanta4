// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Button from "../Button";
import BarraSelezione from ".";

describe("BarraSelezione", () => {
  it("annuncia il conteggio con il nome giusto e mostra i comandi", () => {
    render(
      <BarraSelezione selezionati={3} nomi={["vino selezionato", "vini selezionati"]} dettaglio="2 senza approfondimento">
        <Button size="sm">Genera 2</Button>
      </BarraSelezione>
    );

    expect(screen.getByRole("status")).toHaveTextContent("3 vini selezionati");
    expect(screen.getByText("2 senza approfondimento")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Genera 2" })).toBeInTheDocument();
  });

  it("al singolare con una voce", () => {
    render(<BarraSelezione selezionati={1} nomi={["file selezionato", "file selezionati"]} />);

    expect(screen.getByRole("status")).toHaveTextContent("1 file selezionato");
  });

  it("senza selezione non compare", () => {
    const { container } = render(<BarraSelezione selezionati={0} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("il comando per annullare toglie la selezione", async () => {
    const onAnnulla = vi.fn();
    render(<BarraSelezione selezionati={4} riepilogo="Selezionati tutti i 240 file" onAnnulla={onAnnulla} />);

    expect(screen.getByRole("status")).toHaveTextContent("Selezionati tutti i 240 file");
    await userEvent.click(screen.getByRole("button", { name: "Annulla la selezione" }));

    expect(onAnnulla).toHaveBeenCalledTimes(1);
  });
});
