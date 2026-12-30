// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsdom non implementa ResizeObserver, usato da Headless UI per il menu ancorato delle azioni del workspace
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const finti = vi.hoisted(() => ({ permessi: new Set<string>() }));

vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));
vi.mock("@/context/NotificationContext", () => ({
  useNotification: () => ({
    showNotification: vi.fn(),
    notifica: { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() },
  }),
}));
vi.mock("@/context/PermissionContext", () => ({
  usePermissionContext: () => ({ hasPermission: (codice: string) => finti.permessi.has(codice), loading: false }),
}));

import { ServerCall } from "../../../lib/server_call";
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
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
};

/** La fase del nuovo sito delle offerte; le altre letture non rispondono. */
const sitoInFase = (fase: "spento" | "programmato" | "in-linea") =>
  vi.mocked(ServerCall.get).mockReset().mockImplementation(((percorso: string) =>
    percorso === "/sito-web/indirizzi" ? Promise.resolve({ fase, indirizzi: [] }) : new Promise(() => {})) as typeof ServerCall.get);

describe("Workspace WebPliant", () => {
  beforeEach(() => {
    finti.permessi = new Set(["webpliant.visualizza", "webpliant.configura"]);
    sitoInFase("spento");
  });

  describe("con il nuovo sito in linea", () => {
    it("i workspace si vedono ma non si creano, clonano, eliminano o aprono nell'editor", async () => {
      sitoInFase("in-linea");
      apri();

      expect(await screen.findByText("I workspace sono in sola lettura")).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Volantino Toscana" })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /Volantino Toscana/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Azioni di Volantino Toscana" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Crea workspace" })).not.toBeInTheDocument();
      expect(screen.queryByText(/L'editor si apre/)).not.toBeInTheDocument();
    });

    it("porta alla pagina Sito web solo chi la può aprire", async () => {
      sitoInFase("in-linea");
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

    it("senza workspace non propone di crearne", async () => {
      sitoInFase("in-linea");
      apri({ ...DATI, workspaces: [] });

      expect(await screen.findByText("Non ci sono workspace da consultare.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Crea workspace" })).not.toBeInTheDocument();
    });
  });

  it("prima della data di avvio del nuovo sito resta tutto come prima", async () => {
    sitoInFase("programmato");
    apri();

    await waitFor(() => expect(ServerCall.get).toHaveBeenCalledWith("/sito-web/indirizzi"));
    await act(async () => {});
    expect(screen.getByRole("link", { name: /Volantino Toscana/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crea workspace" })).toBeInTheDocument();
    expect(screen.queryByText("I workspace sono in sola lettura")).not.toBeInTheDocument();
  });

  it("elenca i workspace e apre l'editor al nuovo indirizzo, in una nuova scheda", async () => {
    apri();

    expect(await screen.findByRole("heading", { level: 1, name: "Workspace WebPliant" })).toBeInTheDocument();
    const scheda = screen.getByRole("link", { name: /Volantino Toscana/ });
    expect(scheda).toHaveAttribute("href", "/webliant/workspace/editor?id=ws-1");
    expect(scheda).toHaveAttribute("target", "_blank");
  });

  it("senza il permesso delle impostazioni generali non porta all'aspetto del sito web", async () => {
    apri();

    await screen.findByRole("heading", { level: 1, name: "Workspace WebPliant" });
    expect(screen.queryByRole("link", { name: "Aspetto del sito web" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crea workspace" })).toBeInTheDocument();
  });

  it("con il permesso delle impostazioni generali porta alla sezione Aspetto del sito web delle Impostazioni GDO", async () => {
    finti.permessi.add("impostazioni.modifica_generali");
    apri();

    expect(await screen.findByRole("link", { name: "Aspetto del sito web" })).toHaveAttribute(
      "href",
      "/impostazioni-gdo?sezione=aspetto-sito-web"
    );
  });

  describe("elenco e azioni", () => {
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

    beforeEach(() => {
      vi.mocked(ServerCall.put).mockReset().mockResolvedValue(true);
      vi.mocked(ServerCall.delete).mockReset().mockResolvedValue(true);
    });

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
          percorso === "/get_config" ? Promise.resolve({ webpliant: {} }) : workspace()) as typeof ServerCall.get);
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

      it("un carosello nell'anteprima non crea sessione e wishlist di un visitatore", async () => {
        vi.mocked(ServerCall.post).mockReset().mockResolvedValue({ referenze: [], validita: "" });
        rispondi(() => Promise.resolve(pagina([{ id: "b1", type: "carousel", content: {} }])));
        apri({ ...PIU_WORKSPACE, workspaces: [PIU_WORKSPACE.workspaces[0]] });

        await screen.findByText("16 pagine");
        entraNellaFinestra();
        await waitFor(() => expect(ServerCall.post).toHaveBeenCalledWith("/get_filtered_referenze", expect.objectContaining({ idWorkspace: "ws-1", idArea: "a1", idCanale: "c1" })));
        expect(await screen.findByTestId("anteprima-homepage")).toBeInTheDocument();
        expect(ServerCall.put).not.toHaveBeenCalled();
      });

      it("se la pagina non arriva resta lo schema e la card continua a funzionare", async () => {
        rispondi(() => Promise.reject(new Error("rete")));
        apri({ ...PIU_WORKSPACE, workspaces: [PIU_WORKSPACE.workspaces[0]] });

        await screen.findByText("16 pagine");
        entraNellaFinestra();
        await waitFor(() => expect(ServerCall.get).toHaveBeenCalledWith("/prendiWorkspaceDaID/ws-1?isEditor=false"));
        expect(screen.queryByTestId("anteprima-homepage")).not.toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Alfa" })).toBeInTheDocument();
      });
    });

    it("i filtri per area e canale si sommano e si azzerano", async () => {
      const utente = userEvent.setup();
      apri(PIU_WORKSPACE);

      await utente.selectOptions(await screen.findByRole("combobox", { name: "Area" }), "Sardegna");
      expect(screen.getByText("2 workspace")).toBeInTheDocument();
      await utente.selectOptions(screen.getByRole("combobox", { name: "Canale" }), "City");
      expect(screen.getAllByRole("link", { name: /Alfa|Beta|Gamma/ }).map((l) => l.textContent)).toEqual(["Gamma"]);

      await utente.type(screen.getByRole("searchbox", { name: "Cerca workspace" }), "zeta");
      await utente.click(screen.getByRole("button", { name: "Azzera filtri" }));
      expect(screen.getByText("3 workspace")).toBeInTheDocument();
    });

    it("Clona, aperto da tastiera, manda il workspace di partenza e il punto vendita", async () => {
      const utente = userEvent.setup();
      apri(PIU_WORKSPACE);

      (await screen.findByRole("button", { name: "Azioni di Alfa" })).focus();
      await utente.keyboard("{Enter}");
      await utente.click(await screen.findByRole("menuitem", { name: "Clona" }));
      const finestra = await screen.findByRole("dialog");
      expect(within(finestra).getByRole("textbox", { name: /Nome del workspace/ })).toHaveValue("Alfa_COPIA");
      await utente.click(within(finestra).getByRole("button", { name: "Clona" }));

      await waitFor(() => expect(ServerCall.put).toHaveBeenCalledTimes(1));
      expect(ServerCall.put).toHaveBeenCalledWith("/aggiungiWorkspaceWebPliant", {
        nomeWorkspace: "Alfa_COPIA", idArea: "a1", idCanale: "c1", idPV: "pv1", idWorkspaceOrigine: "ws-1",
      });
    });

    it("Crea senza nome non manda nulla; con il nome parte da una homepage vuota", async () => {
      const utente = userEvent.setup();
      apri(PIU_WORKSPACE);

      await utente.click(await screen.findByRole("button", { name: "Crea workspace" }));
      const finestra = await screen.findByRole("dialog");
      await utente.click(within(finestra).getByRole("button", { name: "Crea" }));
      expect(await within(finestra).findByText("Il nome del workspace è obbligatorio")).toBeInTheDocument();
      expect(ServerCall.put).not.toHaveBeenCalled();

      await utente.type(within(finestra).getByRole("textbox", { name: /Nome del workspace/ }), "Nuovo");
      await utente.click(within(finestra).getByRole("button", { name: "Crea" }));
      await waitFor(() => expect(ServerCall.put).toHaveBeenCalledTimes(1));
      expect(vi.mocked(ServerCall.put).mock.calls[0][1]).toMatchObject({
        nomeWorkspace: "Nuovo", webpliant: [{ tipo: "HOMEPAGE", struttura: [] }], sitemap: [],
      });
    });

    it("se l'elenco non arriva lo dice, senza far credere che non ci siano workspace", async () => {
      apri({ ...PIU_WORKSPACE, workspaces: null });

      expect(await screen.findByRole("alert")).toHaveTextContent("Impossibile caricare i workspace");
      expect(screen.queryByText("Nessun workspace")).not.toBeInTheDocument();
    });
  });
});
