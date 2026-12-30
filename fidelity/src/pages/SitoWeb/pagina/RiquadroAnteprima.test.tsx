// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { RiquadroAnteprima } from "./RiquadroAnteprima";

// La pagina del sito in un documento a parte: i collegamenti non la portano fuori e la sezione scelta va in vista.

const PAGINA = (
  <>
    <a href="/offerte/altrove">Un altro volantino</a>
    <a href="#cantina">Cantina</a>
    <section id="cantina" data-sezione="g-1">
      Le offerte
    </section>
  </>
);
const documento = async () => {
  const riquadro = screen.getByTitle<HTMLIFrameElement>("Anteprima del sito");
  await waitFor(() => expect(riquadro.contentDocument?.querySelector("section")).not.toBeNull());
  return riquadro.contentDocument!;
};

describe("RiquadroAnteprima", () => {
  it("un collegamento non porta fuori; un punto della pagina si raggiunge", async () => {
    render(<RiquadroAnteprima larghezza="telefono">{PAGINA}</RiquadroAnteprima>);
    const dentro = await documento();
    const scorri = vi.fn();
    dentro.getElementById("cantina")!.scrollIntoView = scorri;

    // fireEvent restituisce false quando il clic è stato fermato
    expect(fireEvent.click(within(dentro.body).getByRole("link", { name: "Un altro volantino" }))).toBe(false);
    expect(scorri).not.toHaveBeenCalled();
    expect(fireEvent.click(within(dentro.body).getByRole("link", { name: "Cantina" }))).toBe(false);
    expect(scorri).toHaveBeenCalledOnce();
  });

  it("porta in vista la sezione ogni volta che la si chiede, anche la stessa", async () => {
    const { rerender } = render(<RiquadroAnteprima larghezza="schermo">{PAGINA}</RiquadroAnteprima>);
    const scorri = vi.fn();
    (await documento()).getElementById("cantina")!.scrollIntoView = scorri;
    const chiedi = (id: string) =>
      rerender(
        <RiquadroAnteprima larghezza="schermo" sezione={{ id }}>
          {PAGINA}
        </RiquadroAnteprima>
      );
    chiedi("g-1");
    chiedi("g-1");
    expect(scorri).toHaveBeenCalledTimes(2);
    chiedi("g-9");
    expect(scorri).toHaveBeenCalledTimes(2);
  });

  it("una sezione che nella pagina non c'è ancora va in vista quando arriva, una volta sola", async () => {
    const chiesta = { id: "g-2" };
    const con = (pagina: ReactNode) => (
      <RiquadroAnteprima larghezza="schermo" sezione={chiesta}>
        {pagina}
      </RiquadroAnteprima>
    );
    const scorri = vi.fn();
    const DISPENSA = (
      <section
        data-sezione="g-2"
        ref={nodo => {
          if (nodo) nodo.scrollIntoView = scorri;
        }}
      />
    );
    const { rerender } = render(con(PAGINA));
    await documento();
    expect(scorri).not.toHaveBeenCalled();
    rerender(con(DISPENSA));
    expect(scorri).toHaveBeenCalledOnce();
    rerender(con(DISPENSA));
    expect(scorri).toHaveBeenCalledOnce();
  });
});
