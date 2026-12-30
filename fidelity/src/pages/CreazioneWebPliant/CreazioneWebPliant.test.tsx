// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// jsdom non implementa ResizeObserver, usato da Headless UI e dai testi troncati
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("@/components/SessionChecker", () => ({ default: (Pagina: unknown) => Pagina }));
vi.mock("@/components/Base/SoloDaComputer", () => ({ soloDaComputer: (Pagina: unknown) => Pagina }));
vi.mock("@/context/UserContext", () => ({ useUser: () => ({ user: { id: "u1" } }) }));
vi.mock("@/context/NotificationContext", () => {
  const notifica = { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() };
  return { useNotification: () => ({ notifica, showNotification: vi.fn() }) };
});
vi.mock("@/context/PermissionContext", () => ({
  usePermissionContext: () => ({ hasPermission: () => true, loading: false }),
}));
// Pannelli pesanti (editor di testo e di codice, timeline), con i loro test
vi.mock("./sub-components/Setting", () => ({ default: () => <p>Impostazioni del blocco</p> }));
vi.mock("./sub-components/PromotionTimeline", () => ({ default: () => null }));

import { useNotification } from "@/context/NotificationContext";
import { ServerCall } from "../../../lib/server_call";
import CreazioneWebPliant from ".";
import { createAppStore } from "@/stores/store";

const WORKSPACE = {
  nomeWorkspace: "Volantino Toscana",
  idWorkspace: "ws-1",
  idGDO: "g1",
  idCanale: "c1",
  idArea: "a1",
  webpliant: [
    {
      id: "p1",
      nome: "Home",
      tipo: "HOMEPAGE",
      struttura: [
        { id: "t1", type: "text", parentId: "", content: { text: "<p>Benvenuti</p>" } },
        { id: "h1", type: "html", parentId: "", content: { html: "<p>Orari</p>" } },
      ],
    },
    {
      id: "p2",
      nome: "Offerte",
      tipo: "CATEGORIA",
      struttura: [
        {
          id: "g1",
          type: "griglia_referenze",
          parentId: "",
          content: { filters: [{ field: "reparto", operator: "equal", value: "Pane" }], filtriContesto: [] },
        },
      ],
    },
  ],
  sitemap: [{ id: "s1", titolo: "Menu", pagine_collegate: [{ id: "p2", titolo: "Offerte" }], impostazioni_avanzate: {} }],
};

const DATI = { dataWorkspace: WORKSPACE, config: { webpliant: {} }, contenutiAggiuntivi: [], listaUtentiOperatori: [], promos: [] };

const apri = (dati: object = DATI) => {
  const router = createMemoryRouter([{ path: "/", loader: () => structuredClone(dati), element: <CreazioneWebPliant /> }]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <Provider store={createAppStore()}>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Provider>
  );
};

const blocchi = () => screen.getAllByRole("toolbar").map((barra) => barra.getAttribute("aria-label"));
const inviato = () => vi.mocked(ServerCall.post).mock.calls[0][1] as { webpliant: unknown; sitemap: unknown };

describe("Editor del workspace WebPliant", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(ServerCall.get).mockReset().mockResolvedValue([]);
    vi.mocked(ServerCall.post).mockReset().mockResolvedValue(true);
  });

  it("un workspace non modificato si salva identico, anche dopo aver aperto tutte le pagine", async () => {
    const utente = userEvent.setup();
    apri();

    await utente.click(await screen.findByRole("button", { name: /^Offerte/ }));
    expect(screen.getByText("1 filtro")).toBeInTheDocument();
    expect(screen.queryByText("Modifiche non salvate")).not.toBeInTheDocument();
    await utente.click(screen.getByRole("button", { name: "Salva" }));

    await waitFor(() => expect(ServerCall.post).toHaveBeenCalledTimes(1));
    expect(inviato().webpliant).toEqual(WORKSPACE.webpliant);
    expect(inviato().sitemap).toEqual(WORKSPACE.sitemap);
  });

  it("sposta ed elimina un blocco, poi Annulla e Ripeti cambiano davvero la pagina", async () => {
    const utente = userEvent.setup();
    apri();

    const testo = await screen.findByRole("toolbar", { name: "Comandi del blocco Testo" });
    expect(screen.getByRole("button", { name: "Annulla" })).toBeDisabled();
    await utente.click(within(testo).getByRole("button", { name: "Sposta dopo" }));
    expect(blocchi()).toEqual(["Comandi del blocco HTML", "Comandi del blocco Testo"]);
    expect(screen.getByText("Modifiche non salvate")).toBeInTheDocument();

    await utente.click(within(screen.getByRole("toolbar", { name: "Comandi del blocco HTML" })).getByRole("button", { name: "Elimina elemento" }));
    expect(blocchi()).toEqual(["Comandi del blocco Testo"]);

    await utente.click(screen.getByRole("button", { name: "Annulla" }));
    await utente.click(screen.getByRole("button", { name: "Annulla" }));
    expect(blocchi()).toEqual(["Comandi del blocco Testo", "Comandi del blocco HTML"]);
    expect(screen.queryByText("Modifiche non salvate")).not.toBeInTheDocument();

    await utente.click(screen.getByRole("button", { name: "Ripeti" }));
    expect(blocchi()).toEqual(["Comandi del blocco HTML", "Comandi del blocco Testo"]);
  });

  // L'editor si apre ancora da un segnalibro, anche quando il nuovo sito è in linea e il server non salva più
  it("un salvataggio rifiutato mostra il messaggio del server e non perde le modifiche", async () => {
    const utente = userEvent.setup();
    const rifiuto = "I workspace WebPliant sono in sola lettura.";
    vi.mocked(ServerCall.post).mockRejectedValue(new Error(rifiuto));
    apri();

    const testo = await screen.findByRole("toolbar", { name: "Comandi del blocco Testo" });
    await utente.click(within(testo).getByRole("button", { name: "Elimina elemento" }));
    await utente.click(screen.getByRole("button", { name: "Salva" }));

    const { notifica } = useNotification();
    await waitFor(() => expect(notifica.errore).toHaveBeenCalledWith("Errore nel salvataggio", rifiuto));
    expect(screen.getByText("Modifiche non salvate")).toBeInTheDocument();
  });

  it("un clic nel pannello Blocchi aggiunge il blocco in fondo e lo seleziona", async () => {
    const utente = userEvent.setup();
    apri();

    await utente.click(await screen.findByRole("button", { name: "Blocchi" }));
    await utente.click(screen.getByRole("button", { name: "Immagine" }));

    expect(blocchi().at(-1)).toBe("Comandi del blocco Immagine");
    expect(await screen.findByText("Impostazioni del blocco")).toBeInTheDocument();
  });

  it("un secondo clic sulla voce aperta chiude il pannello", async () => {
    const utente = userEvent.setup();
    apri();

    const voce = await screen.findByRole("button", { name: "Pagine" });
    expect(voce).toHaveAttribute("aria-expanded", "true");
    await utente.click(voce);
    expect(voce).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "Pagine del workspace" })).not.toBeInTheDocument();
  });

  it("se il workspace non arriva lo dice e permette di riprovare", async () => {
    apri({ ...DATI, dataWorkspace: null });

    expect(await screen.findByRole("alert")).toHaveTextContent("Impossibile aprire il workspace");
    expect(screen.getByRole("button", { name: "Riprova" })).toBeInTheDocument();
  });
});
