// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FORME_CAPITOLO } from "../../lib/sitoWeb/regia/tipi";
import type { OffertaInPagina } from "../../lib/sitoWeb/tipi";
import type { FormaPagina } from "../../lib/sitoWeb/veste/tipi";
import { Capitolo, type SezioneCapitolo } from "./Capitolo";
import { capitoloDiProva, immagineDiProva, offertaDiProva, offerteDiProva, vesteDiProva } from "./datiDiProva";

const FONDO = { tinta: "#2f7d2a", testo: "#ffffff" };

const mostra = (capitolo: Partial<SezioneCapitolo>, offerte: OffertaInPagina[], forma: FormaPagina = "grande") =>
  render(
    <Capitolo
      capitolo={capitoloDiProva("uno", offerte, { titolo: "Frutta e verdura", ...capitolo })}
      offerte={offerte}
      contesto={{ baseImmagini: "/offerte/immagini/k1/0123456789abcdef", forma, inLista: new Set(), onApri: vi.fn(), onLista: vi.fn() }}
      indice={0}
      veste={vesteDiProva({ forma })}
      prezzo="#b91c1c"
    />
  ).container;
const nomi = () => screen.getAllByRole("link").map(({ textContent }) => textContent);

describe.each(FORME_CAPITOLO)("Capitolo nella forma %s", forma => {
  it("ha il suo titolo scritto e tutte le offerte nell'ordine dato", () => {
    const offerte = offerteDiProva(14);
    const contenitore = mostra({ forma, fondo: FONDO, testo: "La nostra selezione\nScelta ogni giorno" }, offerte);

    expect(screen.getByRole("heading", { level: 2, name: "Frutta e verdura" })).toBeInTheDocument();
    // Anche quelle dietro "Tutte le offerte" sono gia' nella pagina
    expect(Array.from(contenitore.querySelectorAll("h3")).map(nome => nome.textContent)).toEqual(offerte.map(({ nome }) => nome));
  });

  it("con la testata disegnata il titolo ne è il testo alternativo, e lo spazio è riservato", () => {
    mostra({ forma, fondo: FONDO, testata: { ...immagineDiProva("testata"), suBianco: true }, testo: "Una riga" }, offerteDiProva(1));
    const testata = within(screen.getByRole("heading", { level: 2 })).getByRole("img", { name: "Frutta e verdura" });
    expect(testata).toHaveAttribute("width", "1200");
    expect(testata).toHaveAttribute("height", "400");
  });
});

describe("Capitolo", () => {
  it("racconto e cedola portano il testo della GDO: la prima riga fa da titolo", () => {
    for (const forma of ["racconto", "cedola"] as const) {
      const contenitore = mostra({ forma, testo: "La nostra selezione\nScelta ogni giorno" }, offerteDiProva(2));
      expect(within(contenitore).getByText("La nostra selezione")).toBeInTheDocument();
      expect(within(contenitore).getByText("Scelta ogni giorno")).toBeInTheDocument();
    }
  });

  it("le schede prendono la tinta del capitolo, e senza una sua quella della pagina", () => {
    const tinta = (contenitore: HTMLElement) => (contenitore.firstElementChild as HTMLElement).style.getPropertyValue("--sito-tinta");
    expect(tinta(mostra({ fondo: FONDO }, offerteDiProva(1)))).toBe("#2f7d2a");
    expect(tinta(mostra({}, offerteDiProva(1)))).toBe("#1d3f72");
  });

  it("in una promozione a percentuale si sceglie uno sconto, e toccandolo ancora tornano tutte", () => {
    const offerte = [50, 50, 50, 30, 30, 30, 10].map((sconto, indice) => offertaDiProva(indice + 1, { sconto }));
    mostra({ forma: "protagonista" }, offerte, "percentuale");
    const scala = within(screen.getByRole("group", { name: "Scegli lo sconto" }));
    // Uno sconto con una sola offerta non e' un gruppo
    expect(scala.getAllByRole("button").map(({ textContent }) => textContent)).toEqual(["-50%3 offerte", "-30%3 offerte"]);

    fireEvent.click(scala.getByRole("button", { name: /30%/ }));
    expect(scala.getByRole("button", { name: /30%/ })).toHaveAttribute("aria-pressed", "true");
    expect(nomi()).toEqual(["Prodotto 4", "Prodotto 5", "Prodotto 6"]);
    fireEvent.click(scala.getByRole("button", { name: /30%/ }));
    expect(nomi()).toHaveLength(7);
  });

  it("fuori dalle promozioni a percentuale la scala degli sconti non c'è", () => {
    mostra({ forma: "protagonista" }, offerteDiProva(6, { sconto: 30 }), "grande");
    expect(screen.queryByRole("group", { name: "Scegli lo sconto" })).not.toBeInTheDocument();
  });
});
