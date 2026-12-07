// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { RUNTIME_KIT } from "../../../../lib/types";
import HeroBanner from "./HeroBanner";

// Spec interfaccia-operatore "Nome leggibile del kit di lavorazione": nel dettaglio il kit si chiama
// con formato, insegna e area; il titolo tecnico resta sotto come codice

const TITOLO = "VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY";
const kit = (campi: Partial<RUNTIME_KIT>) => ({ guidId: "k1", titolo: TITOLO, createdAt: new Date(), ...campi }) as RUNTIME_KIT;
const apri = (lavorazione: RUNTIME_KIT) =>
  render(
    <MemoryRouter>
      <HeroBanner lavorazione={lavorazione} />
    </MemoryRouter>
  );

describe("HeroBanner del dettaglio del kit", () => {
  it("il titolo è il nome leggibile e il titolo tecnico compare come codice", () => {
    apri(kit({ nome: "Volantino, Superstore Emilia" }));

    expect(screen.getByRole("heading", { level: 1, name: "Volantino, Superstore Emilia" })).toBeInTheDocument();
    expect(screen.getByText(`Codice: ${TITOLO}`)).toBeInTheDocument();
  });

  it("senza nome leggibile il titolo è quello tecnico, senza ripeterlo", () => {
    apri(kit({ nome: null }));

    expect(screen.getByRole("heading", { level: 1, name: TITOLO })).toBeInTheDocument();
    expect(screen.queryByText(/^Codice:/)).not.toBeInTheDocument();
  });
});
