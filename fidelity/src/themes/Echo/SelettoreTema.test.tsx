// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it } from "vitest";
import { createAppStore } from "@/stores/store";
import { setPreferenzaTema } from "@/stores/temaSlice";
import { CHIAVE_TEMA } from "@/themes/tema";
import { Menu } from "@/components/Base/Headless";
import SelettoreTema, { SceltaTemaNelMenu } from "./SelettoreTema";

// jsdom non implementa ResizeObserver, usato da Headless UI all'apertura del Menu
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const disegna = () => {
  const negozio = createAppStore();
  render(
    <Provider store={negozio}>
      <SelettoreTema />
    </Provider>
  );
  return negozio;
};

beforeEach(() => {
  localStorage.clear();
});

describe("SelettoreTema", () => {
  it("senza una scelta indica Chiaro nel nome del pulsante", () => {
    disegna();
    expect(screen.getByRole("button", { name: "Tema: Chiaro" })).toBeInTheDocument();
  });

  it("offre Chiaro, Scuro e Sistema, con la scelta attuale segnata", async () => {
    disegna();
    await userEvent.click(screen.getByRole("button", { name: "Tema: Chiaro" }));

    const voci = screen.getAllByRole("menuitem");
    expect(voci.map((voce) => voce.textContent)).toEqual(["Chiaro, scelto", "Scuro", "Sistema"]);
  });

  it("con Sistema scelto indica Sistema", async () => {
    // Lo slice legge il localStorage al caricamento del modulo: la scelta ricordata nel browser
    // la verifica tema.test.ts, qui conta come la mostra il selettore
    const negozio = disegna();
    act(() => {
      negozio.dispatch(setPreferenzaTema("sistema"));
    });
    await userEvent.click(screen.getByRole("button", { name: "Tema: Sistema" }));

    const voci = screen.getAllByRole("menuitem");
    expect(voci.map((voce) => voce.textContent)).toEqual(["Chiaro", "Scuro", "Sistema, scelto"]);
  });

  it("scegliendo Scuro cambia la preferenza, la ricorda nel browser e la mostra", async () => {
    const negozio = disegna();
    await userEvent.click(screen.getByRole("button", { name: "Tema: Chiaro" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Scuro" }));

    expect(negozio.getState().tema.preferenza).toBe("scuro");
    expect(localStorage.getItem(CHIAVE_TEMA)).toBe("scuro");
    const pulsante = screen.getByRole("button", { name: "Tema: Scuro" });

    await userEvent.click(pulsante);
    expect(within(screen.getByRole("menuitem", { name: /Scuro/ })).getByText(", scelto")).toBeInTheDocument();
  });

  it("si usa solo da tastiera", async () => {
    const negozio = disegna();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Tema: Chiaro" })).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    // Il menu si apre sulla prima voce, Chiaro: la freccia giu' porta a Scuro
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{Enter}");
    expect(negozio.getState().tema.preferenza).toBe("scuro");
  });
});

describe("SceltaTemaNelMenu, nel menu dell'avatar sul telefono", () => {
  const disegnaNelMenu = () => {
    const negozio = createAppStore();
    render(
      <Provider store={negozio}>
        <Menu>
          <Menu.Button>Menu utente</Menu.Button>
          <Menu.Items>
            <SceltaTemaNelMenu />
            <Menu.Item>Esci</Menu.Item>
          </Menu.Items>
        </Menu>
      </Provider>
    );
    return negozio;
  };

  it("mette in cima al menu il titolo Tema e le tre scelte, prima delle altre voci", async () => {
    disegnaNelMenu();
    await userEvent.click(screen.getByRole("button", { name: "Menu utente" }));

    expect(screen.getByText("Tema")).toBeInTheDocument();
    const voci = screen.getAllByRole("menuitem");
    expect(voci.map((voce) => voce.textContent)).toEqual(["Chiaro, scelto", "Scuro", "Sistema", "Esci"]);
  });

  it("scegliere Sistema dal menu cambia la preferenza come il pulsante della barra", async () => {
    const negozio = disegnaNelMenu();
    await userEvent.click(screen.getByRole("button", { name: "Menu utente" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Sistema" }));

    expect(negozio.getState().tema.preferenza).toBe("sistema");
    expect(localStorage.getItem(CHIAVE_TEMA)).toBe("sistema");
  });

  it("il pulsante della barra si può nascondere sul telefono", () => {
    const negozio = createAppStore();
    render(
      <Provider store={negozio}>
        <SelettoreTema className="max-sm:hidden" />
      </Provider>
    );

    expect(screen.getByRole("button", { name: "Tema: Chiaro" }).closest(".max-sm\\:hidden")).not.toBeNull();
  });
});
