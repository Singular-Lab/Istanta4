// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, Link, Outlet, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import IndicatoreNavigazione from "./IndicatoreNavigazione";

const testoAttesa = "Caricamento pagina...";
let router: ReturnType<typeof createMemoryRouter> | undefined;

function monta(paginaIniziale = "/") {
  let completa!: () => void;
  const attesa = new Promise<null>((resolve) => {
    completa = () => resolve(null);
  });

  router = createMemoryRouter([
    {
      element: (
        <>
          <nav aria-label="Menu principale">
            <Link to="/lenta">Pagina lenta</Link>
            <Link to="/rapida">Pagina rapida</Link>
          </nav>
          <main>
            <IndicatoreNavigazione />
            <Outlet />
          </main>
        </>
      ),
      children: [
        { index: true, element: <h1>Pagina iniziale</h1> },
        { path: "lenta", loader: () => attesa, element: <h1>Contenuto lento</h1> },
        { path: "rapida", element: <h1>Contenuto rapido</h1> },
        { path: "webpliant", element: <h1>WebPliant</h1> },
      ],
    },
  ], { initialEntries: [paginaIniziale] });
  render(<RouterProvider router={router} />);

  return () => act(async () => {
    completa();
    await attesa;
  });
}

function apriDalMenu(nome: string) {
  fireEvent.click(within(screen.getByRole("navigation", { name: "Menu principale" }))
    .getByRole("link", { name: nome }));
}

function trascorrono(millisecondi: number) {
  act(() => {
    vi.advanceTimersByTime(millisecondi);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  cleanup();
  router?.dispose();
  router = undefined;
  vi.useRealTimers();
});

describe("IndicatoreNavigazione", () => {
  it("non compare quando la navigazione finisce prima di 200 ms", async () => {
    const completa = monta();
    apriDalMenu("Pagina lenta");
    trascorrono(199);
    expect(screen.queryByText(testoAttesa)).not.toBeInTheDocument();

    await completa();
    trascorrono(200);
    expect(screen.getByRole("heading", { name: "Contenuto lento" })).toBeVisible();
    expect(screen.queryByText(testoAttesa)).not.toBeInTheDocument();
  });

  it("annuncia la navigazione lenta nella pagina fino al completamento", async () => {
    const completa = monta();
    apriDalMenu("Pagina lenta");
    trascorrono(200);

    const stato = within(screen.getByRole("main")).getByRole("status");
    expect(stato).toHaveTextContent(testoAttesa);
    expect(stato).toHaveClass("pointer-events-none");
    expect(screen.getByRole("heading", { name: "Pagina iniziale" })).toBeVisible();

    await completa();
    expect(screen.getByRole("heading", { name: "Contenuto lento" })).toBeVisible();
    expect(stato).toBeEmptyDOMElement();
  });

  it("consente di scegliere un'altra voce durante il caricamento", async () => {
    const completa = monta();
    apriDalMenu("Pagina lenta");
    trascorrono(200);
    expect(screen.getByText(testoAttesa)).toBeVisible();

    await act(async () => {
      apriDalMenu("Pagina rapida");
    });
    expect(screen.getByRole("heading", { name: "Contenuto rapido" })).toBeVisible();
    expect(screen.queryByText(testoAttesa)).not.toBeInTheDocument();

    await completa();
    expect(screen.getByRole("heading", { name: "Contenuto rapido" })).toBeVisible();
  });

  it("lascia a WebPliant il suo indicatore", async () => {
    const completa = monta("/webpliant");
    apriDalMenu("Pagina lenta");
    trascorrono(200);

    expect(screen.queryByText(testoAttesa)).not.toBeInTheDocument();
    await completa();
  });
});
