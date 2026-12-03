// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "../Headless";
import { CampoData, CampoDataOra, CampoIntervalloDate, CampoOra, oggi, type Intervallo } from ".";

// Campi di data e ora di Fidelity: si scrive o si sceglie dal pannello, che si apre entrando nel campo.

function Data({ iniziale = "", onChange = vi.fn(), ...props }: { iniziale?: string; onChange?: (v: string) => void; min?: string; max?: string; espressioni?: string[] }) {
  const [valore, setValore] = useState(iniziale);
  return (
    <>
      <CampoData
        aria-label="Scadenza"
        value={valore}
        onChange={(v) => {
          setValore(v);
          onChange(v);
        }}
        {...props}
      />
      <button type="button" onClick={() => setValore("2027-01-15")}>
        Cambia da fuori
      </button>
    </>
  );
}

describe("CampoData", () => {
  it("si scrive come capita e si riscrive gg/mm/aaaa; il valore è AAAA-MM-GG", async () => {
    const utente = userEvent.setup();
    const onChange = vi.fn();
    render(<Data onChange={onChange} />);
    const campo = screen.getByLabelText("Scadenza");

    await utente.type(campo, "3/12/26");
    expect(onChange).not.toHaveBeenCalled();
    await utente.tab();

    expect(onChange).toHaveBeenLastCalledWith("2026-12-03");
    expect(campo).toHaveValue("03/12/2026");
    expect(campo).not.toHaveAttribute("aria-invalid");
  });

  it("una data completa vale già mentre si scrive", async () => {
    const onChange = vi.fn();
    render(<Data onChange={onChange} />);

    await userEvent.type(screen.getByLabelText("Scadenza"), "15/01/2027");

    expect(onChange).toHaveBeenLastCalledWith("2027-01-15");
  });

  it("una data che non esiste o fuori dai limiti resta scritta, segnata errata, e il valore è vuoto", async () => {
    const utente = userEvent.setup();
    const onChange = vi.fn();
    render(<Data iniziale="2026-12-01" onChange={onChange} max="2026-12-31" />);
    const campo = screen.getByLabelText("Scadenza");

    await utente.clear(campo);
    await utente.type(campo, "31/02/2026");
    await utente.tab();
    expect(campo).toHaveValue("31/02/2026");
    expect(campo).toHaveAttribute("aria-invalid", "true");
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(screen.getByRole("status")).toHaveTextContent("Data non valida: scrivi gg/mm/aaaa, al 31/12/2026.");

    await utente.clear(campo);
    await utente.type(campo, "05/01/2027");
    await utente.tab();
    expect(campo).toHaveAttribute("aria-invalid", "true");
  });

  it("un valore cambiato da fuori riscrive il campo", async () => {
    render(<Data iniziale="2026-12-01" />);
    expect(screen.getByLabelText("Scadenza")).toHaveValue("01/12/2026");

    await userEvent.click(screen.getByRole("button", { name: "Cambia da fuori" }));

    expect(screen.getByLabelText("Scadenza")).toHaveValue("15/01/2027");
  });

  it("entrando nel campo il calendario si apre e si può scrivere; Esc lo chiude", async () => {
    const utente = userEvent.setup();
    render(<Data iniziale="2026-12-01" />);
    const campo = screen.getByLabelText("Scadenza");

    await utente.click(campo);
    const pannello = screen.getByRole("dialog", { name: "Scegli la data" });
    expect(within(pannello).getByRole("grid", { name: "dicembre 2026" })).toBeInTheDocument();
    expect(campo).toHaveFocus();
    expect(campo).toHaveAttribute("aria-expanded", "true");

    await utente.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(campo).toHaveFocus();
  });

  it("anche con Tab il calendario si apre; uscendo dal campo si chiude", async () => {
    const utente = userEvent.setup();
    render(<Data />);

    await utente.tab();
    expect(screen.getByLabelText("Scadenza")).toHaveFocus();
    expect(screen.getByRole("dialog", { name: "Scegli la data" })).toBeInTheDocument();

    await utente.click(document.body);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("un giorno scelto dal calendario entra nel campo, che riprende il focus senza riaprirlo", async () => {
    const utente = userEvent.setup();
    const onChange = vi.fn();
    render(<Data iniziale="2026-12-01" onChange={onChange} />);

    await utente.click(screen.getByLabelText("Scadenza"));
    await utente.click(screen.getByRole("button", { name: "venerdì 18 dicembre 2026" }));

    expect(onChange).toHaveBeenCalledWith("2026-12-18");
    expect(screen.getByLabelText("Scadenza")).toHaveValue("18/12/2026");
    expect(screen.getByLabelText("Scadenza")).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("il pulsante e freccia giù portano il focus nel calendario", async () => {
    const utente = userEvent.setup();
    render(<Data iniziale="2026-12-01" />);

    await utente.click(screen.getByRole("button", { name: "Scegli la data" }));
    expect(screen.getByRole("button", { name: "martedì 1 dicembre 2026" })).toHaveFocus();

    await utente.keyboard("{Escape}");
    await utente.keyboard("{ArrowDown}");
    expect(screen.getByRole("button", { name: "martedì 1 dicembre 2026" })).toHaveFocus();
  });

  it("Oggi e Cancella nel pannello", async () => {
    const utente = userEvent.setup();
    const onChange = vi.fn();
    render(<Data iniziale="2026-12-01" onChange={onChange} />);

    await utente.click(screen.getByLabelText("Scadenza"));
    await utente.click(screen.getByRole("button", { name: "Cancella" }));
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(screen.getByLabelText("Scadenza")).toHaveValue("");

    await utente.click(screen.getByLabelText("Scadenza"));
    await utente.click(screen.getByRole("button", { name: "Oggi" }));
    expect(onChange).toHaveBeenLastCalledWith(oggi());
  });

  it("con le espressioni ne accetta una scritta o scelta, così com'è", async () => {
    const utente = userEvent.setup();
    const onChange = vi.fn();
    render(<Data onChange={onChange} espressioni={["oggi", "fine_mese"]} />);
    const campo = screen.getByLabelText("Scadenza");

    await utente.type(campo, "OGGI");
    await utente.tab();
    expect(onChange).toHaveBeenLastCalledWith("oggi");
    expect(campo).toHaveValue("oggi");

    await utente.click(campo);
    await utente.click(screen.getByRole("button", { name: "fine_mese" }));
    expect(onChange).toHaveBeenLastCalledWith("fine_mese");
  });

  it("dentro un dialogo il calendario si usa senza chiudere il dialogo", async () => {
    const utente = userEvent.setup();
    const onClose = vi.fn();
    const onChange = vi.fn();
    render(
      <Dialog open onClose={onClose}>
        <Dialog.Panel>
          <CampoData aria-label="Giorno" value="2026-12-01" onChange={onChange} />
        </Dialog.Panel>
      </Dialog>
    );

    await utente.click(await screen.findByLabelText("Giorno"));
    await utente.click(screen.getByRole("button", { name: "venerdì 18 dicembre 2026" }));
    await utente.click(screen.getByLabelText("Giorno"));
    await utente.keyboard("{Escape}");

    expect(onChange).toHaveBeenCalledWith("2026-12-18");
    expect(onClose).not.toHaveBeenCalled();
  });
});

function Intervallo({ onChange = vi.fn(), iniziale = { dal: "", al: "" } }: { onChange?: (v: Intervallo) => void; iniziale?: Intervallo }) {
  const [valore, setValore] = useState(iniziale);
  return (
    <CampoIntervalloDate
      aria-label="Validità"
      value={valore}
      onChange={(v) => {
        setValore(v);
        onChange(v);
      }}
    />
  );
}

describe("CampoIntervalloDate", () => {
  it("due mesi affiancati: il primo clic è l'inizio, il secondo la fine, anche al contrario", async () => {
    const utente = userEvent.setup();
    const onChange = vi.fn();
    render(<Intervallo onChange={onChange} iniziale={{ dal: "2026-12-01", al: "2026-12-02" }} />);

    await utente.click(screen.getByLabelText("Validità"));
    expect(screen.getByRole("grid", { name: "dicembre 2026" })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "gennaio 2027" })).toBeInTheDocument();
    expect(screen.getByText("Scegli il primo giorno")).toBeInTheDocument();

    await utente.click(screen.getByRole("button", { name: "domenica 10 gennaio 2027" }));
    expect(screen.getByText("Dal 10/01/2027: scegli l'ultimo giorno")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    await utente.click(screen.getByRole("button", { name: "lunedì 28 dicembre 2026" }));

    expect(onChange).toHaveBeenCalledWith({ dal: "2026-12-28", al: "2027-01-10" });
    expect(screen.getByLabelText("Validità")).toHaveValue("28/12/2026 – 10/01/2027");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("si scrive anche a mano", async () => {
    const utente = userEvent.setup();
    const onChange = vi.fn();
    render(<Intervallo onChange={onChange} />);

    await utente.type(screen.getByLabelText("Validità"), "1/12/2026 al 7/12/2026");
    await utente.keyboard("{Enter}");

    expect(onChange).toHaveBeenLastCalledWith({ dal: "2026-12-01", al: "2026-12-07" });
    expect(screen.getByLabelText("Validità")).toHaveValue("01/12/2026 – 07/12/2026");
  });

  it("sugli schermi stretti un mese solo", async () => {
    const larghezza = window.innerWidth;
    act(() => {
      window.innerWidth = 400;
    });
    render(<Intervallo />);

    await userEvent.click(screen.getByLabelText("Validità"));

    expect(screen.getAllByRole("grid")).toHaveLength(1);
    window.innerWidth = larghezza;
  });
});

describe("CampoOra", () => {
  it("si scrive come capita o si sceglie dall'elenco", async () => {
    const utente = userEvent.setup();
    const onChange = vi.fn();
    function Ora() {
      const [ora, setOra] = useState("");
      return <CampoOra aria-label="Inizio" value={ora} passo={15} onChange={(v) => { setOra(v); onChange(v); }} />;
    }
    render(<Ora />);
    const campo = screen.getByLabelText("Inizio");

    await utente.type(campo, "930");
    await utente.tab();
    expect(onChange).toHaveBeenLastCalledWith("09:30");
    expect(campo).toHaveValue("09:30");

    await utente.click(campo);
    await utente.click(within(screen.getByRole("dialog", { name: "Scegli l'ora" })).getByRole("button", { name: "22:15" }));
    expect(onChange).toHaveBeenLastCalledWith("22:15");
  });
});

describe("CampoDataOra", () => {
  it("giorno e ora diventano AAAA-MM-GGTHH:MM; senza giorno il valore è vuoto", async () => {
    const utente = userEvent.setup();
    const onChange = vi.fn();
    function Pubblicazione() {
      const [valore, setValore] = useState("");
      return <CampoDataOra aria-label="Pubblicazione" oraPredefinita="08:00" value={valore} onChange={(v) => { setValore(v); onChange(v); }} />;
    }
    render(<Pubblicazione />);

    await utente.type(screen.getByLabelText("Pubblicazione: ora"), "18:30");
    await utente.tab();
    expect(onChange).not.toHaveBeenCalled();

    await utente.type(screen.getByLabelText("Pubblicazione: giorno"), "03/12/2026");
    expect(onChange).toHaveBeenLastCalledWith("2026-12-03T18:30");

    await utente.clear(screen.getByLabelText("Pubblicazione: ora"));
    await utente.tab();
    expect(onChange).toHaveBeenLastCalledWith("2026-12-03T08:00");
  });
});
