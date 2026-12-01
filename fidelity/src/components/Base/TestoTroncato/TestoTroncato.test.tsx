// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import TestoTroncato from ".";

// jsdom non impagina: le misure del testo si simulano sul prototipo
function simulaLarghezze(scrollWidth: number, clientWidth: number) {
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(scrollWidth);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(clientWidth);
}

describe("TestoTroncato", () => {
  afterEach(() => vi.restoreAllMocks());

  it("il testo intero resta nel DOM", () => {
    simulaLarghezze(100, 100);
    render(<TestoTroncato testo="POP_A4_PROMO_S&S_FLUSSO_1" />);

    expect(screen.getByText("POP_A4_PROMO_S&S_FLUSSO_1")).toHaveClass("truncate");
  });

  it("mostra il suggerimento solo quando il testo è tagliato", async () => {
    simulaLarghezze(300, 120);
    render(<TestoTroncato testo="POP_STOPPER_PETSTORE_FLUSSO_1" />);

    await userEvent.hover(screen.getByText("POP_STOPPER_PETSTORE_FLUSSO_1"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("POP_STOPPER_PETSTORE_FLUSSO_1");
  });

  it("senza taglio non mostra il suggerimento", async () => {
    simulaLarghezze(80, 120);
    render(<TestoTroncato testo="A4" />);

    await userEvent.hover(screen.getByText("A4"));
    // Si aspetta oltre il ritardo del suggerimento
    await new Promise((fine) => setTimeout(fine, 400));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("su più righe usa il limite di righe", () => {
    simulaLarghezze(100, 100);
    render(<TestoTroncato testo="Descrizione lunga" righe={2} />);

    expect(screen.getByText("Descrizione lunga")).toHaveClass("line-clamp-2");
  });
});
