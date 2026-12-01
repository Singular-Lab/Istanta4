// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import SceltaFile from ".";

describe("SceltaFile", () => {
  it("il pulsante apre la scelta dei file e passa i file scelti", async () => {
    const onScelta = vi.fn();
    render(<SceltaFile etichetta="Carica logo" accept="image/*" onScelta={onScelta} />);

    const campo = screen.getByTestId("scelta-file-campo") as HTMLInputElement;
    const apri = vi.spyOn(campo, "click");
    await userEvent.click(screen.getByRole("button", { name: "Carica logo" }));
    expect(apri).toHaveBeenCalledTimes(1);
    expect(campo).toHaveAttribute("accept", "image/*");

    const logo = new File(["x"], "logo.png", { type: "image/png" });
    fireEvent.change(campo, { target: { files: [logo] } });
    expect(onScelta).toHaveBeenCalledWith([logo]);
  });

  it("il campo file del browser non entra nell'ordine del tab", () => {
    render(<SceltaFile etichetta="Carica" onScelta={vi.fn()} />);

    expect(screen.getByTestId("scelta-file-campo")).toHaveAttribute("tabindex", "-1");
  });

  it("in caricamento il pulsante è disattivato", () => {
    render(<SceltaFile etichetta="Carica" loading onScelta={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Carica" })).toBeDisabled();
  });

  it("mostra i file scelti e li toglie uno per uno", async () => {
    const onRimuovi = vi.fn();
    render(<SceltaFile etichetta="Allega" onScelta={vi.fn()} selezionati={["a.pdf", "b.pdf"]} onRimuovi={onRimuovi} />);

    expect(screen.getByRole("list", { name: "File scelti" })).toHaveTextContent("a.pdfb.pdf");
    await userEvent.click(screen.getByRole("button", { name: "Togli b.pdf" }));
    expect(onRimuovi).toHaveBeenCalledWith(1);
  });

  it("collega il testo d'aiuto al pulsante", () => {
    render(<SceltaFile etichetta="Carica" aiuto="PNG o SVG, massimo 2 MB" onScelta={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Carica" })).toHaveAccessibleDescription("PNG o SVG, massimo 2 MB");
  });

  it("etichettaAccessibile dà al pulsante un nome più preciso del testo visibile", () => {
    render(<SceltaFile etichetta="Sostituisci" etichettaAccessibile="Sostituisci il logo 2" onScelta={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Sostituisci il logo 2" })).toBeInTheDocument();
  });
});
