// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Layout from "./index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Il layout vero, con al posto di store, sessione, dati e pannelli dei finti che non disegnano niente:
// qui conta solo dove stanno nel DOM il menu laterale e la barra in alto.
vi.mock("@/context/PermissionContext", () => ({ usePermissionContext: () => ({ hasPermission: () => false }) }));
vi.mock("@/stores/hooks", () => ({ useAppDispatch: () => () => undefined, useAppSelector: () => undefined }));
vi.mock("@/stores/sideMenuSlice_istanta", () => ({
  fetchSideMenu: () => ({ type: "finto" }),
  selectSideMenu: () => [],
  selectSideMenuError: () => null,
}));
vi.mock("./side-menu", () => ({ nestedMenu: () => [] }));
vi.mock("./SideMenu", () => ({ default: () => <div>voci del menu</div> }));
vi.mock("./IndicatoreNavigazione", () => ({ default: () => null }));
vi.mock("./SelettoreTema", () => ({ default: () => null }));
vi.mock("./useSimpleBar", () => ({ useSimpleBar: () => ({ current: null }) }));
vi.mock("@/components/Base/IconButton", () => ({
  default: ({ etichetta, onClick }: { etichetta: string; onClick?: () => void }) => (
    <button type="button" aria-label={etichetta} onClick={onClick} />
  ),
}));
vi.mock("@/components/ActivitiesPanel", () => ({ default: () => null }));
vi.mock("@/components/NotificationsPanel", () => ({ default: () => null }));
vi.mock("@/components/QuickSearch", () => ({ default: () => null }));
vi.mock("@/components/QuickSearch/PulsanteRicercaVeloce", () => ({ default: () => null }));
vi.mock("@/components/SwitchAccount", () => ({ default: () => null }));
vi.mock("@/components/MaintenanceBanner", () => ({ default: () => null }));
vi.mock("@/components/Base/SmartBreadcrumb", () => ({ default: () => <span>percorso della pagina</span> }));
vi.mock("../../components/AppLoaderBridge", () => ({ AppLoaderBridge: () => null }));
vi.mock("@/components/Base/ContextMenu", () => ({
  ContextMenu: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/Base/Headless/Menu", () => {
  const Menu = Object.assign(() => null, { Button: () => null, Items: () => null, Item: () => null, Divider: () => null });
  return { default: Menu };
});
vi.mock("@/components/AccessoNegato", async () => {
  const { createContext } = await import("react");
  return { default: () => null, DentroLayoutContext: createContext(false) };
});
vi.mock("@/components/SessionChecker", async () => {
  const { createContext } = await import("react");
  return { default: <P,>(Componente: P) => Componente, AccessoPaginaContext: createContext(true) };
});
vi.mock("@/context/UserContext.tsx", () => ({ useUser: () => ({ user: { id: "utente", outsider: true } }) }));
vi.mock("@/hooks/useSocket", () => ({
  SocketProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/query/query", () => ({
  useFetchAttivita: () => ({ data: [] }),
  useFetchAvvisoManutenzione: () => ({ data: undefined }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useMutation: () => ({ mutate: () => undefined }),
}));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { getUrl: () => "http://fidelity.test", get: async () => ({}) } }));

let contenitore: HTMLDivElement;
let radice: Root;

const menu = () => contenitore.querySelector<HTMLElement>(".side-menu")!;
const barraInAlto = () => contenitore.querySelector<HTMLElement>(".top-bar")!;
// Il comando in fondo al menu: sta nel pannello delle voci
const comandoDelMenu = () => contenitore.querySelector<HTMLElement>('button[aria-label="Espandi menu"]')!;
const menuRiaperto = () => menu().classList.contains("side-menu--on-hover");

// React ricava mouseenter e mouseleave da mouseover e mouseout, confrontando bersaglio e relatedTarget
function puntatoreDa(da: Element, a: Element) {
  act(() => {
    da.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: a }));
    a.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: da }));
  });
}

describe("menu laterale compresso e barra in alto", () => {
  beforeEach(async () => {
    localStorage.setItem("fidelity.menu-compresso", "1");
    vi.stubGlobal("fetch", async () => ({ ok: false }));
    contenitore = document.createElement("div");
    document.body.appendChild(contenitore);
    radice = createRoot(contenitore);
    await act(async () => {
      radice.render(
        <MemoryRouter>
          <Layout />
        </MemoryRouter>,
      );
    });
  });

  afterEach(() => {
    act(() => radice.unmount());
    contenitore.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("parte compresso, come scelto dall'operatore", () => {
    expect(menu().classList.contains("side-menu--collapsed")).toBe(true);
    expect(menuRiaperto()).toBe(false);
  });

  it("il puntatore sulla barra in alto non riapre il menu", () => {
    puntatoreDa(document.body, barraInAlto());
    expect(menuRiaperto()).toBe(false);

    puntatoreDa(barraInAlto(), barraInAlto().querySelector("span")!);
    expect(menuRiaperto()).toBe(false);
  });

  it("il puntatore sul menu lo riapre e uscendo torna alle sole icone", () => {
    puntatoreDa(document.body, comandoDelMenu());
    expect(menuRiaperto()).toBe(true);

    puntatoreDa(comandoDelMenu(), document.body);
    expect(menuRiaperto()).toBe(false);
  });

  it("passando dal menu alla barra in alto il menu si richiude", () => {
    puntatoreDa(document.body, comandoDelMenu());
    expect(menuRiaperto()).toBe(true);

    puntatoreDa(comandoDelMenu(), barraInAlto());
    expect(menuRiaperto()).toBe(false);
  });
});
