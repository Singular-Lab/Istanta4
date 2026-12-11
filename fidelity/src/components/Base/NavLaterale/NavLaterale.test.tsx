// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { GruppoNavLaterale, NavLaterale, VoceNavLaterale } from ".";

describe("NavLaterale", () => {
  it("segna la voce corrente con aria-current e lascia le altre senza", () => {
    render(
      <MemoryRouter>
        <NavLaterale etichetta="Sezioni del profilo">
          <VoceNavLaterale to="/profilo-utente" icona="User" corrente>
            Profilo
          </VoceNavLaterale>
          <VoceNavLaterale to="/profilo-utente?page=password" icona="Lock">
            Password
          </VoceNavLaterale>
        </NavLaterale>
      </MemoryRouter>
    );

    const nav = screen.getByRole("navigation", { name: "Sezioni del profilo" });
    expect(within(nav).getByRole("link", { name: "Profilo" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Password" })).not.toHaveAttribute("aria-current");
  });

  it("le voci con onClick sono pulsanti che non inviano i form e possono avere un conteggio", async () => {
    const onClick = vi.fn();
    render(
      <NavLaterale etichetta="Ruoli">
        <GruppoNavLaterale titolo="Utenti GDO" classeTitolo="hidden xl:block">
          <VoceNavLaterale onClick={onClick} corrente tipoCorrente="true" fine={<span>3</span>}>
            Marketing
          </VoceNavLaterale>
        </GruppoNavLaterale>
      </NavLaterale>
    );

    const voce = screen.getByRole("button", { name: "Marketing 3" });
    expect(voce).toHaveAttribute("type", "button");
    expect(voce).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("group", { name: "Utenti GDO" })).toContainElement(voce);
    expect(screen.getByText("Utenti GDO")).toHaveClass("hidden", "xl:block");
    await userEvent.click(voce);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("con href resta un link e passa il click a chi lo gestisce", async () => {
    const onClick = vi.fn((evento: React.MouseEvent) => evento.preventDefault());
    render(
      <NavLaterale etichetta="Impostazioni">
        <VoceNavLaterale href="?sezione=reparti" onClick={onClick}>
          Reparti
        </VoceNavLaterale>
      </NavLaterale>
    );

    await userEvent.click(screen.getByRole("link", { name: "Reparti" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
