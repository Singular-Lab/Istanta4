// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it } from "vitest";
import { createAppStore } from "@/stores/store";
import { CHIAVE_TEMA } from "@/themes/tema";
import SelettoreTema from "./SelettoreTema";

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
  it("senza una scelta indica Sistema nel nome del pulsante", () => {
    disegna();
    expect(screen.getByRole("button", { name: "Tema: Sistema" })).toBeInTheDocument();
  });

  it("offre Chiaro, Scuro e Sistema, con la scelta attuale segnata", async () => {
    disegna();
    await userEvent.click(screen.getByRole("button", { name: "Tema: Sistema" }));

    const voci = screen.getAllByRole("menuitem");
    expect(voci.map((voce) => voce.textContent)).toEqual(["Chiaro", "Scuro", "Sistema, scelto"]);
  });

  it("scegliendo Scuro cambia la preferenza, la ricorda nel browser e la mostra", async () => {
    const negozio = disegna();
    await userEvent.click(screen.getByRole("button", { name: "Tema: Sistema" }));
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
    expect(screen.getByRole("button", { name: "Tema: Sistema" })).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    // Il menu si apre sulla prima voce: Chiaro
    await userEvent.keyboard("{Enter}");
    expect(negozio.getState().tema.preferenza).toBe("chiaro");
  });
});
