// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/SessionChecker", () => ({ default: <T,>(Componente: T) => Componente }));

import DocumentazioneHubPage from ".";

const PAGINE_TOLTE = [
  "/gestione-api/keys",
  "/gestione-api/plugin",
  "/documentazione/panoramica",
  "/documentazione/guida-rapida",
  "/documentazione/api",
  "/documentazione/plugin",
  "/documentazione/filter-templates",
  "/documentazione/statistiche",
];

describe("Indice della documentazione", () => {
  it("documenta solo le API della GDO", () => {
    render(<MemoryRouter><DocumentazioneHubPage /></MemoryRouter>);

    const schede = screen.getAllByRole("link", { name: /Vai alla sezione/ });
    expect(schede).toHaveLength(1);
    expect(within(schede[0]).getByText("Riferimento dei dati")).toBeInTheDocument();
    expect(schede[0]).toHaveAttribute("href", "/documentazione/riferimento");
    expect(document.body.textContent).not.toMatch(/plugin|External API|Filter Template/i);
  });

  it("non porta a nessuna pagina delle API esterne", () => {
    render(<MemoryRouter><DocumentazioneHubPage /></MemoryRouter>);

    const indirizzi = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(indirizzi).toEqual(expect.arrayContaining(["/gestione-api/query", "/gestione-api/statistiche", "/gestione-api/test"]));
    for (const tolta of PAGINE_TOLTE) expect(indirizzi).not.toContain(tolta);
  });
});
