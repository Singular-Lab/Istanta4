// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { OffertaInPagina } from "../../lib/sitoWeb/tipi";
import { idDiProva, offertaDiProva, paginaDiProva } from "./datiDiProva";
import { SfogliabileSito } from "./SfogliabileSito";

// jsdom non implementa ResizeObserver, usato dal palco
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const mostra = (offerte: OffertaInPagina[] = [], pagina = 1) => {
  const azioni = { onPagina: vi.fn(), onOfferta: vi.fn() };
  render(<SfogliabileSito volantino={paginaDiProva().volantino} offerte={offerte} pagina={pagina} scelta={null} {...azioni} />);
  return azioni;
};

describe("SfogliabileSito", () => {
  it("si gira da tastiera appena aperto, e con i pulsanti", () => {
    const { onPagina } = mostra();
    const pagine = screen.getByRole("region", { name: "Pagine del volantino" });
    expect(pagine).toHaveFocus();

    fireEvent.keyDown(pagine, { key: "ArrowRight" });
    expect(onPagina).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole("button", { name: "Pagina successiva" }));
    expect(onPagina).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Pagina precedente" })).toBeDisabled();
  });

  it("i comandi sono bersagli da 44 pixel", () => {
    mostra();
    const comandi = within(screen.getByRole("group", { name: "Comandi del volantino" })).getAllByRole("button");
    expect(comandi).toHaveLength(4);
    for (const comando of comandi) expect(comando).toHaveClass("h-11", "w-11");
  });

  it("un tocco sul box apre la sua offerta, anche se non è fra quelle del giorno", () => {
    const { onOfferta } = mostra([offertaDiProva(1, { dal: "2027-01-05" })]);
    const box = within(screen.getByRole("group", { name: "Pagina 1" })).getByRole("button", { name: "Prodotto 1, 1,99 € al pezzo" });
    expect(box).toHaveStyle({ left: "10%", top: "10%", width: "40%", height: "20%" });
    fireEvent.click(box);
    expect(onOfferta).toHaveBeenCalledWith(idDiProva(1));
  });

  it("finché l'immagine di una pagina non arriva, o se manca, si legge il suo numero", () => {
    mostra();
    const pagina = screen.getByRole("group", { name: "Pagina 1" });
    expect(pagina.firstElementChild).toHaveTextContent("1");
    expect(pagina.querySelector("img")).toHaveClass("invisible");
  });

  it("un box senza riquadro non si tocca", () => {
    mostra([offertaDiProva(1, { posizioni: [{ pagina: 1, riquadro: null }] })]);
    expect(within(screen.getByRole("group", { name: "Pagina 1" })).queryByRole("button")).not.toBeInTheDocument();
  });
});
