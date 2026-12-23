// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, type ReactNode } from "react";
import { createRoot, Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Layout from "./index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Il layout vero, come in sorvoloBarraInAlto.test.tsx, con dei finti che non disegnano niente. Qui i
// pulsanti tengono le loro classi e il menu dell'avatar mostra le sue voci: conta cosa c'è nella barra
// in alto sul telefono e sul computer. Lo schermo lo decide useMedia, finto anche lui.
const schermo = vi.hoisted(() => ({ telefono: false }));
vi.mock("@/hooks/useMedia", () => ({
  MEDIA_TELEFONO: "(max-width: 639.98px)",
  useMedia: () => schermo.telefono,
}));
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
vi.mock("./SelettoreTema", () => ({
  default: ({ className }: { className?: string }) => <button type="button" aria-label="Tema: Chiaro" className={className} />,
  SceltaTemaNelMenu: () => <div>scelta del tema</div>,
}));
vi.mock("./useSimpleBar", () => ({ useSimpleBar: () => ({ current: null }) }));
vi.mock("@/components/Base/IconButton", () => ({
  default: ({ etichetta, onClick, className }: { etichetta: string; onClick?: () => void; className?: string }) => (
    <button type="button" aria-label={etichetta} onClick={onClick} className={className} />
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
// Il menu dell'avatar sempre aperto: le sue voci stanno nel DOM
vi.mock("@/components/Base/Headless/Menu", () => {
  const Contenitore = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Menu = Object.assign(Contenitore, {
    Button: ({ children, "aria-label": nome }: { children?: ReactNode; "aria-label"?: string }) => (
      <button type="button" aria-label={nome}>{children}</button>
    ),
    Items: ({ children }: { children?: ReactNode }) => <div role="menu" aria-label="voci del menu utente">{children}</div>,
    Item: ({ children }: { children?: ReactNode }) => <div role="menuitem">{children}</div>,
    Divider: () => null,
  });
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

const barraInAlto = () => contenitore.querySelector<HTMLElement>(".top-bar")!;
const pulsante = (nome: string) => barraInAlto().querySelector<HTMLElement>(`button[aria-label="${nome}"]`);
const menuUtente = () => barraInAlto().querySelector<HTMLElement>('[aria-label="voci del menu utente"]')!;

async function apri(telefono: boolean) {
  schermo.telefono = telefono;
  await act(async () => {
    radice.render(
      <MemoryRouter>
        <Layout />
      </MemoryRouter>,
    );
  });
}

describe("barra in alto sul telefono", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", async () => ({ ok: false }));
    contenitore = document.createElement("div");
    document.body.appendChild(contenitore);
    radice = createRoot(contenitore);
  });

  afterEach(() => {
    act(() => radice.unmount());
    contenitore.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("sotto sm il pulsante del tema e lo schermo intero spariscono dalla barra", async () => {
    await apri(true);

    expect(pulsante("Tema: Chiaro")).toHaveClass("max-sm:hidden");
    expect(pulsante("Schermo intero")).toHaveClass("max-sm:hidden");
    // Menu, ricerca, notifiche e avatar restano
    for (const nome of ["Apri/chiudi menu", "Ricerca veloce", "Notifiche", "Menu utente"]) {
      expect(pulsante(nome)).not.toHaveClass("max-sm:hidden");
    }
  });

  it("sul telefono il tema si sceglie dal menu dell'avatar", async () => {
    await apri(true);

    expect(menuUtente()).toHaveTextContent("scelta del tema");
  });

  it("sul computer il menu dell'avatar non ripete la scelta del tema", async () => {
    await apri(false);

    expect(menuUtente()).not.toHaveTextContent("scelta del tema");
    expect(menuUtente()).toHaveTextContent("Esci");
  });
});
