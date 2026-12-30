// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImmagineStampata } from "./Foglio";

const mostra = () => render(<ImmagineStampata src="/offerte/immagini/k1/1/miniatura" alt="Pagina" className="h-full" />);

describe("ImmagineStampata", () => {
  afterEach(() => vi.restoreAllMocks());

  it("se non arriva diventa trasparente e tiene il suo posto", () => {
    mostra();
    const immagine = screen.getByRole("img", { name: "Pagina" });
    expect(immagine).not.toHaveClass("opacity-0");
    fireEvent.error(immagine);
    expect(immagine).toHaveClass("opacity-0", "h-full");
  });

  it("vale anche se era già fallita quando la pagina si aggancia", () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    mostra();
    expect(screen.getByRole("img", { name: "Pagina" })).toHaveClass("opacity-0");
  });

  it("un'immagine arrivata prima dell'aggancio resta in vista", () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(520);
    mostra();
    expect(screen.getByRole("img", { name: "Pagina" })).not.toHaveClass("opacity-0");
  });
});
