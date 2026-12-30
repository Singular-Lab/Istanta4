// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { OffertaInPagina, VestePagina } from "../../lib/sitoWeb/tipi";
import { FORME_PAGINA, type FormaPagina } from "../../lib/sitoWeb/veste/tipi";
import { Apertura } from "./Apertura";
import { immagineDiProva, offertaDiProva, offerteDiProva, paginaDiProva, vesteDiProva } from "./datiDiProva";

const TITOLO = { ...immagineDiProva("titolo"), testo: "Convenienza grande" };
const COPERTINA = immagineDiProva("copertina", 900, 1200);

const mostra = (veste: Partial<VestePagina>, offerte: OffertaInPagina[] = offerteDiProva(3), nome = "dal 28 dicembre al 10 gennaio") => {
  const completa = vesteDiProva({ ...veste, offerte: offerte.map(({ id }) => id) });
  const pagina = paginaDiProva({ offerte, veste: completa });
  const azioni = { onSfoglia: vi.fn(), onApri: vi.fn() };
  render(
    <Apertura
      pagina={{ ...pagina, volantino: { ...pagina.volantino, nome } }}
      fascia="arco"
      offerte={offerte}
      contesto={{ baseImmagini: pagina.volantino.baseImmagini, forma: completa.forma, inLista: new Set(), onApri: azioni.onApri, onLista: vi.fn() }}
      dove={<p>Area</p>}
      onSfoglia={azioni.onSfoglia}
    />
  );
  return { apertura: screen.getByRole("region", { name: "Il volantino" }), ...azioni };
};

describe("Apertura", () => {
  it.each(FORME_PAGINA)("nella forma %s ha il titolo della pagina, quello disegnato e i prodotti con il prezzo", forma => {
    const { apertura, onApri } = mostra({ forma, titolo: TITOLO }, offerteDiProva(3, { sconto: 40, barrato: 3.99 }));

    expect(within(apertura).getByRole("heading", { level: 1, name: "Offerte Insegna dal 28 dicembre al 10 gennaio" })).toBeInTheDocument();
    expect(within(apertura).getByRole("img", { name: "Convenienza grande" })).toHaveAttribute("width", "1200");
    const prodotti = within(apertura).getAllByRole("listitem");
    expect(prodotti).toHaveLength(3);
    for (const prodotto of prodotti) {
      expect(prodotto).toHaveTextContent("1,99 € al pezzo");
      expect(prodotto).toHaveTextContent("-40%");
    }
    fireEvent.click(within(prodotti[1]).getByRole("link", { name: "Prodotto 2" }));
    expect(onApri).toHaveBeenCalledWith(offertaDiProva(2).id);
  });

  it("un prodotto senza foto né box non lascia un posto vuoto accanto al testo", () => {
    const { apertura } = mostra({ titolo: TITOLO }, [offertaDiProva(1), offertaDiProva(2, { foto: [], haRitaglio: false })]);
    const [conFoto, senzaFoto] = within(apertura).getAllByRole("listitem");
    expect(conFoto.children).toHaveLength(2);
    expect(senzaFoto.children).toHaveLength(1);
    expect(senzaFoto).toHaveTextContent("Prodotto 2");
  });

  it("un titolo disegnato che nessuno ha trascritto è decorativo: basta quello della pagina", () => {
    const { apertura } = mostra({ titolo: { ...TITOLO, testo: null } });
    expect(within(apertura).queryByRole("img")).not.toBeInTheDocument();
    expect(apertura.querySelector(`img[src="${TITOLO.src}"]`)).toHaveAttribute("alt", "");
  });

  it("senza un titolo certo mostra la copertina stampata, che si tocca per sfogliare", () => {
    const { apertura, onSfoglia } = mostra({ copertina: COPERTINA });
    const copertina = within(apertura).getByRole("link", { name: "Sfoglia il volantino dalla copertina" });
    expect(copertina.querySelector("img")).toHaveAttribute("height", "1200");
    // Senza JavaScript si apre l'immagine della prima pagina
    expect(copertina).toHaveAttribute("href", expect.stringContaining("/1/normale"));
    fireEvent.click(copertina);
    expect(onSfoglia).toHaveBeenCalledWith(1);
  });

  it("la copertina stampata ha sempre il suo posto accanto ai prodotti, anche su un fondo pieno", () => {
    for (const scena of [null, immagineDiProva("scena", 1600, 900)]) {
      const { apertura } = mostra({ copertina: COPERTINA, fondo: { ...vesteDiProva().fondo, scena } });
      const prodotti = within(apertura).getByRole("list").parentElement;
      expect(prodotti).toHaveClass("lg:pr-[calc(var(--copertina)+4rem)]", "md:pt-32");
      document.body.innerHTML = "";
    }
  });

  it("una copertina che non arriva lascia il foglio della prima pagina", () => {
    const { apertura } = mostra({ copertina: COPERTINA });
    const copertina = within(apertura).getByRole("link", { name: "Sfoglia il volantino dalla copertina" });
    fireEvent.error(copertina.querySelector("img") as HTMLImageElement);
    expect(copertina.querySelector("img")).toHaveClass("opacity-0");
    expect(copertina).toHaveTextContent("1");
  });

  it("uno sconto con i decimali non è mai gigante", () => {
    const { apertura } = mostra({ forma: "percentuale", titolo: TITOLO }, [offertaDiProva(1, { sconto: 32.03, barrato: 2.99 })]);
    expect(apertura).toHaveTextContent("-32%");
    expect(apertura).not.toHaveTextContent("Sconto -32%");
  });

  it("senza titolo, copertina e offerte resta il nome della pagina sulla tinta", () => {
    const { apertura } = mostra({}, []);
    expect(apertura).toHaveStyle({ background: "#1d3f72" });
    expect(within(apertura).getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(within(apertura).queryByRole("list")).not.toBeInTheDocument();
  });

  it("il nome della promozione si scrive solo se dice qualcosa in più delle date", () => {
    expect(mostra({}).apertura).not.toHaveTextContent("Speciale");
    document.body.innerHTML = "";
    expect(mostra({}, [], "Speciale casa").apertura).toHaveTextContent("Speciale casa");
  });

  it("un prezzo che non si può scrivere non diventa un importo: resta la foto, con la meccanica", () => {
    const { apertura } = mostra({ forma: "coppia", titolo: TITOLO }, [offertaDiProva(1, { prezzo: null, prezzoIncerto: true, etichettaMeccanica: "2x1" })]);
    const [prodotto] = within(apertura).getAllByRole("listitem");
    expect(prodotto).toHaveTextContent("2x1");
    expect(prodotto).toHaveTextContent("Prezzo nel box stampato");
    expect(prodotto).not.toHaveTextContent("€");
    expect(prodotto.querySelector("img")).toHaveAttribute("src", expect.stringContaining("11111111-1111-4111-8111-111111111111"));
  });

  it("su un fondo che resta scuro i prodotti stanno sulla tinta, su uno che si schiarisce sul bianco", () => {
    const sfumatura = (ultimo: string) => ({ angolo: 180, fermate: [{ a: 0, colore: "#1d3f72" }, { a: 1, colore: ultimo }] });
    const conFondo = (forma: FormaPagina, ultimo: string) => {
      document.body.innerHTML = "";
      return mostra({ forma, titolo: TITOLO, fondo: { ...vesteDiProva().fondo, sfumatura: sfumatura(ultimo) } }).apertura;
    };
    expect(conFondo("grande", "#0a1a33")).toHaveStyle({ background: "linear-gradient(180deg,#1d3f72 0%,#0a1a33 100%)" });
    expect(conFondo("grande", "#ffffff")).toHaveStyle({ background: "#ffffff" });
  });

  it("sopra una foto di scena c'è il velo della tinta su cui il testo è stato controllato", () => {
    const { apertura } = mostra({ forma: "festa", titolo: TITOLO, fondo: { ...vesteDiProva().fondo, scena: immagineDiProva("scena", 1600, 900) } });
    const scena = apertura.querySelector('img[src$="/scena"]');
    expect(scena).toHaveAttribute("alt", "");
    expect(scena?.nextElementSibling).toHaveStyle({ background: "#1d3f72" });
  });
});
