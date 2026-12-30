// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { idDiProva, offertaDiProva, paginaDiProva } from "./datiDiProva";
import { cambiaLista, controllaLista, leggiLista, scriviLista, totaleLista } from "./listaSpesa";

const { volantino } = paginaDiProva();
const pagina = (offerte = [offertaDiProva(1)], oggi = "2026-12-29") => ({ offerte, volantino, oggi });

beforeEach(() => scriviLista([]));
afterEach(() => vi.unstubAllGlobals());

describe("lista della spesa", () => {
  it("aggiunge e toglie, e resta nel browser anche dopo aver ricaricato la pagina", async () => {
    cambiaLista(offertaDiProva(1, { prezzo: 2.5 }), volantino);
    cambiaLista(offertaDiProva(2), volantino);
    cambiaLista(offertaDiProva(2), volantino);

    vi.resetModules();
    const ricaricata = await import("./listaSpesa");
    expect(ricaricata.leggiLista()).toMatchObject([{ id: idDiProva(1), nome: "Prodotto 1", prezzo: 2.5, al: "2027-01-10" }]);
  });

  it("tiene il prezzo visto e dice quello di adesso", () => {
    cambiaLista(offertaDiProva(1, { prezzo: 2.5 }), volantino);
    const [voce] = controllaLista(leggiLista(), pagina([offertaDiProva(1, { prezzo: 2.2 })]));
    expect(voce).toMatchObject({ prezzo: 2.5, prezzoOggi: 2.2, stato: "valida" });
  });

  it("sa se per quel prezzo servono la carta o i punti, com'è adesso nell'offerta", () => {
    cambiaLista(offertaDiProva(1, { conCarta: true, punti: "50" }), volantino);
    expect(leggiLista()).toMatchObject([{ conCarta: true, punti: "50" }]);
    expect(controllaLista(leggiLista(), pagina([offertaDiProva(1)]))).toMatchObject([{ conCarta: false, punti: null }]);
  });

  it("riconosce il volantino anche se ha cambiato nome e indirizzo", () => {
    cambiaLista(offertaDiProva(1, { prezzo: 2.5 }), volantino);
    const rinominato = { ...volantino, nome: "Sottocosto", href: "/offerte/altra-insegna/area/sottocosto-0123abcd" };
    const [voce] = controllaLista(leggiLista(), { ...pagina([offertaDiProva(1, { prezzo: 2.2 })]), volantino: rinominato });
    expect(voce).toMatchObject({ prezzoOggi: 2.2, stato: "valida" });
  });

  it("segnala l'offerta tolta, quella terminata e quella di un altro volantino", () => {
    const altro = { ...volantino, nome: "Speciale", href: "/offerte/insegna/area/speciale-89abcdef" };
    cambiaLista(offertaDiProva(1), volantino);
    cambiaLista(offertaDiProva(2, { al: "2026-12-28" }), volantino);
    cambiaLista(offertaDiProva(3), altro);
    const stati = (oggi: string) => controllaLista(leggiLista(), pagina([], oggi)).map(({ stato }) => stato);

    expect(stati("2026-12-29")).toEqual(["assente", "terminata", "altrove"]);
    expect(stati("2027-01-11")).toEqual(["terminata", "terminata", "terminata"]);
  });

  it("il totale conta solo i prezzi certi, al pezzo e ancora validi, e dice quanti sono", () => {
    const totale = (...offerte: Array<ReturnType<typeof offertaDiProva>>) => {
      scriviLista([]);
      for (const offerta of offerte) cambiaLista(offerta, volantino);
      return totaleLista(controllaLista(leggiLista(), pagina(offerte)));
    };
    expect(totale(offertaDiProva(1, { prezzo: 0.1 }), offertaDiProva(2, { prezzo: 0.2 }))).toEqual({ totale: 0.3, contate: 2, conCarta: false });
    expect(totale(offertaDiProva(1, { prezzo: 2 }), offertaDiProva(2, { prezzo: null }))).toEqual({ totale: 2, contate: 1, conCarta: false });
    expect(totale(offertaDiProva(1, { prezzo: 2 }), offertaDiProva(2, { unita: "kg" }))).toEqual({ totale: 2, contate: 1, conCarta: false });
    expect(totale(offertaDiProva(1, { al: "2026-12-28" }))).toEqual({ totale: 0, contate: 0, conCarta: false });
    // Con la carta si somma, e si dice; un prezzo che chiede i punti non e' quanto si spende
    expect(totale(offertaDiProva(1, { prezzo: 2 }), offertaDiProva(2, { prezzo: 1, conCarta: true }))).toEqual({ totale: 3, contate: 2, conCarta: true });
    expect(totale(offertaDiProva(1, { prezzo: 2 }), offertaDiProva(2, { prezzo: 1, conCarta: true, punti: "50" }))).toEqual({ totale: 2, contate: 1, conCarta: false });
  });

  it("se il browser non lascia usare la memoria la lista dura finché la pagina è aperta", () => {
    const bloccata = () => {
      throw new DOMException("bloccata", "SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: bloccata, setItem: bloccata });

    expect(leggiLista()).toEqual([]);
    cambiaLista(offertaDiProva(1), volantino);
    expect(leggiLista().map(({ id }) => id)).toEqual([idDiProva(1)]);
  });

  it("un contenuto rovinato vale come una lista vuota", () => {
    for (const testo of ["non json", '{"a":1}', '[null,{"id":"x"}]']) {
      localStorage.setItem("sito-offerte-lista", testo);
      expect(leggiLista(), testo).toEqual([]);
    }
  });
});
