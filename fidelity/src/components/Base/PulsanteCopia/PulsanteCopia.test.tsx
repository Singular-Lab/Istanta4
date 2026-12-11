// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PulsanteCopia, { copiaNegliAppunti, DURATA_RISCONTRO_COPIA } from ".";

function impostaClipboard(writeText: ((testo: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
}

function impostaExecCommand(risultato: boolean | "assente") {
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: risultato === "assente" ? undefined : vi.fn(() => risultato),
  });
}

async function clicca(elemento: HTMLElement) {
  await act(async () => {
    fireEvent.click(elemento);
  });
}

describe("PulsanteCopia", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    impostaClipboard(undefined);
    impostaExecCommand("assente");
  });

  it("copia il testo, dice Copiato al lettore di schermo e dopo due secondi torna com'era", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    impostaClipboard(writeText);
    render(<PulsanteCopia testo="PV-0042" etichetta="Copia il codice" />);

    await clicca(screen.getByRole("button", { name: "Copia il codice" }));

    expect(writeText).toHaveBeenCalledWith("PV-0042");
    expect(screen.getByRole("button", { name: "Copiato" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Copiato");

    act(() => {
      vi.advanceTimersByTime(DURATA_RISCONTRO_COPIA);
    });

    expect(screen.getByRole("button", { name: "Copia il codice" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("con testo mostra Copiato sul pulsante e calcola il testo al click", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    impostaClipboard(writeText);
    const calcola = vi.fn(() => "SELECT 1");
    render(<PulsanteCopia testo={calcola} etichetta="Copia la query" conTesto />);

    expect(calcola).not.toHaveBeenCalled();
    await clicca(screen.getByRole("button", { name: "Copia la query" }));

    expect(writeText).toHaveBeenCalledWith("SELECT 1");
    expect(screen.getByRole("button", { name: "Copiato" })).toBeInTheDocument();
  });

  it("senza Clipboard API usa il ripiego con execCommand", async () => {
    impostaClipboard(undefined);
    impostaExecCommand(true);
    const onCopia = vi.fn();
    render(<PulsanteCopia testo="abc" onCopia={onCopia} />);

    await clicca(screen.getByRole("button", { name: "Copia" }));

    expect(document.execCommand).toHaveBeenCalledWith("copy");
    expect(onCopia).toHaveBeenCalledWith(true);
    expect(screen.getByRole("status")).toHaveTextContent("Copiato");
  });

  it("se il browser nega la copia dice Copia non riuscita e mai Copiato", async () => {
    impostaClipboard(() => Promise.reject(new Error("NotAllowedError")));
    impostaExecCommand(false);
    const onCopia = vi.fn();
    render(<PulsanteCopia testo="abc" onCopia={onCopia} />);

    await clicca(screen.getByRole("button", { name: "Copia" }));

    expect(onCopia).toHaveBeenCalledWith(false);
    expect(screen.getByRole("button", { name: "Copia non riuscita" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Copia non riuscita");
    expect(screen.queryByText("Copiato")).not.toBeInTheDocument();
  });

  it("nella variante outline ha il bordo dei comandi di pagina", () => {
    render(<PulsanteCopia testo="abc" etichetta="Copia codice ordine" variante="outline" />);

    expect(screen.getByRole("button", { name: "Copia codice ordine" })).toHaveClass("border-slate-300", "bg-white");
  });

  it("il click non risale all'elemento che lo contiene", async () => {
    impostaClipboard(vi.fn(() => Promise.resolve()));
    const onRiga = vi.fn();
    render(
      <div onClick={onRiga}>
        <PulsanteCopia testo="abc" />
      </div>
    );

    await clicca(screen.getByRole("button", { name: "Copia" }));

    expect(onRiga).not.toHaveBeenCalled();
  });
});

describe("copiaNegliAppunti", () => {
  afterEach(() => {
    impostaClipboard(undefined);
    impostaExecCommand("assente");
  });

  it("risolve false quando non c'è nessun modo di copiare", async () => {
    impostaClipboard(undefined);
    impostaExecCommand("assente");

    await expect(copiaNegliAppunti("abc")).resolves.toBe(false);
  });
});
