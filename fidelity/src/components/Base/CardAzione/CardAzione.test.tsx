// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import CardAzione from ".";

describe("CardAzione", () => {
  it("con to è un link alla pagina", () => {
    render(
      <MemoryRouter>
        <CardAzione to="/ods-in-corso">Ordini in corso</CardAzione>
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: "Ordini in corso" })).toHaveAttribute("href", "/ods-in-corso");
  });

  it("con onClick è un pulsante che non invia i form", async () => {
    const onClick = vi.fn();
    render(<CardAzione onClick={onClick}>Kit manuale</CardAzione>);

    const card = screen.getByRole("button", { name: "Kit manuale" });
    expect(card).toHaveAttribute("type", "button");
    await userEvent.click(card);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("disattivata non esegue l'azione", async () => {
    const onClick = vi.fn();
    render(
      <CardAzione onClick={onClick} disabled>
        Kit manuale
      </CardAzione>
    );

    await userEvent.click(screen.getByRole("button", { name: "Kit manuale" }));
    expect(onClick).not.toHaveBeenCalled();
  });
});
