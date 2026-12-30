// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NegozioPubblico, OffertaInPagina, PaginaVolantino } from "../../lib/sitoWeb/tipi";
import { Blocco, type SezioneBlocco } from "./Blocchi";
import { offerteDiProva, paginaDiProva } from "./datiDiProva";

const negozio = (citta: string): NegozioPubblico => ({ nome: `Insegna ${citta}`, indirizzo: `Via delle Prove 1, ${citta}`, href: `/offerte/negozio/${citta.toLowerCase()}` });

const mostra = (blocco: SezioneBlocco, pagina: Partial<PaginaVolantino> = {}, offerte: OffertaInPagina[] = []) => {
  const onSfoglia = vi.fn();
  const contesto = { baseImmagini: "/offerte/immagini/k1/0123456789abcdef", forma: "grande", inLista: new Set<string>(), onApri: vi.fn(), onLista: vi.fn() } as const;
  return { onSfoglia, ...render(<Blocco blocco={blocco} pagina={paginaDiProva(pagina)} offerte={offerte} contesto={contesto} onSfoglia={onSfoglia} />) };
};

describe("Blocco", () => {
  it("un elenco di offerte ha il suo titolo e le offerte scelte", () => {
    const offerte = offerteDiProva(3);
    mostra({ id: "b", titolo: "Le scelte della settimana", tipo: "offerte", offerte: offerte.map(({ id }) => id) }, {}, offerte);
    expect(screen.getByRole("heading", { level: 2, name: "Le scelte della settimana" })).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(3);
    // Le stesse offerte stanno anche nel loro capitolo, con il loro id
    expect(document.querySelector('[id^="offerta-"]')).toBeNull();
  });

  it("senza un titolo le offerte ne hanno uno per chi ascolta: i nomi non restano appesi al titolo della pagina", () => {
    const offerte = offerteDiProva(2);
    mostra({ id: "b", titolo: "", tipo: "offerte", offerte: offerte.map(({ id }) => id) }, {}, offerte);
    expect(screen.getByRole("heading", { level: 2, name: "Offerte in evidenza" })).toHaveClass("sr-only");
  });

  it("un buono dice valore, testo e condizione", () => {
    const { container } = mostra({ id: "b", titolo: "Buono spesa", tipo: "buono", valore: "10 €", testo: "Con 60 € di spesa", condizione: "Dal 2 al 9 gennaio" });
    expect(screen.getByRole("heading", { level: 2, name: "Buono spesa" })).toBeInTheDocument();
    for (const testo of ["10 €", "Con 60 € di spesa", "Dal 2 al 9 gennaio"]) expect(container).toHaveTextContent(testo);
  });

  it("un testo senza titolo non lascia un titolo vuoto", () => {
    const { container } = mostra({ id: "b", titolo: "", tipo: "testo", testo: "Prima riga\nSeconda riga" });
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(container).toHaveTextContent("Prima riga Seconda riga");
  });

  it("un'immagine ha la descrizione, e il collegamento solo se c'è", () => {
    const blocco = { id: "b", titolo: "", tipo: "immagine", src: "/offerte/immagini/foto/1", descrizione: "Il concorso di gennaio", collegamento: null } as const;
    const { unmount } = mostra(blocco);
    expect(screen.getByRole("img", { name: "Il concorso di gennaio" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    unmount();

    mostra({ ...blocco, collegamento: "https://www.example.com/concorso" });
    expect(screen.getByRole("link", { name: "Il concorso di gennaio" })).toHaveAttribute("href", "https://www.example.com/concorso");
  });

  it("un'immagine con le sue misure ha il suo posto prima di arrivare", () => {
    const blocco = { id: "b", titolo: "", tipo: "immagine", src: "/offerte/immagini/foto/1", descrizione: "La locandina", collegamento: null } as const;
    const { unmount } = mostra({ ...blocco, proporzione: 0.75 });
    expect(screen.getByRole("img", { name: "La locandina" })).toHaveAttribute("height", "1600");
    unmount();
    mostra(blocco);
    expect(screen.getByRole("img", { name: "La locandina" })).toHaveAttribute("height", "480");
  });

  it("il collegamento di una locandina alta è largo quanto lei", () => {
    mostra({ id: "b", titolo: "", tipo: "immagine", src: "/offerte/immagini/foto/1", proporzione: 0.75, descrizione: "La locandina", collegamento: "https://www.example.com/concorso" });
    expect(screen.getByRole("link", { name: "La locandina" }).parentElement?.style.maxWidth).toMatch(/vh/);
  });

  it("una pagina che non arriva lascia il foglio con il suo numero", () => {
    mostra({ id: "b", titolo: "Il volantino", tipo: "sfogliabile" });
    const seconda = screen.getByRole("link", { name: "Pagina 2" });
    const immagine = seconda.querySelector("img") as HTMLImageElement;
    fireEvent.error(immagine);
    expect(immagine).toHaveClass("opacity-0");
    expect(immagine.previousElementSibling).toHaveTextContent("2");
  });

  it("le pagine da sfogliare si aprono da quella toccata, e senza JavaScript sono immagini", () => {
    const { onSfoglia } = mostra({ id: "b", titolo: "Il volantino", tipo: "sfogliabile" });
    const seconda = screen.getByRole("link", { name: "Pagina 2" });
    expect(seconda).toHaveAttribute("href", expect.stringContaining("/2/normale"));
    fireEvent.click(seconda);
    expect(onSfoglia).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole("button", { name: "Sfoglia a tutto schermo" }));
    expect(onSfoglia).toHaveBeenLastCalledWith(1);
  });
});

describe("Punti vendita", () => {
  const blocco = { id: "b", titolo: "Punti vendita", tipo: "punti-vendita" } as const;
  const negozi = ["Pistoia", "Prato", "Lucca", "Pisa", "Siena", "Arezzo", "Empoli", "Massa", "Carrara", "Forlì"].map(negozio);
  const mostrati = () => screen.getAllByRole("listitem").filter(voce => !voce.classList.contains("hidden"));

  it("ogni negozio porta alle sue offerte, e il proprio è segnato", () => {
    mostra(blocco, { negozi: negozi.slice(0, 3), negozio: { ...negozi[1], nelVolantino: true } });
    expect(screen.getByRole("link", { name: /Insegna Lucca/ })).toHaveAttribute("href", "/offerte/negozio/lucca");
    expect(screen.getByRole("link", { name: /Il tuo punto vendita/ })).toHaveAttribute("href", "/offerte/negozio/prato");
    // Tre si leggono senza cercare
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  it("si cerca per città o via, senza badare agli accenti", () => {
    mostra(blocco, { negozi });
    const campo = screen.getByRole("searchbox", { name: "Città, via o nome del negozio" });
    fireEvent.change(campo, { target: { value: "forli prove" } });
    expect(screen.getAllByRole("link").map(({ textContent }) => textContent)).toEqual([expect.stringContaining("Insegna Forlì")]);
    expect(screen.getByRole("status")).toHaveTextContent("1 punto vendita");

    fireEvent.change(campo, { target: { value: "Trento" } });
    expect(screen.getByText('Nessun punto vendita con "Trento".')).toBeInTheDocument();
  });

  it("i primi nove, e gli altri a richiesta", () => {
    mostra(blocco, { negozi });
    expect(mostrati()).toHaveLength(9);
    fireEvent.click(screen.getByRole("button", { name: "Tutti i 10 punti vendita" }));
    expect(mostrati()).toHaveLength(10);
  });
});
