// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Config, ReferenzeIstanta } from "../../../../lib/types";

const finti = vi.hoisted(() => ({ dispatch: vi.fn() }));

vi.mock("../../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("@/stores/hooks", () => ({ useAppDispatch: () => finti.dispatch }));
vi.mock("./ref", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ref")>()),
  generaContenutoDinamico: ({ referenza }: { referenza: ReferenzeIstanta }) => <article>{String(referenza.dataFields.descrizione)}</article>,
}));

import { ServerCall } from "../../../../lib/server_call";
import BoxRef from ".";

const CONFIG = { webpliant: { stili: [{ condizioni: "default", struttura: {} }] } } as unknown as Config;
const card = (codice: string) => (
  <BoxRef
    key={codice}
    referenza={{ foto: ["f"], fotoExtra: [], groupElements: [], dataFields: { codice_referenza: codice, descrizione: `Prodotto ${codice}` } } as unknown as ReferenzeIstanta}
    config={CONFIG}
  />
);

afterEach(() => {
  vi.clearAllMocks();
});

// Le anteprime dei workspace e il lettore di codici a barre: nessun contesto attorno, nessuna wishlist
describe("BoxRef", () => {
  it("si disegna da sola, senza provider attorno e senza chiamate al server", () => {
    render(<>{["r1", "r2", "r3"].map(card)}</>);

    expect(screen.getAllByRole("article").map((box) => box.textContent)).toEqual(["Prodotto r1", "Prodotto r2", "Prodotto r3"]);
    for (const metodo of [ServerCall.get, ServerCall.post, ServerCall.put]) expect(metodo).not.toHaveBeenCalled();
  });

  it("non ha pulsanti per la wishlist, e il doppio clic non chiama il server", () => {
    render(card("r1"));

    expect(screen.queryByRole("button", { name: /wishlist|lista|preferit/i })).not.toBeInTheDocument();
    fireEvent.doubleClick(screen.getByRole("article"));
    for (const metodo of [ServerCall.get, ServerCall.post, ServerCall.put]) expect(metodo).not.toHaveBeenCalled();
  });
});
