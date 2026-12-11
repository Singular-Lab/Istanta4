// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { IntestazioneEspandibile, RigaEspandibile, useEspandibile } from ".";

function Sezione({ riga = false, inizialeAperto = false }: { riga?: boolean; inizialeAperto?: boolean }) {
  const { aperto, setAperto, idContenuto } = useEspandibile(inizialeAperto);
  const Comando = riga ? RigaEspandibile : IntestazioneEspandibile;
  return (
    <div>
      <Comando aperto={aperto} onCambia={setAperto} controlla={idContenuto}>
        Anno 2026
      </Comando>
      {aperto && <p id={idContenuto}>Dettagli del 2026</p>}
    </div>
  );
}

describe("IntestazioneEspandibile", () => {
  it("parte chiusa, si apre al click e collega il contenuto con aria-controls", async () => {
    render(<Sezione />);

    const comando = screen.getByRole("button", { name: "Anno 2026" });
    expect(comando).toHaveAttribute("aria-expanded", "false");
    expect(comando).not.toHaveAttribute("aria-controls");
    expect(screen.queryByText("Dettagli del 2026")).not.toBeInTheDocument();

    await userEvent.click(comando);

    expect(comando).toHaveAttribute("aria-expanded", "true");
    const contenuto = screen.getByText("Dettagli del 2026");
    expect(comando).toHaveAttribute("aria-controls", contenuto.id);
  });

  it("si apre e si chiude da tastiera con Invio e Spazio", async () => {
    render(<Sezione />);

    await userEvent.tab();
    const comando = screen.getByRole("button", { name: "Anno 2026" });
    expect(comando).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    expect(comando).toHaveAttribute("aria-expanded", "true");

    await userEvent.keyboard(" ");
    expect(comando).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Dettagli del 2026")).not.toBeInTheDocument();
  });

  it("non invia i form in cui si trova", () => {
    render(<Sezione />);

    expect(screen.getByRole("button", { name: "Anno 2026" })).toHaveAttribute("type", "button");
  });
});

describe("RigaEspandibile", () => {
  it("può partire aperta e si chiude al click", async () => {
    render(<Sezione riga inizialeAperto />);

    const riga = screen.getByRole("button", { name: "Anno 2026" });
    expect(riga).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(riga);

    expect(riga).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Dettagli del 2026")).not.toBeInTheDocument();
  });

  it("disattivata non cambia stato", async () => {
    let cambiato = false;
    render(
      <RigaEspandibile aperto={false} onCambia={() => (cambiato = true)} disabled>
        Promo chiusa
      </RigaEspandibile>
    );

    await userEvent.click(screen.getByRole("button", { name: "Promo chiusa" }));

    expect(cambiato).toBe(false);
  });
});
