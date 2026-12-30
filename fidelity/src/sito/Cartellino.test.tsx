// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { OffertaInPagina } from "../../lib/sitoWeb/tipi";
import type { FormaPagina } from "../../lib/sitoWeb/veste/tipi";
import { Cartellino, varianteDi, type Variante } from "./Cartellino";
import { offertaDiProva } from "./datiDiProva";

const BASE = "/offerte/immagini/k1/0123456789abcdef";
const VARIANTI: Variante[] = ["base", "coppia", "percentuale", "sottocosto", "grande", "alta", "libera", "vetrina"];

const mostra = (altro: Partial<OffertaInPagina>, variante?: Variante, inLista = false) => {
  const offerta = offertaDiProva(1, altro);
  const azioni = { onApri: vi.fn(), onLista: vi.fn() };
  const { container } = render(
    <ul>
      <Cartellino offerta={offerta} baseImmagini={BASE} variante={variante ?? varianteDi(offerta, "grande")} inLista={inLista} {...azioni} />
    </ul>
  );
  return { offerta, scheda: container.querySelector("li") as HTMLElement, ...azioni };
};

describe("varianteDi", () => {
  const casi: Array<[string, Partial<OffertaInPagina>, FormaPagina, Variante]> = [
    ["prezzo e basta", {}, "grande", "base"],
    ["prezzo incerto", { prezzo: null, prezzoIncerto: true }, "percentuale", "coppia"],
    ["2x1", { etichettaMeccanica: "2x1" }, "sottocosto", "coppia"],
    ["sottocosto, anche con uno sconto forte", { sottocosto: true, sconto: 50 }, "percentuale", "sottocosto"],
    ["sconto forte in ogni promozione", { sconto: 30 }, "grande", "percentuale"],
    ["sconto piccolo", { sconto: 20 }, "grande", "base"],
    ["sconto piccolo in una promozione a percentuale", { sconto: 20 }, "percentuale", "percentuale"],
    ["sconto con i decimali", { sconto: 32.03 }, "percentuale", "base"],
    ["sconto di tutto il prezzo", { sconto: 100 }, "percentuale", "base"],
  ];
  it.each(casi)("%s", (_, offerta, forma, attesa) => {
    expect(varianteDi(offertaDiProva(1, offerta), forma)).toBe(attesa);
  });
});

describe("Cartellino", () => {
  it.each(VARIANTI)("nella variante %s dice prezzo con unità, condizioni e chi può averlo", variante => {
    const { scheda } = mostra(
      { prezzo: 7.9, unita: "kg", barrato: 11.9, sconto: 34, conCarta: true, punti: "50", condizioni: ["Massimo 2 pezzi"], prezzoAlKg: "al kg 7,90", nota: "Solo nel fine settimana", al: "2027-01-05", ancheIn: [{ nome: "Speciale", href: "/offerte/a" }] },
      variante
    );
    for (const testo of ["7,90 € al kg", "11,90 € al kg", "Con la carta", "Punti: 50", "Massimo 2 pezzi", "al kg 7,90", "Solo nel fine settimana", "Valida fino al 5 gennaio", "Anche in Speciale"]) {
      expect(scheda, testo).toHaveTextContent(testo);
    }
    // Nella coppia la fascia porta la meccanica, qui lo sconto
    expect(scheda).toHaveTextContent("-34%");
  });

  it("uno sconto con i decimali sta in piccolo accanto al barrato, arrotondato per difetto", () => {
    const { scheda } = mostra({ prezzo: 0.87, barrato: 1.28, sconto: 32.03 });
    expect(scheda).toHaveTextContent("0,87 € al pezzo");
    expect(scheda).toHaveTextContent("-32%");
    expect(scheda).not.toHaveTextContent("32,03");
    expect(scheda).not.toHaveTextContent("Sconto -");
  });

  it("dice in quali altri volantini vale, con o senza un titolo", () => {
    const ancheIn = [{ nome: "Dal 17 al 29 dicembre", href: "/offerte/a" }, { nome: "Buone Feste", href: "/offerte/b" }];
    expect(mostra({ ancheIn }).scheda).toHaveTextContent("Anche in Buone Feste e nel volantino dal 17 al 29 dicembre");
  });

  it("un prezzo che non si può scrivere lascia il posto al box stampato", () => {
    const { offerta, scheda } = mostra({ prezzo: null, prezzoIncerto: true });
    expect(scheda.querySelector("img")).toHaveAttribute("src", `${BASE}/ritaglio/${offerta.id}/piccolo`);
    expect(scheda).toHaveTextContent("Prezzo nel box stampato");
    expect(scheda).not.toHaveTextContent("€");
  });

  it("la meccanica si scrive com'è, una volta sola", () => {
    expect(mostra({ prezzo: null, prezzoIncerto: true, etichettaMeccanica: "50% sul secondo pezzo" }).scheda.textContent?.match(/50% sul secondo pezzo/g)).toHaveLength(1);
  });

  it("i pezzi disponibili di un sottocosto stanno in testa, non fra le postille", () => {
    const { scheda } = mostra({ sottocosto: true, condizioni: ["Pezzi disponibili 1.200", "Massimo 2 pezzi"] });
    expect(scheda.firstElementChild).toHaveTextContent("Pezzi disponibili 1.200");
    expect(scheda.textContent?.match(/Pezzi disponibili/g)).toHaveLength(1);
    expect(scheda).toHaveTextContent("Massimo 2 pezzi");
  });

  it("senza foto né box non chiede un'immagine che non c'è, e lo spazio resta", () => {
    expect(mostra({ foto: [], haRitaglio: false }).scheda.querySelector("img")).toBeNull();
  });

  it.each(VARIANTI)("nella variante %s il nome apre la scheda e il pulsante, da 44 pixel, mette in lista", variante => {
    const { offerta, onApri, onLista } = mostra({}, variante);
    fireEvent.click(screen.getByRole("link", { name: "Prodotto 1" }));
    expect(onApri).toHaveBeenCalledWith(offerta.id);

    const lista = screen.getByRole("button", { name: "Metti in lista Prodotto 1" });
    expect(lista).toHaveClass("h-11", "w-11");
    expect(lista).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(lista);
    expect(onLista).toHaveBeenCalledWith(offerta);
    expect(onApri).toHaveBeenCalledTimes(1);
  });

  it("con un tasto premuto il collegamento resta al browser", () => {
    const { onApri } = mostra({}, "base", true);
    fireEvent.click(screen.getByRole("link", { name: "Prodotto 1" }), { ctrlKey: true });
    expect(onApri).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Metti in lista Prodotto 1" })).toHaveAttribute("aria-pressed", "true");
  });
});
