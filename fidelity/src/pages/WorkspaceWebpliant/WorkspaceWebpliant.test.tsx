// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom non implementa ResizeObserver, usato dall'anteprima della homepage
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const finti = vi.hoisted(() => ({ permessi: new Set<string>() }));

vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("@/context/PermissionContext", () => ({
  usePermissionContext: () => ({ hasPermission: (codice: string) => finti.permessi.has(codice), loading: false }),
}));
// Il box vero, con un contenuto semplice; Swiper misura il DOM, che in jsdom non ha dimensioni
vi.mock("../WebPliant/BoxRef/ref", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../WebPliant/BoxRef/ref")>()),
  generaContenutoDinamico: ({ referenza }: { referenza: ReferenzeIstanta }) => <article>{String(referenza.dataFields.descrizione)}</article>,
}));
vi.mock("../WebPliant/CarouselSwiper", () => ({
  default: ({ referenze, config }: { referenze: ReferenzeIstanta[]; config: Config }) => referenze.map((referenza, indice) => <BoxRef key={indice} referenza={referenza} config={config} />),
}));

import { ServerCall } from "../../../lib/server_call";
import type { Config, ReferenzeIstanta } from "../../../lib/types";
import { createAppStore } from "@/stores/store";
import BoxRef from "../WebPliant/BoxRef";
import WorkspaceWebpliant from ".";

const DATI = {
  aree: [{ id: "a1", nome: "Toscana" }],
  canali: [{ id: "c1", nome: "Conad City" }],
  puntiVendita: [],
  workspaces: [
    { idWorkspace: "ws-1", nomeWorkspace: "Volantino Toscana", idArea: "a1", idCanale: "c1", idGDO: "g1", nomeArea: "Toscana", nomeCanale: "Conad City", webpliant: [], sitemap: [] },
  ],
};

const apri = (dati: object = DATI) => {
  const router = createMemoryRouter([{ path: "/webliant/workspace", loader: () => dati, element: <WorkspaceWebpliant /> }], {
    initialEntries: ["/webliant/workspace"],
  });
  return render(
    <Provider store={createAppStore()}>
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Provider>
  );
};

describe("Workspace WebPliant", () => {
  beforeEach(() => {
    finti.permessi = new Set(["webpliant.visualizza", "webpliant.configura"]);
    vi.mocked(ServerCall.get).mockReset().mockImplementation((() => new Promise(() => {})) as typeof ServerCall.get);
  });

  it("i workspace si vedono ma non si creano, clonano, eliminano o aprono nell'editor, nemmeno con tutti i permessi", async () => {
    finti.permessi = new Set(["webpliant.visualizza", "webpliant.configura", "webpliant.crea_workspace", "webpliant.elimina_workspace"]);
    apri();

    expect(await screen.findByRole("heading", { level: 1, name: "Workspace WebPliant" })).toBeInTheDocument();
    expect(screen.getByText("I workspace sono in sola lettura")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Volantino Toscana" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Volantino Toscana/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Azioni di Volantino Toscana" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crea workspace" })).not.toBeInTheDocument();
  });

  it("porta alla pagina Sito web solo chi la può aprire", async () => {
    const { unmount } = apri();
    await screen.findByText("I workspace sono in sola lettura");
    expect(screen.queryByRole("link", { name: "Apri la pagina Sito web" })).not.toBeInTheDocument();
    unmount();

    finti.permessi.add("webpliant.cura_sito");
    apri();
    const collegamento = await screen.findByRole("link", { name: "Apri la pagina Sito web" });
    expect(collegamento).toHaveAttribute("href", "/sito-web?scheda=volantini");
    expect(collegamento).toHaveAttribute("target", "_blank");
  });

  it("senza workspace lo dice, e non propone di crearne", async () => {
    apri({ ...DATI, workspaces: [] });

    expect(await screen.findByText("Non ci sono workspace da consultare.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crea workspace" })).not.toBeInTheDocument();
  });

  it("senza il permesso delle impostazioni generali non porta all'aspetto del sito web", async () => {
    apri();

    await screen.findByRole("heading", { level: 1, name: "Workspace WebPliant" });
    expect(screen.queryByRole("link", { name: "Aspetto del sito web" })).not.toBeInTheDocument();
  });

  it("con il permesso delle impostazioni generali porta alla sezione Aspetto del sito web delle Impostazioni GDO", async () => {
    finti.permessi.add("impostazioni.modifica_generali");
    apri();

    expect(await screen.findByRole("link", { name: "Aspetto del sito web" })).toHaveAttribute(
      "href",
      "/impostazioni-gdo?sezione=aspetto-sito-web"
    );
  });

  describe("elenco", () => {
    const PIU_WORKSPACE = {
      aree: [{ id: "a1", nome: "Toscana" }, { id: "a2", nome: "Sardegna" }],
      canali: [{ id: "c1", nome: "City" }, { id: "c2", nome: "Superstore" }],
      puntiVendita: [{ id: "pv1", nome: "Negozio Centro", citta: "Firenze" }],
      workspaces: [
        { idWorkspace: "ws-1", nomeWorkspace: "Alfa", idArea: "a1", idCanale: "c1", idPV: "pv1", nomeArea: "Toscana", nomeCanale: "City", numeroPagine: 16, blocchiHomepage: ["video", "carousel"] },
        { idWorkspace: "ws-2", nomeWorkspace: "Beta", idArea: "a2", idCanale: "c2", idPV: null, nomeArea: "Sardegna", nomeCanale: "Superstore", numeroPagine: 1, blocchiHomepage: [] },
        { idWorkspace: "ws-3", nomeWorkspace: "Gamma", idArea: "a2", idCanale: "c1", idPV: null, nomeArea: "Sardegna", nomeCanale: "City", numeroPagine: 0, blocchiHomepage: [] },
      ],
    };

    it("la card dice canale e area, punto vendita e numero di pagine", async () => {
      apri(PIU_WORKSPACE);

      expect(await screen.findByText("City Toscana, Negozio Centro")).toBeInTheDocument();
      expect(screen.getByText("16 pagine")).toBeInTheDocument();
      expect(screen.getByText("1 pagina")).toBeInTheDocument();
      expect(screen.getByText("Nessuna pagina")).toBeInTheDocument();
    });

    describe("anteprima della homepage", () => {
      const entrate: (() => void)[] = [];
      const pagina = (struttura: object[]) => ({ webpliant: [{ id: "p1", tipo: "HOMEPAGE", nome: "Homepage", struttura }] });
      const rispondi = (workspace: () => Promise<unknown>) =>
        vi.mocked(ServerCall.get).mockReset().mockImplementation(((percorso: string) =>
          percorso === "/get_config" ? Promise.resolve({ webpliant: { stili: [{ condizioni: "default", struttura: {} }] } }) : workspace()) as typeof ServerCall.get);
      const entraNellaFinestra = () => act(() => entrate.forEach((entra) => entra()));

      beforeEach(() => {
        entrate.length = 0;
        vi.stubGlobal("IntersectionObserver", class {
          constructor(avvisa: (voci: { isIntersecting: boolean }[]) => void) {
            entrate.push(() => avvisa([{ isIntersecting: true }]));
          }
          observe() {}
          disconnect() {}
        });
      });
      afterEach(() => {
        vi.unstubAllGlobals();
        vi.mocked(ServerCall.get).mockReset();
      });

      it("chiede la pagina solo quando la card si vede, e ne mostra i blocchi, anche dentro le righe", async () => {
        rispondi(() => Promise.resolve(pagina([
          { id: "b1", type: "text", content: { text: "<p>Benvenuti</p>" } },
          { id: "b2", type: "row", content: {}, children: [{ id: "b3", type: "text", content: { text: "<p>Offerte</p>" } }] },
        ])));
        apri({ ...PIU_WORKSPACE, workspaces: [PIU_WORKSPACE.workspaces[0]] });

        await screen.findByText("16 pagine");
        expect(ServerCall.get).not.toHaveBeenCalledWith("/prendiWorkspaceDaID/ws-1?isEditor=false");

        entraNellaFinestra();
        expect(await screen.findByText("Benvenuti")).toBeInTheDocument();
        expect(screen.getByText("Offerte")).toBeInTheDocument();
        expect(screen.getByTestId("anteprima-homepage")).toHaveAttribute("inert");
      });

      it("un carosello con prodotti si disegna nell'anteprima, con le referenze del suo workspace e senza altre scritture", async () => {
        const referenza = { foto: ["f"], fotoExtra: [], groupElements: [], dataFields: { codice_referenza: "r1", descrizione: "Latte di prova" } };
        vi.mocked(ServerCall.post).mockReset().mockResolvedValue({ referenze: [referenza], validita: "Offerte valide oggi" });
        vi.mocked(ServerCall.put).mockReset();
        rispondi(() => Promise.resolve(pagina([{ id: "b1", type: "carousel", content: {} }])));
        apri({ ...PIU_WORKSPACE, workspaces: [PIU_WORKSPACE.workspaces[0]] });

        await screen.findByText("16 pagine");
        entraNellaFinestra();
        await waitFor(() => expect(ServerCall.post).toHaveBeenCalledWith("/get_filtered_referenze", expect.objectContaining({ idWorkspace: "ws-1", idArea: "a1", idCanale: "c1" })));
        // Senza un contesto attorno il box lanciava un errore, e al posto della pagina restava lo schema
        const anteprima = await screen.findByTestId("anteprima-homepage");
        expect(await within(anteprima).findByText("Latte di prova")).toBeInTheDocument();
        expect(ServerCall.put).not.toHaveBeenCalled();
      });

      it("se la pagina non arriva restano lo schema e la card", async () => {
        rispondi(() => Promise.reject(new Error("rete")));
        apri({ ...PIU_WORKSPACE, workspaces: [PIU_WORKSPACE.workspaces[0]] });

        await screen.findByText("16 pagine");
        entraNellaFinestra();
        await waitFor(() => expect(ServerCall.get).toHaveBeenCalledWith("/prendiWorkspaceDaID/ws-1?isEditor=false"));
        expect(screen.queryByTestId("anteprima-homepage")).not.toBeInTheDocument();
        expect(screen.getByRole("heading", { level: 2, name: "Alfa" })).toBeInTheDocument();
      });
    });

    it("i filtri per area e canale si sommano e si azzerano", async () => {
      const utente = userEvent.setup();
      apri(PIU_WORKSPACE);

      await utente.selectOptions(await screen.findByRole("combobox", { name: "Area" }), "Sardegna");
      expect(screen.getByText("2 workspace")).toBeInTheDocument();
      await utente.selectOptions(screen.getByRole("combobox", { name: "Canale" }), "City");
      expect(screen.getAllByRole("heading", { level: 2 }).map((titolo) => titolo.textContent)).toEqual(["Gamma"]);

      await utente.type(screen.getByRole("searchbox", { name: "Cerca workspace" }), "zeta");
      await utente.click(screen.getByRole("button", { name: "Azzera filtri" }));
      expect(screen.getByText("3 workspace")).toBeInTheDocument();
    });

    it("se l'elenco non arriva lo dice, senza far credere che non ci siano workspace", async () => {
      apri({ ...PIU_WORKSPACE, workspaces: null });

      expect(await screen.findByRole("alert")).toHaveTextContent("Impossibile caricare i workspace");
      expect(screen.queryByText("Nessun workspace")).not.toBeInTheDocument();
    });
  });
});
