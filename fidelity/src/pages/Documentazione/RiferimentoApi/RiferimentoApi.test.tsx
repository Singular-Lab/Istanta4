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
      campi: [{ campo: "promo.nome", tipo: "testo", etichetta: "Promozione" }],
      parametri: [{ nome: "periodo", tipo: "testo", titolo: "Periodo", descrizione: "Quale periodo", valori: ["attivi", "storico"] }],
      collegamenti: [{ dato: "insight_volantino", parametro: "idKit", daCampo: "id", titolo: "Con gli insight" }],
    },
    { codice: "insight_volantino", titolo: "Insight", descrizione: "Insight", campiLiberi: true, campi: [], parametri: [{ nome: "idKit", tipo: "testo", titolo: "Volantino", descrizione: "Id", obbligatorio: true }] },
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
    expect(screen.getByText("promo.nome")).toBeInTheDocument();
    expect(screen.getByText(/insight_volantino \(idKit = \{id\}\)/)).toBeInTheDocument();
    expect(screen.getByText("GET o POST /api/v1/q/insight_volantino")).toBeInTheDocument();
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
