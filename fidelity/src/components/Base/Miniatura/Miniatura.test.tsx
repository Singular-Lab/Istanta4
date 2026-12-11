// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Miniatura from ".";

describe("Miniatura", () => {
  it("ha come nome l'etichetta, con l'immagine decorativa, e apre al click", async () => {
    const onClick = vi.fn();
    const { container } = render(<Miniatura etichetta="Anteprima di Volantino Toscana" src="/copertina.jpg" onClick={onClick} />);

    const comando = screen.getByRole("button", { name: "Anteprima di Volantino Toscana" });
    await userEvent.click(comando);

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(comando).toHaveAttribute("type", "button");
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
  });

  it("si raggiunge con Tab e si apre con Invio", async () => {
    const onClick = vi.fn();
    render(<Miniatura etichetta="Pagina 3" src="/p3.jpg" onClick={onClick} />);

    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Pagina 3" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("senza immagine mostra il segnaposto e, disattivata, non apre", async () => {
    const onClick = vi.fn();
    const { container } = render(<Miniatura etichetta="Anteprima file.pdf" segnaposto="FileText" disabled onClick={onClick} />);

    await userEvent.click(screen.getByRole("button", { name: "Anteprima file.pdf" }));

    expect(onClick).not.toHaveBeenCalled();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("segna l'elemento corrente con aria-current e quello scelto con aria-pressed", () => {
    render(
      <>
        <Miniatura etichetta="Pagina 1" corrente="page" />
        <Miniatura etichetta="Pagina 2" />
        <Miniatura etichetta="Foto A" premuto />
      </>
    );

    expect(screen.getByRole("button", { name: "Pagina 1" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Pagina 2" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("button", { name: "Foto A" })).toHaveAttribute("aria-pressed", "true");
  });

  it("il velo Anteprima non entra nel nome", () => {
    render(<Miniatura etichetta="Anteprima di Kit 12" src="/k.jpg" velo />);

    expect(screen.getByRole("button", { name: "Anteprima di Kit 12" })).toBeInTheDocument();
  });
});
