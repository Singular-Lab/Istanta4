// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FORME_CAPITOLO } from "../../lib/sitoWeb/regia/tipi";
import type { DatiPagina, PaginaVolantino } from "../../lib/sitoWeb/tipi";
import { capitoloDiProva, corniceDiProva, idDiProva, immagineDiProva, offertaDiProva, offerteDiProva, paginaDiProva, schedaDiProva, SFOGLIABILE_DI_PROVA, vesteDiProva } from "./datiDiProva";
import { scriviLista } from "./listaSpesa";
import { PaginaSito } from "./PaginaSito";

const comune = { cornice: corniceDiProva, anteprima: false };
const INDIRIZZO = { insegna: "Insegna", area: "Area", href: "/offerte/insegna/area" };
const NESSUNA_OFFERTA: DatiPagina = { ...comune, tipo: "nessuna-offerta", indirizzo: INDIRIZZO, prossimoDal: "2027-01-11" };
const ALTRE_PAGINE: DatiPagina[] = [
  { ...comune, tipo: "scelta", indirizzi: [INDIRIZZO] },
  { ...comune, tipo: "in-arrivo", dal: "2027-01-11" },
  NESSUNA_OFFERTA,
  { ...comune, tipo: "privacy", testo: "Nessun cookie." },
  { ...comune, tipo: "non-trovata" },
];

/** La pagina come arriva dal server, prima di qualsiasi script. */
const senzaScript = (dati: DatiPagina): HTMLElement => {
  const contenitore = document.createElement("div");
  contenitore.innerHTML = renderToStaticMarkup(<PaginaSito dati={dati} />);
  return contenitore;
};

beforeEach(() => {
  scriviLista([]);
  window.history.replaceState(null, "", "/");
});

describe("PaginaSito resa dal server", () => {
  const offerte = Array.from({ length: 60 }, (_, numero) => offertaDiProva(numero, { prezzo: numero + 0.5, unita: numero % 2 ? "kg" : "pezzo" }));
  const capitoli = [capitoloDiProva("uno", offerte.slice(0, 30), { titolo: "Dispensa" }), capitoloDiProva("due", offerte.slice(30), { titolo: "Frutta e verdura" })];
  const volantino = paginaDiProva({ offerte, sezioni: capitoli });

  it("senza JavaScript si leggono tutte le offerte, con prezzo e unità", () => {
    const pagina = senzaScript(volantino);

    expect(pagina.querySelectorAll('li[id^="offerta-"]')).toHaveLength(60);
    expect(pagina.querySelector(`#offerta-${idDiProva(7)}`)).toHaveTextContent("7,50 € al kg");
    expect(pagina.querySelector(`#offerta-${idDiProva(8)}`)).toHaveTextContent("8,50 € al pezzo");
    // Quelle oltre le prime sono nascoste, e la regola di <noscript> le mostra
    expect(pagina.querySelectorAll("li.hidden:not(.sito-oltre)")).toHaveLength(0);
    expect(pagina.querySelector("noscript")?.innerHTML).toContain(".sito-oltre{display:flex!important}");
  });

  it("nel loro capitolo le offerte dell'apertura vengono dopo le altre, e non se ne perde nessuna", () => {
    const offerte = offerteDiProva(6);
    const [prima, seconda, ...altre] = offerte.map(({ id }) => id);
    const pagina = senzaScript(paginaDiProva({ offerte, sezioni: [capitoloDiProva("primo", offerte)], veste: vesteDiProva({ offerte: [prima, seconda] }) }));

    const nelCapitolo = Array.from(pagina.querySelectorAll('[data-sezione="primo"] li[id^="offerta-"]')).map(({ id }) => id.replace("offerta-", ""));
    expect(nelCapitolo).toEqual([...altre, prima, seconda]);
  });

  it("senza JavaScript i capitoli sono ancore e i comandi che non andrebbero non si vedono", () => {
    const pagina = senzaScript(volantino);

    const ancore = Array.from(pagina.querySelectorAll('header nav[aria-label="Capitoli del volantino"] a'));
    expect(ancore.map(ancora => ancora.textContent)).toEqual(["Dispensa", "Frutta e verdura"]);
    expect(ancore.every(ancora => pagina.querySelector(ancora.getAttribute("href") ?? "") !== null)).toBe(true);

    expect(pagina.querySelector("noscript")?.innerHTML).toContain(".solo-js{display:none!important}");
    expect(Array.from(pagina.querySelectorAll("button, input, select")).filter(comando => !comando.closest(".solo-js"))).toEqual([]);
  });

  it("il titolo della pagina dice insegna e date, e sotto i livelli non saltano", () => {
    const conTutto = paginaDiProva({
      offerte,
      veste: vesteDiProva({ offerte: offerte.slice(0, 2).map(({ id }) => id) }),
      sezioni: FORME_CAPITOLO.map((forma, indice) => capitoloDiProva(forma, offerte.slice(indice * 8, indice * 8 + 8), { forma, testo: "Una riga" })),
      altri: [schedaDiProva("Volantino dopo", { dal: "2027-01-11", al: "2027-01-24" })],
    });
    const pagina = senzaScript(conTutto);

    expect(pagina.querySelector("h1")).toHaveTextContent("Offerte Insegna dal 28 dicembre al 10 gennaio");
    const livelli = Array.from(pagina.querySelectorAll("h1, h2, h3, h4")).map(titolo => Number(titolo.tagName[1]));
    livelli.forEach((livello, indice) => expect(livello - (livelli[indice - 1] ?? 0), `titolo ${indice}`).toBeLessThanOrEqual(1));
  });

  it("ogni sezione porta il suo id per chi la modifica dall'anteprima", () => {
    const pagina = senzaScript(paginaDiProva({ offerte }));
    expect(Array.from(pagina.querySelectorAll("[data-sezione]")).map(sezione => sezione.getAttribute("data-sezione"))).toEqual(["tutte", SFOGLIABILE_DI_PROVA.id]);
  });

  it("senza capitoli non c'è una barra vuota", () => {
    expect(senzaScript(paginaDiProva()).querySelector(".sticky")).toBeNull();
  });

  it("senza offerte valide dice quando parte il prossimo volantino", () => {
    const pagina = senzaScript(NESSUNA_OFFERTA);

    expect(pagina.querySelector("h1")).toHaveTextContent("Nessuna offerta valida oggi");
    expect(pagina).toHaveTextContent("Insegna Area: il prossimo volantino parte l'11 gennaio.");
    expect(within(pagina).getByText("Scegli un'altra insegna")).toHaveAttribute("href", "/offerte");
  });

  it("ogni pagina ha un titolo solo, il piede della GDO e nessun nome interno", () => {
    for (const dati of [volantino, ...ALTRE_PAGINE]) {
      const pagina = senzaScript(dati);
      expect(pagina.querySelectorAll("h1"), dati.tipo).toHaveLength(1);
      expect(pagina.querySelector("footer"), dati.tipo).toHaveTextContent("Mercati di prova srl");
      expect(pagina.querySelector('footer a[href="/offerte/privacy"]'), dati.tipo).not.toBeNull();
      expect(pagina.innerHTML, dati.tipo).not.toMatch(/fidelity/i);
    }
  });

  it("la firma disegnata prende il posto del motto, che la descrive", () => {
    const conMotto = { ...corniceDiProva, stile: { ...corniceDiProva.stile, motto: "La spesa vicino a te" } };
    expect(senzaScript({ ...volantino, cornice: conMotto }).querySelector("footer")).toHaveTextContent("La spesa vicino a te");

    const firma = senzaScript({ ...volantino, cornice: { ...conMotto, firma: "/offerte/immagini/firma" } }).querySelector("footer img");
    expect(firma).toHaveAttribute("alt", "La spesa vicino a te");
  });

  it("avvisa se il punto vendita da cui si entra non è nell'elenco del volantino", () => {
    const negozio = { nome: "Insegna Prova", indirizzo: "Via delle Prove 1", href: "/offerte/negozio/1-prova" };
    const fuori = senzaScript(paginaDiProva({ offerte, negozio: { ...negozio, nelVolantino: false } }));
    expect(fuori.querySelector('[role="note"]')).toHaveTextContent("Insegna Prova non è fra i punti vendita di questo volantino");

    const dentro = senzaScript(paginaDiProva({ offerte, negozio: { ...negozio, nelVolantino: true } }));
    expect(dentro.querySelector('[role="note"]')).toBeNull();
    expect(dentro.querySelector("main")).toHaveTextContent("Insegna Prova, Via delle Prove 1");
    expect(within(dentro).getByRole("link", { name: "Cambia punto vendita" })).toHaveAttribute("href", "/offerte/insegna/area");
  });

  it("il nome di un collegamento contiene sempre quello che c'è scritto", () => {
    const sezioni: PaginaVolantino["sezioni"] = [{ id: "negozi", titolo: "Punti vendita", tipo: "punti-vendita" }];
    const conElenco = senzaScript(paginaDiProva({ offerte, sezioni }));
    const scegli = within(conElenco).getByRole("link", { name: "Scegli il punto vendita" });
    expect(scegli).toHaveAttribute("href", "#s-negozi");
    expect(within(senzaScript(paginaDiProva({ offerte }))).getByRole("link", { name: "Cambia insegna o area" })).toHaveTextContent("Cambia");
  });

  it("la promozione dopo sta in fondo con il suo titolo, le altre di oggi in alto", () => {
    const fondo = { tinta: "#2f7d2a", sfumatura: null, scena: null, testo: "#ffffff" };
    const pagina = senzaScript(
      paginaDiProva({
        offerte,
        altri: [
          schedaDiProva("Speciale casa"),
          schedaDiProva("Primavera", { dal: "2027-01-11", al: "2027-01-24", veste: { titolo: { ...immagineDiProva("primavera"), testo: "Primavera" }, fondo } }),
        ],
      })
    );

    expect(Array.from(pagina.querySelectorAll('nav[aria-label="Altri volantini"] a')).map(altro => altro.textContent)).toEqual([expect.stringContaining("Speciale casa")]);
    const dopo = pagina.querySelector('section[aria-labelledby="in-arrivo"] a');
    expect(dopo).toHaveTextContent("Da lunedì 11 gennaio");
    expect(dopo).toHaveTextContent("Primavera");
    expect(dopo?.querySelector("img")).toHaveAttribute("src", "/offerte/immagini/veste/primavera");
  });
});

describe("PaginaSito nel browser", () => {
  const offerte = [offertaDiProva(1, { nome: "Olio di oliva", prezzo: 7.99 }), offertaDiProva(2, { nome: "Pasta", prezzo: 0.99 })];
  const indietro = () => act(async () => window.history.back());

  it("un'offerta si apre con il suo indirizzo e il tasto Indietro la chiude", async () => {
    render(<PaginaSito dati={paginaDiProva({ offerte })} />);
    fireEvent.click(screen.getByRole("link", { name: "Olio di oliva" }));

    expect(screen.getByRole("dialog", { name: "Olio di oliva" })).toBeInTheDocument();
    expect(window.location.hash).toBe(`#offerta-${idDiProva(1)}`);
    expect(document.documentElement).toHaveStyle({ overflow: "hidden" });

    await indietro();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(document.documentElement).not.toHaveStyle({ overflow: "hidden" });
  });

  it("un indirizzo condiviso apre l'offerta, e chiudendola si resta sulla pagina", () => {
    window.history.replaceState(null, "", `/#offerta-${idDiProva(2)}`);
    render(<PaginaSito dati={paginaDiProva({ offerte })} />);

    fireEvent.click(within(screen.getByRole("dialog", { name: "Pasta" })).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.location.hash).toBe("");
  });

  it("l'indirizzo di un'offerta che non c'è lascia la pagina com'è", () => {
    window.history.replaceState(null, "", `/#offerta-${idDiProva(99)}`);
    render(<PaginaSito dati={paginaDiProva({ offerte })} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveStyle({ overflow: "hidden" });
  });

  it("la lente dei capitoli porta al campo di ricerca", () => {
    // jsdom non ha scrollIntoView
    Element.prototype.scrollIntoView = vi.fn();
    render(<PaginaSito dati={paginaDiProva({ offerte })} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Cerca fra le offerte" })[0]);
    expect(screen.getByRole("searchbox", { name: "Cerca fra le offerte" })).toHaveFocus();
  });

  it("la lista tiene il prezzo visto, fa il totale e segnala l'offerta che non c'è più", async () => {
    const { rerender } = render(<PaginaSito dati={paginaDiProva({ offerte })} />);
    fireEvent.click(screen.getByRole("button", { name: "Metti in lista Olio di oliva" }));
    fireEvent.click(screen.getByRole("button", { name: "Metti in lista Pasta" }));
    fireEvent.click(screen.getByRole("button", { name: "Lista 2" }));

    const lista = screen.getByRole("dialog", { name: "Lista della spesa" });
    expect(lista).toHaveTextContent("8,98 €");

    rerender(<PaginaSito dati={paginaDiProva({ offerte: offerte.slice(0, 1) })} />);
    expect(lista).toHaveTextContent("0,99 € al pezzo");
    expect(lista).toHaveTextContent("Non è più fra le offerte di questo volantino");
    expect(lista).toHaveTextContent("Totale di 1 su 2, un pezzo per prodotto");
    expect(lista).toHaveTextContent("Gli altri non sono contati");
  });

  it("la lista dice quali prezzi chiedono la carta o i punti, e un prezzo a punti non entra nel totale", () => {
    const aCondizioni = [offertaDiProva(1, { prezzo: 2, conCarta: true }), offertaDiProva(2, { prezzo: 5, punti: "50" })];
    render(<PaginaSito dati={paginaDiProva({ offerte: aCondizioni })} />);
    for (const pulsante of screen.getAllByRole("button", { name: /Metti in lista/ })) fireEvent.click(pulsante);
    fireEvent.click(screen.getByRole("button", { name: "Lista 2" }));

    const lista = screen.getByRole("dialog", { name: "Lista della spesa" });
    expect(lista).toHaveTextContent("2,00 € al pezzo con la carta");
    expect(lista).toHaveTextContent("5,00 € al pezzo con i punti (50)");
    expect(lista).toHaveTextContent("Totale di 1 su 2 con la carta, un pezzo per prodotto2,00 €");
  });

  it("quello che si toglie dalla lista si rimette, anche dopo averla svuotata", () => {
    render(<PaginaSito dati={paginaDiProva({ offerte })} />);
    fireEvent.click(screen.getByRole("button", { name: "Metti in lista Olio di oliva" }));
    fireEvent.click(screen.getByRole("button", { name: "Metti in lista Pasta" }));
    fireEvent.click(screen.getByRole("button", { name: "Lista 2" }));
    const lista = within(screen.getByRole("dialog", { name: "Lista della spesa" }));
    const voci = () => lista.queryAllByRole("listitem").length;

    fireEvent.click(lista.getByRole("button", { name: "Togli Pasta" }));
    expect(voci()).toBe(1);
    fireEvent.click(lista.getByRole("button", { name: "Rimetti Pasta" }));
    expect(voci()).toBe(2);
    fireEvent.click(lista.getByRole("button", { name: "Svuota la lista" }));
    expect(voci()).toBe(0);
    fireEvent.click(lista.getByRole("button", { name: "Rimetti la lista" }));
    expect(voci()).toBe(2);
    expect(lista.queryByRole("button", { name: /^Rimetti/ })).not.toBeInTheDocument();
  });

  it("cercando, i risultati prendono il posto dei capitoli, e cancellando tornano", () => {
    render(<PaginaSito dati={paginaDiProva({ offerte: offerteDiProva(4) })} />);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "prodotto 3" } });
    expect(screen.queryByRole("region", { name: "Capitolo tutte" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Prodotto/ })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Cancella la ricerca" }));
    expect(screen.getByRole("region", { name: "Capitolo tutte" })).toBeInTheDocument();
  });

  it("dall'anteprima le altre pagine si aprono in un'altra scheda, sul sito no", () => {
    const fermo = (evento: Event) => evento.preventDefault();
    document.addEventListener("click", fermo);
    const { unmount } = render(<PaginaSito dati={paginaDiProva({}, true)} />);
    fireEvent.click(screen.getByRole("link", { name: "Privacy" }));
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("target", "_blank");
    unmount();

    render(<PaginaSito dati={paginaDiProva()} />);
    fireEvent.click(screen.getByRole("link", { name: "Privacy" }));
    expect(screen.getByRole("link", { name: "Privacy" })).not.toHaveAttribute("target");
    document.removeEventListener("click", fermo);
  });
});
