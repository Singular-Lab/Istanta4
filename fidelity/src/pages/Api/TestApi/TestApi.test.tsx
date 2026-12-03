// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/SessionChecker", () => ({ default: <T,>(Componente: T) => Componente }));
vi.mock("./ProvaDato", () => ({ default: () => <p>Prova dei dati della GDO</p> }));

import TestApiPage from ".";

describe("Prova delle API", () => {
  it("prova solo i dati della GDO, senza gli endpoint del plugin", () => {
    render(<MemoryRouter><TestApiPage /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: "Prova delle API" })).toBeInTheDocument();
    expect(screen.getByText("Prova dei dati della GDO")).toBeInTheDocument();
    expect(screen.queryByText("Endpoint del plugin")).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Cosa provare" })).not.toBeInTheDocument();
  });
});
