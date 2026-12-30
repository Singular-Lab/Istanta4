// @vitest-environment jsdom
import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FORME_CAPITOLO } from "../lib/sitoWeb/regia/tipi";
import type { DatiPagina } from "../lib/sitoWeb/tipi";
import { FORME_PAGINA } from "../lib/sitoWeb/veste/tipi";

// Le rotte dell'app servono solo al vecchio volantino (src/ssr/webpliant.test.tsx)
vi.mock("./router", () => ({ default: [] }));

import { renderSito } from "./entry-server";
import { capitoloDiProva, immagineDiProva, offerteDiProva, paginaDiProva, schedaDiProva, SFOGLIABILE_DI_PROVA, vesteDiProva } from "./sito/datiDiProva";
import { PaginaSito } from "./sito/PaginaSito";

// Tutte le forme di capitolo e tutti i blocchi in una pagina
const offerte = offerteDiProva(20, { conCarta: true, barrato: 2.49, sconto: 20, condizioni: ["Massimo 3 pezzi"] });
const TITOLO = { ...immagineDiProva("titolo"), testo: "Convenienza grande" };
const negozio = { nome: "Insegna Prova", indirizzo: "Via delle Prove 1", href: "/offerte/negozio/1-prova" };
const dati = paginaDiProva({
  offerte,
  negozi: [negozio],
  negozio: { ...negozio, nelVolantino: false },
  veste: vesteDiProva({ titolo: TITOLO, offerte: offerte.slice(0, 3).map(({ id }) => id) }),
  sezioni: [
    ...FORME_CAPITOLO.map(forma => capitoloDiProva(forma, offerte, { forma, testo: "Una riga" })),
    { id: "b1", titolo: "Scelte da noi", tipo: "offerte", offerte: [offerte[0].id] },
    { id: "b2", titolo: "", tipo: "testo", testo: "Orari di gennaio" },
    { id: "b3", titolo: "", tipo: "immagine", src: "/offerte/immagini/foto/1", descrizione: "Il concorso", collegamento: null },
    { id: "b4", titolo: "Buono", tipo: "buono", valore: "10 €", testo: "Con 60 € di spesa", condizione: "" },
    { id: "b5", titolo: "Punti vendita", tipo: "punti-vendita" },
    SFOGLIABILE_DI_PROVA,
  ],
  altri: [schedaDiProva("Speciale"), schedaDiProva("Dopo", { dal: "2027-01-11", al: "2027-01-24", veste: { titolo: TITOLO, fondo: vesteDiProva().fondo } })],
});

let radice: Root | undefined;
afterEach(async () => {
  await act(async () => radice?.unmount());
  radice = undefined;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("rendering del sito delle offerte", () => {
  it("restituisce l'HTML della pagina, senza script", async () => {
    const { html } = await renderSito(dati);

    expect(html).toContain("Mercati di prova");
    // La CSP del server blocca gli script in linea: React ne scriverebbe per i contenuti arrivati dopo
    expect(html).not.toContain("<script");
  });

  it("un errore di rendering arriva a chi chiama", async () => {
    await expect(renderSito({ ...dati, cornice: null } as unknown as DatiPagina)).rejects.toThrow(TypeError);
  });

  it.each(FORME_PAGINA)("lo stesso HTML si aggancia nel browser senza avvisi di React, con la forma %s", async forma => {
    const pagina: DatiPagina = { ...dati, veste: { ...dati.veste, forma } };
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const contenitore = document.createElement("div");
    contenitore.innerHTML = (await renderSito(pagina)).html;
    document.body.appendChild(contenitore);
    const errori = vi.spyOn(console, "error").mockImplementation(() => {});
    const recuperati: unknown[] = [];

    await act(async () => {
      radice = hydrateRoot(contenitore, <PaginaSito dati={pagina} />, { onRecoverableError: errore => recuperati.push(errore) });
    });

    expect(recuperati).toEqual([]);
    expect(errori).not.toHaveBeenCalled();
    expect(contenitore.textContent).toContain("Mercati di prova");
  });
});
