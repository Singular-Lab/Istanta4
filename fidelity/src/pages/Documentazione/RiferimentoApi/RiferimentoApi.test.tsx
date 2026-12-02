// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const finti = vi.hoisted(() => ({ catalogo: undefined as unknown, errore: false, get: vi.fn() }));

vi.mock("@/components/SessionChecker", () => ({ default: <T,>(Componente: T) => Componente }));
vi.mock("../../../../lib/server_call", () => ({ ServerCall: { get: finti.get } }));
vi.mock("../../Api/Query/hooks", () => ({ useCatalogo: () => ({ data: finti.catalogo, isLoading: false, isError: finti.errore }) }));

import RiferimentoApiPage, { CODICI_ERRORE } from ".";

const catalogo = {
  dati: [
    {
      codice: "volantini", titolo: "Volantini", descrizione: "I volantini pubblicati", campiLiberi: false,
      campi: [{ campo: "promozione.nome", tipo: "testo", etichetta: "Promozione" }],
      parametri: [{ nome: "periodo", tipo: "testo", titolo: "Periodo", descrizione: "Quale periodo", valori: ["attivi", "storico"] }],
      collegamenti: [{ dato: "prodotti_volantino", parametro: "id_volantino", daCampo: "id", titolo: "Con i prodotti" }],
    },
    {
      codice: "prodotti_volantino", titolo: "Prodotti", descrizione: "I prodotti", campiLiberi: false,
      campi: [
        { campo: "foto", tipo: "elenco", etichetta: "Foto", voci: "url" },
        { campo: "referenze", tipo: "elenco", etichetta: "Referenze del box", voci: [{ campo: "ean", tipo: "elenco", etichetta: "EAN", voci: "testo" }] },
        { campo: "dati_installazione", tipo: "elenco", etichetta: "Campi dell'installazione", voci: "oggetto", suRichiesta: true },
      ],
      parametri: [{ nome: "id_volantino", tipo: "testo", titolo: "Volantino", descrizione: "Id", obbligatorio: true }],
    },
  ],
  funzioni: [],
};

describe("Riferimento delle API dei dati", () => {
  beforeEach(() => {
    finti.catalogo = catalogo;
    finti.errore = false;
    finti.get.mockReset();
  });

  it("mostra ogni dato con indirizzo, parametri, campi e collegamenti", () => {
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByText("GET o POST /api/v1/q/volantini")).toBeInTheDocument();
    expect(screen.getByText("periodo")).toBeInTheDocument();
    expect(screen.getByText(/attivi, storico/)).toBeInTheDocument();
    expect(screen.getByText("promozione.nome")).toBeInTheDocument();
    expect(screen.getByText(/prodotti_volantino \(id_volantino = \{id\}\)/)).toBeInTheDocument();
    expect(screen.getByText("GET o POST /api/v1/q/prodotti_volantino")).toBeInTheDocument();
  });

  it("gli elenchi mostrano le loro voci e i campi a richiesta lo dicono", () => {
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByText("elenco di url")).toBeInTheDocument();
    expect(screen.getByText("referenze[].ean")).toBeInTheDocument();
    expect(screen.getByText(/Campi dell'installazione \(esce solo se indicato in campi\)/)).toBeInTheDocument();
  });

  it("elenca tutti i codici d'errore con il loro stato", () => {
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    for (const e of CODICI_ERRORE) expect(screen.getByText(e.codice)).toBeInTheDocument();
    expect(CODICI_ERRORE.find((e) => e.codice === "LIMITE_RAGGIUNTO")?.stato).toBe(429);
  });

  it("senza il permesso lo dice e non offre lo schema", () => {
    finti.catalogo = undefined;
    finti.errore = true;
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByText("Il catalogo non è disponibile")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Scarica lo schema/ })).toBeDisabled();
  });

  it("lo schema si scarica con la sessione", async () => {
    finti.get.mockResolvedValue({ data: { openapi: "3.0.3" } });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const utente = userEvent.setup();
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    await utente.click(screen.getByRole("button", { name: /Scarica lo schema/ }));

    expect(finti.get).toHaveBeenCalledWith("/api-gdo/openapi");
    expect(clic).toHaveBeenCalled();
    clic.mockRestore();
  });
});
