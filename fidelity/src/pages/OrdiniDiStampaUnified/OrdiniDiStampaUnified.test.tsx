// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { STATO_ORDINI_STAMPA } from "../../../lib/enums";
import OrdiniDiStampaUnified from ".";

const finti = vi.hoisted(() => ({ put: vi.fn(), notifica: vi.fn() }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { put: finti.put } }));
vi.mock("../../components/SessionChecker", () => ({ default: (pagina: unknown) => pagina }));
vi.mock("@/context/PermissionContext", () => ({
  usePermissionContext: () => ({ hasPermission: () => true, loading: false }),
}));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: finti.notifica }) }));

describe("Nuovo ordine di stampa", () => {
  it.each([
    [STATO_ORDINI_STAMPA.IN_REVISIONE, false, "/ods-in-corso/revisione"],
    [STATO_ORDINI_STAMPA.FINITO, true, "/ods-completati/dettagli"],
  ] as const)("apre direttamente l'ordine restituito dal server in stato %s", async (stato, esistente, percorso) => {
    finti.put.mockResolvedValueOnce({ id_ordinistampa: "o1", stato_ordinistampa: stato, ordineGiaPresente: esistente });
    const router = createMemoryRouter([
      {
        path: "/nuovo-ods",
        element: <OrdiniDiStampaUnified />,
        loader: () => ({
          title: "Ordini di stampa · Nuovo ordine",
          description: "Seleziona una promozione",
          filterType: "nuovo",
          data: { promo: [{ id: "p1", nome: "Promo di prova" }], ordini: [] },
        }),
      },
      { path: percorso, element: <h1>Ordine aperto</h1> },
    ], { initialEntries: ["/nuovo-ods"] });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    );

    fireEvent.click(await screen.findByRole("button", { name: "Avvia ordine" }));
    fireEvent.click(await screen.findByRole("button", { name: "Crea e apri ordine" }));

    expect(await screen.findByRole("heading", { name: "Ordine aperto" })).toBeInTheDocument();
    expect(finti.put).toHaveBeenLastCalledWith("/creaOrdineDiStampa", { idPromo: "p1" });
    expect(router.state.location).toMatchObject({ pathname: percorso, search: "?id=o1" });
  });
});
