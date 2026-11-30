// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const finti = vi.hoisted(() => ({ dati: [] as unknown[] }));

vi.mock("../../../../lib/server_call", () => ({ ServerCall: { post: vi.fn(), get: vi.fn(), getUrl: () => "/api" } }));
vi.mock("../Query/hooks", () => ({
  useCatalogo: () => ({ data: { dati: finti.dati, funzioni: [] }, isLoading: false }),
  useOpzioniSorgenti: () => ({ data: { templates: [], tipiExport: [], campiReferenze: [], campiFile: [] } }),
}));
vi.mock("../../GestioneApi/components/test-api/MonacoJsonViewer", () => ({
  default: ({ value }: { value: string }) => <pre>{value}</pre>,
}));

import ProvaDato from "./ProvaDato";

const dato = (codice: string, titolo: string) => ({ codice, titolo, descrizione: `Descrizione ${titolo}`, campiLiberi: false, campi: [], parametri: [] });

describe("Prova dei dati", () => {
  beforeEach(() => {
    finti.dati = [dato("volantini", "Volantini"), dato("promozioni", "Promozioni")];
  });

  it("sceglie il dato e il costruttore segue la scelta", async () => {
    const utente = userEvent.setup();
    render(<MemoryRouter><ProvaDato /></MemoryRouter>);
    expect(document.body.textContent).toContain("/api/v1/q/volantini");

    await utente.selectOptions(screen.getByRole("combobox", { name: "Dato" }), "promozioni");
    expect(document.body.textContent).toContain("/api/v1/q/promozioni");
    expect(screen.getByText("Descrizione Promozioni")).toBeInTheDocument();
  });

  it("senza dati nel catalogo lo dice", () => {
    finti.dati = [];
    render(<MemoryRouter><ProvaDato /></MemoryRouter>);
    expect(screen.getByText("Nessun dato da provare")).toBeInTheDocument();
  });
});
