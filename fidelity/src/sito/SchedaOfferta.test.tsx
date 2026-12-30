// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { createEvent, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { OffertaInPagina } from "../../lib/sitoWeb/tipi";
import { offertaDiProva, paginaDiProva } from "./datiDiProva";
import { SchedaOfferta } from "./SchedaOfferta";

const { volantino } = paginaDiProva();
const mostra = (offerta: Partial<OffertaInPagina>, giorno = "2026-12-29") => {
  const azioni = { onLista: vi.fn(), onVedi: vi.fn(), onChiudi: vi.fn() };
  render(<SchedaOfferta offerta={offertaDiProva(1, offerta)} volantino={volantino} giorno={giorno} inLista={false} {...azioni} />);
  return { scheda: screen.getByRole("dialog", { name: "Prodotto 1" }), ...azioni };
};
const RITAGLIO = "Prodotto 1, com'è stampato nel volantino";

describe("SchedaOfferta", () => {
  it("mostra il box stampato accanto alla foto, e da solo quando la foto non c'è", () => {
    const { scheda } = mostra({});
    expect(within(scheda).getByRole("img", { name: RITAGLIO })).toHaveAttribute("src", `${volantino.baseImmagini}/ritaglio/${offertaDiProva(1).id}/grande`);
    expect(within(scheda).getByRole("img", { name: "Prodotto 1" })).toBeInTheDocument();
  });

  it("senza foto resta il box, e senza ritaglio non si chiede un'immagine che non c'è", () => {
    const { scheda } = mostra({ foto: [] });
    expect(within(scheda).getAllByRole("img").map(immagine => immagine.getAttribute("alt"))).toEqual([RITAGLIO]);
    fireEvent.click(within(scheda).getByRole("button", { name: "Vedi a pagina 1" }));

    document.body.innerHTML = "";
    expect(within(mostra({ foto: [], haRitaglio: false }).scheda).queryByRole("img")).not.toBeInTheDocument();
  });

  it("un'offerta fuori dalle pagine del PDF si apre, senza il rimando alla pagina", () => {
    const { scheda } = mostra({ posizioni: [], haRitaglio: false });
    expect(within(scheda).queryByRole("button", { name: /Vedi a pagina/ })).not.toBeInTheDocument();
  });

  it("si condivide con l'indirizzo del volantino, dove il browser sa farlo", () => {
    expect(within(mostra({}).scheda).queryByRole("button", { name: "Condividi" })).not.toBeInTheDocument();
    document.body.innerHTML = "";

    const share = vi.fn(() => Promise.reject(new DOMException("chiuso", "AbortError")));
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { share }));
    fireEvent.click(within(mostra({}).scheda).getByRole("button", { name: "Condividi" }));
    vi.unstubAllGlobals();
    expect(share).toHaveBeenCalledWith({ title: "Prodotto 1", url: `${window.location.origin}${volantino.href}#offerta-${offertaDiProva(1).id}` });
  });

  it("accanto al prezzo dice unità, carta, sconto, prezzo di prima, limiti e punti", () => {
    const { scheda } = mostra({
      prezzo: 13.9,
      unita: "kg",
      barrato: 18.9,
      sconto: 26,
      conCarta: true,
      sottocosto: true,
      punti: "50",
      condizioni: ["Massimo 2 pezzi"],
      prezzoAlKg: "13,90 € al kg",
      nota: "Solo nei mercati",
    });
    for (const testo of ["13,90 € al kg", "18,90 € al kg", "-26%", "Con la carta", "Sottocosto", "Punti: 50", "Massimo 2 pezzi", "Solo nei mercati"]) {
      expect(scheda, testo).toHaveTextContent(testo);
    }
  });

  it("uno sconto con i decimali non si gonfia, e gli altri volantini si aprono dal loro nome", () => {
    const { scheda } = mostra({ sconto: 27.89, ancheIn: [{ nome: "Dal 17 al 29 dicembre", href: "/offerte/a" }, { nome: "Buone Feste", href: "/offerte/b" }] });
    expect(scheda).toHaveTextContent("-27%");
    expect(scheda).not.toHaveTextContent("27,89");
    expect(scheda).toHaveTextContent("Anche in Buone Feste e nel volantino dal 17 al 29 dicembre");
    expect(within(scheda).getByRole("link", { name: "dal 17 al 29 dicembre" })).toHaveAttribute("href", "/offerte/a");
  });

  it("le date sono quelle del volantino o le sue, in italiano", () => {
    expect(mostra({}).scheda).toHaveTextContent("Valida dal 28 dicembre al 10 gennaio");
    document.body.innerHTML = "";
    expect(mostra({ dal: "2026-12-29", al: "2027-01-02" }).scheda).toHaveTextContent("Valida dal 29 dicembre al 2 gennaio");
    document.body.innerHTML = "";
    expect(mostra({ dal: "2027-01-12" }).scheda).toHaveTextContent("Valida dal 12 gennaio");
    document.body.innerHTML = "";
    expect(mostra({ al: "2027-01-08" }, "2027-01-09").scheda).toHaveTextContent("Terminata l'8 gennaio");
  });

  it("con una meccanica incerta mette il box per primo e non scrive nessun prezzo", () => {
    const { scheda } = mostra({ prezzo: null, prezzoIncerto: true, etichettaMeccanica: "Scegli 2, paghi 1" });
    expect(within(scheda).getAllByRole("img").map(immagine => immagine.getAttribute("alt"))).toEqual([RITAGLIO, "Prodotto 1"]);
    expect(scheda).toHaveTextContent("Scegli 2, paghi 1");
    expect(scheda).not.toHaveTextContent("€");
  });

  it("si chiude con Esc passando da chi l'ha aperta, e con un tocco fuori", () => {
    const { scheda, onChiudi } = mostra({});
    const esc = createEvent("cancel", scheda, { cancelable: true });
    fireEvent(scheda, esc);
    expect(esc.defaultPrevented).toBe(true);
    expect(onChiudi).toHaveBeenCalledTimes(1);

    fireEvent.click(within(scheda).getByRole("heading"));
    expect(onChiudi).toHaveBeenCalledTimes(1);
    fireEvent.click(scheda);
    expect(onChiudi).toHaveBeenCalledTimes(2);
  });
});
