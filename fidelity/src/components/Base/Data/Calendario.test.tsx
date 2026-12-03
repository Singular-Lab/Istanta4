// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Calendario from "./Calendario";

// Calendario di Fidelity: mese da lunedì, tastiera, limiti, intervallo e due mesi affiancati.

const OGGI = "2026-12-03";

describe("Calendario", () => {
  it("mostra il mese del giorno scelto, con i giorni per esteso e oggi segnato", () => {
    render(<Calendario scelto="2026-12-10" oggi={OGGI} onScegli={vi.fn()} />);

    expect(screen.getByRole("grid", { name: "dicembre 2026" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "giovedì 10 dicembre 2026" })).toHaveClass("bg-primary");
    expect(screen.getByRole("button", { name: "giovedì 3 dicembre 2026" })).toHaveAttribute("aria-current", "date");
    // I giorni dei mesi accanto non sono pulsanti: ogni giorno compare una volta
    expect(screen.queryByRole("button", { name: /30 novembre/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Mese")).toHaveValue("12");
    expect(screen.getByLabelText("Anno")).toHaveValue("2026");
  });

  it("un clic sceglie il giorno", async () => {
    const onScegli = vi.fn();
    render(<Calendario oggi={OGGI} onScegli={onScegli} />);

    await userEvent.click(screen.getByRole("button", { name: "venerdì 18 dicembre 2026" }));

    expect(onScegli).toHaveBeenCalledWith("2026-12-18");
  });

  it("con la tastiera si sposta di giorni, settimane e mesi, e Invio sceglie", async () => {
    const utente = userEvent.setup();
    const onScegli = vi.fn();
    render(<Calendario scelto="2026-12-31" oggi={OGGI} onScegli={onScegli} autoFocus />);

    expect(screen.getByRole("button", { name: "giovedì 31 dicembre 2026" })).toHaveFocus();
    await utente.keyboard("{ArrowRight}");
    // Il giorno dopo è di gennaio: il calendario passa al mese nuovo
    expect(screen.getByRole("button", { name: "venerdì 1 gennaio 2027" })).toHaveFocus();
    expect(screen.getByRole("grid", { name: "gennaio 2027" })).toBeInTheDocument();
    await utente.keyboard("{ArrowDown}{PageUp}");
    expect(screen.getByRole("button", { name: "martedì 8 dicembre 2026" })).toHaveFocus();
    await utente.keyboard("{Home}");
    expect(screen.getByRole("button", { name: "lunedì 7 dicembre 2026" })).toHaveFocus();
    await utente.keyboard("{Enter}");
    expect(onScegli).toHaveBeenCalledWith("2026-12-07");
  });

  it("fuori dai limiti i giorni non si scelgono e non si va ai mesi esclusi", () => {
    render(<Calendario oggi={OGGI} min="2026-12-02" max="2026-12-20" onScegli={vi.fn()} />);

    expect(screen.getByRole("button", { name: "martedì 1 dicembre 2026" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "lunedì 21 dicembre 2026" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "mercoledì 2 dicembre 2026" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Mese precedente" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Mese successivo" })).toBeDisabled();
  });

  it("mese e anno si scelgono dai selettori", async () => {
    const utente = userEvent.setup();
    render(<Calendario oggi={OGGI} onScegli={vi.fn()} />);

    await utente.selectOptions(screen.getByLabelText("Anno"), "1980");
    await utente.selectOptions(screen.getByLabelText("Mese"), "2");

    expect(screen.getByRole("grid", { name: "febbraio 1980" })).toBeInTheDocument();
  });

  it("due mesi affiancati, con l'intervallo evidenziato anche a cavallo", () => {
    render(<Calendario mesi={2} intervallo={{ dal: "2026-12-30", al: "2027-01-02" }} oggi={OGGI} onScegli={vi.fn()} />);

    // L'intervallo finisce a gennaio: si vede gennaio, con dicembre accanto
    const dicembre = screen.getByRole("grid", { name: "dicembre 2026" });
    const gennaio = screen.getByRole("grid", { name: "gennaio 2027" });
    expect(within(dicembre).getByRole("button", { name: "giovedì 31 dicembre 2026" }).closest("[role=gridcell]")).toHaveAttribute("aria-selected", "true");
    expect(within(gennaio).getByRole("button", { name: "sabato 2 gennaio 2027" })).toHaveClass("bg-primary");
    expect(within(gennaio).getByRole("button", { name: "domenica 3 gennaio 2027" }).closest("[role=gridcell]")).toHaveAttribute("aria-selected", "false");
    // Una sola coppia di frecce: indietro sul primo mese, avanti sull'ultimo
    expect(screen.getAllByRole("button", { name: "Mese precedente" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Mese successivo" })).toHaveLength(1);
  });

  it("mentre si sceglie la fine, il giorno sotto il puntatore mostra dove arriverebbe", () => {
    render(<Calendario intervallo={{ dal: "2026-12-10" }} anteprima="2026-12-12" oggi={OGGI} onScegli={vi.fn()} />);

    expect(screen.getByRole("button", { name: "venerdì 11 dicembre 2026" }).closest("[role=gridcell]")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "sabato 12 dicembre 2026" })).toHaveClass("bg-primary");
  });
});
