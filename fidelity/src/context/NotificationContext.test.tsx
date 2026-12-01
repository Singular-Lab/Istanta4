// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notificaErroreServizio } from "@/utils/erroriServizi";
import { MASSIMO_NOTIFICHE_VISIBILI, NotificationProvider, useNotification } from "./NotificationContext";

type Contesto = ReturnType<typeof useNotification>;
let contesto: Contesto;

function Cattura() {
  contesto = useNotification();
  return null;
}

function monta() {
  render(
    <NotificationProvider>
      <Cattura />
    </NotificationProvider>
  );
  // La comparsa aspetta il frame successivo
  act(() => {
    vi.advanceTimersByTime(20);
  });
}

const erroreIstanta = { code: "INF_002", message: "Istanta non è raggiungibile", details: { service: "ISTANTA" } };

describe("NotificationProvider", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lo stesso errore ripetuto resta una notifica sola, con il numero delle ripetizioni", () => {
    monta();

    act(() => {
      for (let i = 0; i < 6; i++) notificaErroreServizio(erroreIstanta);
    });

    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByText("Errore di Istanta")).toBeInTheDocument();
    expect(screen.getByText("Istanta non è raggiungibile")).toBeInTheDocument();
    expect(screen.getByText("×6")).toBeInTheDocument();
    expect(screen.getByText(", ripetuta 6 volte")).toBeInTheDocument();
  });

  it(`mostra al massimo ${MASSIMO_NOTIFICHE_VISIBILI} notifiche: le altre compaiono quando se ne chiude una`, () => {
    monta();

    act(() => {
      for (let i = 1; i <= 5; i++) contesto.notifica.info(`Messaggio ${i}`);
    });
    expect(screen.getAllByRole("button", { name: "Chiudi notifica" })).toHaveLength(MASSIMO_NOTIFICHE_VISIBILI);
    expect(screen.queryByText("Messaggio 4")).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Chiudi notifica" })[0]);
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.queryByText("Messaggio 1")).not.toBeInTheDocument();
    expect(screen.getByText("Messaggio 4")).toBeInTheDocument();
  });

  it("si chiude da sola, ma non mentre il puntatore è sopra", () => {
    monta();
    act(() => {
      contesto.notifica.successo("Salvato");
    });
    const notifica = screen.getByText("Salvato").closest("div.pointer-events-auto")!;

    fireEvent.mouseEnter(notifica);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getByText("Salvato")).toBeInTheDocument();

    fireEvent.mouseLeave(notifica);
    act(() => {
      vi.advanceTimersByTime(4200);
    });
    expect(screen.queryByText("Salvato")).not.toBeInTheDocument();
  });

  it("una ripetizione fa ripartire il tempo di permanenza", () => {
    monta();
    act(() => {
      contesto.notifica.successo("Salvato");
    });
    act(() => {
      vi.advanceTimersByTime(3000);
      contesto.notifica.successo("Salvato");
    });
    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.getByText("Salvato")).toBeInTheDocument();
  });

  it("le notifiche diverse restano separate e i testi semplici si deduplicano come gli strutturati", () => {
    monta();
    act(() => {
      contesto.showNotification("Copiato negli appunti", { variant: "success" });
      contesto.showNotification("Copiato negli appunti", { variant: "success" });
      contesto.notifica.errore("Salvataggio non riuscito", "Il formato esiste già");
    });

    expect(screen.getAllByRole("button", { name: "Chiudi notifica" })).toHaveLength(2);
    expect(screen.getByText("Il formato esiste già")).toBeInTheDocument();
  });

  it("l'azione della notifica esegue il comando e la chiude", () => {
    const annulla = vi.fn();
    monta();
    act(() => {
      contesto.notifica.info("Riga eliminata", undefined, { azione: { etichetta: "Annulla", onClick: annulla } });
    });

    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(annulla).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Riga eliminata")).not.toBeInTheDocument();
  });
});
