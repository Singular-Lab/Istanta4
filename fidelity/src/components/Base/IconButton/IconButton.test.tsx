// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import IconButton from ".";

describe("IconButton", () => {
  it("ha come nome accessibile l'etichetta e non invia i form", () => {
    const onClick = vi.fn();
    render(<IconButton icona="Trash2" etichetta="Elimina" onClick={onClick} />);

    const pulsante = screen.getByRole("button", { name: "Elimina" });
    fireEvent.click(pulsante);

    expect(pulsante).toHaveAttribute("type", "button");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("mostra l'etichetta come suggerimento al focus da tastiera, senza leggerla due volte", async () => {
    render(<IconButton icona="Pencil" etichetta="Modifica" />);

    await userEvent.tab();
    const pulsante = screen.getByRole("button", { name: "Modifica" });
    expect(pulsante).toHaveFocus();
    expect(await screen.findByText("Modifica")).toBeInTheDocument();
    // Il suggerimento ripete il nome: non deve diventare anche una descrizione
    expect(pulsante).not.toHaveAttribute("aria-describedby");
  });

  it("durante il caricamento è disattivato e segnato come occupato", () => {
    const onClick = vi.fn();
    render(<IconButton icona="Save" etichetta="Salva" loading onClick={onClick} />);

    const pulsante = screen.getByRole("button", { name: "Salva" });
    fireEvent.click(pulsante);

    expect(pulsante).toBeDisabled();
    expect(pulsante).toHaveAttribute("aria-busy", "true");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("premuto imposta aria-pressed", () => {
    render(<IconButton icona="LayoutGrid" etichetta="Vista a griglia" premuto />);

    expect(screen.getByRole("button", { name: "Vista a griglia" })).toHaveAttribute("aria-pressed", "true");
  });
});
