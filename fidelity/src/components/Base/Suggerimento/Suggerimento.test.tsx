// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import Suggerimento from ".";

describe("Suggerimento", () => {
  it("compare al passaggio del puntatore e sparisce uscendo", async () => {
    render(
      <Suggerimento testo="Scarica il PDF">
        <button type="button">PDF</button>
      </Suggerimento>
    );

    await userEvent.hover(screen.getByRole("button", { name: "PDF" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Scarica il PDF");

    await userEvent.unhover(screen.getByRole("button", { name: "PDF" }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("compare al focus da tastiera e si chiude con Esc", async () => {
    render(
      <Suggerimento testo="Ricarica">
        <button type="button">R</button>
      </Suggerimento>
    );

    await userEvent.tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Ricarica");

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "R" })).toHaveFocus();
  });

  it("con descrive il testo diventa la descrizione dell'elemento", () => {
    render(
      <Suggerimento testo="Un giorno avanti" descrive>
        <button type="button">1g</button>
      </Suggerimento>
    );

    expect(screen.getByRole("button", { name: "1g" })).toHaveAccessibleDescription("Un giorno avanti");
  });

  it("disattivato non compare e mantiene i gestori dell'elemento", async () => {
    let entrate = 0;
    render(
      <Suggerimento testo="Nascosto" disattivato>
        <span onMouseEnter={() => entrate++}>Testo</span>
      </Suggerimento>
    );

    await userEvent.hover(screen.getByText("Testo"));
    await new Promise((fine) => setTimeout(fine, 400));

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(entrate).toBe(1);
  });
});
