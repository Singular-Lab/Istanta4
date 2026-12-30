// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID_DATI_SITO, ID_RADICE_SITO } from "../../lib/sitoWeb/tipi";
import { offerteDiProva, paginaDiProva } from "./datiDiProva";
import { PaginaSito } from "./PaginaSito";

// jsdom non implementa ResizeObserver, usato dal palco dello sfogliabile
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const dati = paginaDiProva({ offerte: offerteDiProva(3) });
const HTML_PAGINA = renderToString(<PaginaSito dati={dati} />);
const radice = `<div id="${ID_RADICE_SITO}">${HTML_PAGINA}</div>`;
const SCRIPT_DATI = `<script type="application/json" id="${ID_DATI_SITO}">${JSON.stringify(dati)}</script>`;

// Lo sfogliabile si importa dentro il test: con la suite intera in corso ci mette piu' di un secondo
const PRIMO_CARICAMENTO = { timeout: 10_000 };
const ricarica = vi.fn();
const avvia = async (html: string) => {
  document.body.innerHTML = html;
  await act(async () => {
    await import("./ingresso");
  });
};
const fileMancante = () => window.dispatchEvent(new Event("vite:preloadError"));

beforeEach(() => {
  vi.resetModules();
  ricarica.mockReset();
  sessionStorage.clear();
  // Il volantino aperto sta nell'indirizzo (#volantino): del location vero serve l'ancora di adesso
  const { location } = window;
  window.history.replaceState(null, "", "/");
  vi.stubGlobal("location", {
    ...location,
    get hash() {
      return location.hash;
    },
    reload: ricarica,
  });
});

afterEach(() => {
  vi.doUnmock("@/components/Sfogliabile/Palco");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ingresso del sito delle offerte", () => {
  it("senza i dati, o senza il contenitore, non fa niente", async () => {
    await avvia(radice);
    fireEvent.click(screen.getByRole("button", { name: "Sfoglia a tutto schermo" }));
    expect(screen.queryByText("Apertura del volantino...")).not.toBeInTheDocument();

    vi.resetModules();
    await avvia(`<p>Un'altra pagina</p>${SCRIPT_DATI}`);
    expect(document.body.firstElementChild).toHaveTextContent("Un'altra pagina");

    fileMancante();
    expect(ricarica).not.toHaveBeenCalled();
  });

  it("aggancia l'HTML del server con gli stessi dati e apre lo sfogliabile a richiesta", async () => {
    const errori = vi.spyOn(console, "error").mockImplementation(() => {});
    await avvia(radice + SCRIPT_DATI);

    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sfoglia a tutto schermo" }));

    expect(await screen.findByRole("region", { name: "Pagine del volantino" }, PRIMO_CARICAMENTO)).toBeInTheDocument();
    expect(errori).not.toHaveBeenCalled();
  });

  it("se lo sfogliabile non arriva, il resto della pagina resta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.doMock("@/components/Sfogliabile/Palco", () => {
      throw new Error("file mancante");
    });
    await avvia(radice + SCRIPT_DATI);
    fireEvent.click(screen.getByRole("button", { name: "Sfoglia a tutto schermo" }));

    expect(await screen.findByRole("alert", {}, PRIMO_CARICAMENTO)).toHaveTextContent("Il volantino da sfogliare non si apre");
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("se manca un file della versione precedente ricarica la pagina una volta sola", async () => {
    await avvia(radice + SCRIPT_DATI);

    fileMancante();
    fileMancante();

    expect(ricarica).toHaveBeenCalledTimes(1);
  });
});
