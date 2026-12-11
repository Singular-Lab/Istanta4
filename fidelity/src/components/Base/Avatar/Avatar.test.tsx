// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Avatar, { coloreDaChiave, iniziali, testoSuColore } from ".";

describe("iniziali", () => {
  it.each([
    ["Mario Rossi", "MR"],
    ["Sapori & Dintorni", "SD"],
    ["Superstore", "SU"],
    ["Conad City", "CC"],
    ["Dell'Orto", "DO"],
    ["Il Viaggiator Goloso", "VG"],
  ])("%s → %s", (nome, attese) => {
    expect(iniziali(nome)).toBe(attese);
  });

  it("senza saltare le parole vuote, per le insegne", () => {
    expect(iniziali("Conad Per Me", "", { saltaParoleVuote: false })).toBe("CP");
    expect(iniziali("Conad Per Me")).toBe("CM");
  });

  it("senza lettere usa la sigla, poi il punto di domanda", () => {
    expect(iniziali("&", "bio")).toBe("BI");
    expect(iniziali("  ")).toBe("?");
  });
});

describe("coloreDaChiave e testoSuColore", () => {
  it("la stessa chiave ha sempre lo stesso colore", () => {
    expect(coloreDaChiave("utente-42")).toBe(coloreDaChiave("utente-42"));
  });

  it("sceglie il testo scuro sui colori chiari e chiaro su quelli scuri", () => {
    expect(testoSuColore("#84cc16")).toBe("text-slate-900");
    expect(testoSuColore("#6366f1")).toBe("text-white");
    expect(testoSuColore("rosso")).toBeNull();
  });
});

describe("Avatar", () => {
  it("mostra le iniziali e ha come nome quello della persona", () => {
    render(<Avatar nome="Giulia Bianchi" chiave="u-1" />);

    const avatar = screen.getByRole("img", { name: "Giulia Bianchi" });
    expect(avatar).toHaveTextContent("GB");
    expect(avatar).toHaveStyle({ backgroundColor: coloreDaChiave("u-1") });
  });

  it("decorativo non si legge", () => {
    const { container } = render(<Avatar nome="Giulia Bianchi" decorativo />);

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("con la foto mostra l'immagine al posto delle iniziali", () => {
    const { container } = render(<Avatar nome="Giulia Bianchi" src="/foto.jpg" />);

    expect(container.querySelector("img")).toHaveAttribute("src", "/foto.jpg");
    expect(screen.getByRole("img", { name: "Giulia Bianchi" })).not.toHaveTextContent("GB");
  });
});
