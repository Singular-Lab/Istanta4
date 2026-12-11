// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ConfirmDialog, { useConferma } from ".";

function apriDialog(loading = false) {
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  render(
    <ConfirmDialog
      open
      title="Eliminare il kit?"
      description="Il kit verrà eliminato definitivamente."
      confirmLabel="Elimina"
      loading={loading}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
  return { onClose, onConfirm };
}

describe("ConfirmDialog", () => {
  it("chiama onConfirm, e non onClose, al click sul pulsante di conferma", async () => {
    const { onClose, onConfirm } = apriDialog();

    await userEvent.click(await screen.findByRole("button", { name: "Elimina" }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("chiama onClose, e non onConfirm, al click su Annulla", async () => {
    const { onClose, onConfirm } = apriDialog();

    await userEvent.click(await screen.findByRole("button", { name: "Annulla" }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("durante l'operazione in corso disattiva entrambi i pulsanti", async () => {
    const { onClose, onConfirm } = apriDialog(true);

    // Con loading il pulsante di conferma mostra lo spinner al posto dell'etichetta
    const pulsanti = within(await screen.findByRole("dialog")).getAllByRole("button");
    expect(pulsanti).toHaveLength(2);
    for (const pulsante of pulsanti) {
      expect(pulsante).toBeDisabled();
      await userEvent.click(pulsante);
    }

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("usa l'icona di pericolo solo per le conferme distruttive", async () => {
    const { unmount } = render(
      <ConfirmDialog open title="Eliminare?" description="" onClose={vi.fn()} onConfirm={vi.fn()} />
    );
    expect(await screen.findByTestId("icona-conferma")).toHaveClass("text-danger");
    unmount();

    render(
      <ConfirmDialog
        open
        title="Reinviare i messaggi?"
        description=""
        confirmVariant="primary"
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    );
    const icona = await screen.findByTestId("icona-conferma");
    expect(icona).toHaveClass("text-primary");
    expect(icona).not.toHaveClass("text-danger");
  });

  it("il nome della finestra è il titolo, con la tipografia dei titoli di dialog", async () => {
    apriDialog();

    const finestra = await screen.findByRole("dialog", { name: "Eliminare il kit?" });
    expect(within(finestra).getByText("Eliminare il kit?")).toHaveClass("title-section");
    expect(within(finestra).getByText("Azione irreversibile")).toBeInTheDocument();
  });
});

function PaginaConConferma({ azione, onEsito }: { azione?: () => unknown; onEsito: (confermato: boolean) => void }) {
  const { conferma, dialogoConferma } = useConferma();
  return (
    <>
      <button
        type="button"
        onClick={async () =>
          onEsito(
            await conferma({
              title: "Eliminare il webhook?",
              description: "Il webhook Ordini verrà eliminato.",
              confirmLabel: "Elimina",
              icona: "Trash2",
              azione,
            })
          )
        }
      >
        Elimina webhook
      </button>
      {dialogoConferma}
    </>
  );
}

describe("ConfirmDialog senza sottotitolo", () => {
  it("con subtitle null mostra solo il titolo", async () => {
    render(
      <ConfirmDialog open title="Inviare il template?" description="" subtitle={null} confirmVariant="primary" onClose={vi.fn()} onConfirm={vi.fn()} />
    );

    const finestra = await screen.findByRole("dialog", { name: "Inviare il template?" });
    expect(within(finestra).queryByText("Azione irreversibile")).not.toBeInTheDocument();
  });
});

describe("useConferma", () => {
  it("risolve true alla conferma e chiude la finestra", async () => {
    const onEsito = vi.fn();
    render(<PaginaConConferma onEsito={onEsito} />);

    await userEvent.click(screen.getByRole("button", { name: "Elimina webhook" }));
    const finestra = await screen.findByRole("dialog", { name: "Eliminare il webhook?" });
    expect(within(finestra).getByText("Il webhook Ordini verrà eliminato.")).toBeInTheDocument();
    await userEvent.click(within(finestra).getByRole("button", { name: "Elimina" }));

    await waitFor(() => expect(onEsito).toHaveBeenCalledWith(true));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("risolve false con Annulla e non esegue l'azione", async () => {
    const onEsito = vi.fn();
    const azione = vi.fn();
    render(<PaginaConConferma onEsito={onEsito} azione={azione} />);

    await userEvent.click(screen.getByRole("button", { name: "Elimina webhook" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Annulla" }));

    await waitFor(() => expect(onEsito).toHaveBeenCalledWith(false));
    expect(azione).not.toHaveBeenCalled();
  });

  it("con un'azione che fallisce la finestra resta aperta e i comandi tornano attivi", async () => {
    const onEsito = vi.fn();
    const azione = vi.fn(() => Promise.reject(new Error("rete")));
    render(<PaginaConConferma onEsito={onEsito} azione={azione} />);

    await userEvent.click(screen.getByRole("button", { name: "Elimina webhook" }));
    const finestra = await screen.findByRole("dialog");
    await userEvent.click(within(finestra).getByRole("button", { name: "Elimina" }));

    await waitFor(() => expect(within(finestra).getByRole("button", { name: "Annulla" })).toBeEnabled());
    expect(azione).toHaveBeenCalledTimes(1);
    expect(onEsito).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("mostra l'icona scelta accanto al titolo", async () => {
    render(<PaginaConConferma onEsito={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "Elimina webhook" }));

    const icona = await screen.findByTestId("icona-conferma");
    expect(icona.querySelector("svg")?.getAttribute("class")).toContain("trash-2");
  });
});
