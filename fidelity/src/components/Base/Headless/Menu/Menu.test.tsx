// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Menu, { ANCORAGGIO_MENU, type PosizioneMenu } from ".";

// jsdom non implementa ResizeObserver, usato da Headless UI per tenere l'elenco agganciato al pulsante
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

/** Un menu dentro un contenitore che taglia quello che esce (come le tabelle e le schede con overflow). */
const disegna = ({
  placement,
  onModifica,
  onElimina,
}: { placement?: PosizioneMenu; onModifica?: () => void; onElimina?: () => void } = {}) =>
  render(
    <div data-testid="contenitore" className="overflow-hidden">
      <Menu>
        <Menu.Button>Azioni</Menu.Button>
        <Menu.Items placement={placement}>
          <Menu.Item onClick={onModifica}>Modifica</Menu.Item>
          <Menu.Item onClick={onElimina}>Elimina</Menu.Item>
        </Menu.Items>
      </Menu>
    </div>
  );

describe("Menu", () => {
  it("l'elenco si apre in un portale nel body, fuori dal contenitore con overflow hidden", async () => {
    disegna();
    await userEvent.click(screen.getByRole("button", { name: "Azioni" }));

    const elenco = await screen.findByRole("menu");
    expect(screen.getByTestId("contenitore")).not.toContainElement(elenco);
    expect(document.body).toContainElement(elenco);
    expect(screen.getAllByRole("menuitem").map((voce) => voce.textContent)).toEqual(["Modifica", "Elimina"]);
    // Agganciato al pulsante da Headless UI e sopra barra in alto, Dialog e schermate a tutto schermo
    expect(elenco).toHaveAttribute("data-anchor");
    expect(elenco).toHaveClass("z-[10000]");
  });

  it("le posizioni di sempre diventano quelle di anchor: bottom-end diventa bottom end", () => {
    expect(ANCORAGGIO_MENU["bottom-end"]).toBe("bottom end");
    expect(ANCORAGGIO_MENU.top).toBe("top");
    expect(ANCORAGGIO_MENU["left-start"]).toBe("left start");
    expect(Object.keys(ANCORAGGIO_MENU)).toHaveLength(12);
    for (const [posizione, ancoraggio] of Object.entries(ANCORAGGIO_MENU)) {
      expect(ancoraggio, posizione).toBe(posizione.replace("-", " "));
    }
  });

  it("con placement top l'elenco si apre lo stesso nel portale, con le stesse voci", async () => {
    disegna({ placement: "top" });
    await userEvent.click(screen.getByRole("button", { name: "Azioni" }));

    const elenco = await screen.findByRole("menu");
    expect(screen.getByTestId("contenitore")).not.toContainElement(elenco);
    expect(screen.getAllByRole("menuitem")).toHaveLength(2);
  });

  it("da tastiera: Invio apre sulla prima voce, freccia giu' passa alla seconda e Invio la sceglie", async () => {
    const onModifica = vi.fn();
    const onElimina = vi.fn();
    disegna({ onModifica, onElimina });

    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Azioni" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{Enter}");

    expect(onElimina).toHaveBeenCalledTimes(1);
    expect(onModifica).not.toHaveBeenCalled();
  });

  it("Esc chiude l'elenco e riporta il focus sul pulsante", async () => {
    disegna();
    const pulsante = screen.getByRole("button", { name: "Azioni" });
    await userEvent.click(pulsante);
    expect(await screen.findByRole("menu")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(pulsante).toHaveFocus();
  });
});
