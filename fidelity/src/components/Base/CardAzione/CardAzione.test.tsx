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

  it("come filtro segna lo stato premuto e dice che apre un pannello", () => {
    render(
      <>
        <CardAzione onClick={vi.fn()} aria-pressed>
          Da revisionare
        </CardAzione>
        <CardAzione onClick={vi.fn()} aria-haspopup="dialog">
          Latte intero
        </CardAzione>
      </>
    );

    expect(screen.getByRole("button", { name: "Da revisionare" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Latte intero" })).toHaveAttribute("aria-haspopup", "dialog");
  });

  it("segna la tessera corrente con aria-current, anche come link", () => {
    render(
      <MemoryRouter>
        <CardAzione to="/menabo?pagina=3" aria-current="page">
          Pagina 3
        </CardAzione>
        <CardAzione onClick={vi.fn()} aria-current>
          Pagina 4
        </CardAzione>
        <CardAzione onClick={vi.fn()}>Pagina 5</CardAzione>
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: "Pagina 3" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Pagina 4" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Pagina 5" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("button", { name: "Pagina 5" })).not.toHaveAttribute("aria-pressed");
  });
});
