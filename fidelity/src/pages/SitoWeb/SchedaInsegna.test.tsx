// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiSito } from "../../../lib/sitoWeb/percorsi";
import { STILE_PREDEFINITO, type ImpostazioniSito } from "../../../lib/sitoWeb/tipi";

// Quello che non cambia con il volantino: logo, firma, colori controllati mentre si scelgono, caratteri e
// forma, con la vera pagina del sito accanto.

const { notifica } = vi.hoisted(() => ({ notifica: { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() } }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: vi.fn(), notifica }) }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() } }));

import { ServerCall } from "../../../lib/server_call";
import { SchedaInsegna } from "./SchedaInsegna";

const LOGO = { id: "11111111-0000-4000-8000-000000000000", guid: "22222222-0000-4000-8000-000000000000" };
const FIRMA = { id: "33333333-0000-4000-8000-000000000000", guid: "44444444-0000-4000-8000-000000000000" };
const STILE: ImpostazioniSito["stile"] = { ...STILE_PREDEFINITO, logo: null, firma: FIRMA };
const IMPOSTAZIONI: ImpostazioniSito = {
  versione: 7,
  fase: "in-linea",
  conCliente: true,
  nomeGdo: "Mercati Uniti",
  referente: null,
  dataAvvio: null,
  urlPubblico: null,
  urlProposto: null,
  legale: { ragioneSociale: "", privacy: "", note: "" },
  stile: STILE,
};

const apri = (puoModificare = true) => {
  const onModifiche = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SchedaInsegna impostazioni={IMPOSTAZIONI} puoModificare={puoModificare} onModifiche={onModifiche} />
    </QueryClientProvider>
  );
  return onModifiche;
};

const scrivi = (campo: string, valore: string) => fireEvent.change(screen.getByLabelText(campo), { target: { value: valore } });
const esempio = () => (screen.getByTitle("Anteprima del sito") as HTMLIFrameElement).contentDocument!.body;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SchedaInsegna", () => {
  it("un colore che non si legge lo dice accanto al campo e non si salva", () => {
    apri();
    scrivi("Testo sul marchio", "#223344");
    expect(screen.getByLabelText("Testo sul marchio")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Prezzi")).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Salva" })).toBeDisabled();

    scrivi("Testo sul marchio", "#ffffff");
    expect(screen.queryByRole("button", { name: "Salva" })).not.toBeInTheDocument();

    scrivi("Prezzi", "#ffee00");
    expect(screen.getByLabelText("Prezzi")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Salva" })).toBeDisabled();
  });

  it("l'esempio segue i colori scelti, e salta quelli scritti a metà", async () => {
    apri();
    const pagina = within(await waitFor(esempio));
    expect((await pagina.findAllByText(/Biscotti al cacao/)).length).toBeGreaterThan(0);

    scrivi("Marchio", "#0f5132");
    await waitFor(() => expect(esempio().innerHTML).toContain("#0f5132"));
    scrivi("Marchio", "#0f5");
    await waitFor(() => expect(esempio().innerHTML).not.toContain("#0f5132"));
    expect(esempio().innerHTML).toContain(STILE_PREDEFINITO.marchio);
  });

  it("salva caratteri, forma, fascia, frase e immagini con la versione letta", async () => {
    const onModifiche = apri();
    vi.mocked(ServerCall.post).mockResolvedValue(LOGO);
    vi.mocked(ServerCall.put).mockResolvedValue(IMPOSTAZIONI);

    expect(within(screen.getByLabelText("Carattere dei testi")).queryByRole("option", { name: "Allura" })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Carattere dei titoli"), "Allura");
    await userEvent.click(screen.getByRole("radio", { name: "Squadrati" }));
    await userEvent.click(screen.getByRole("radio", { name: "Diritta" }));
    scrivi("Fascia", "#ffcc00");
    scrivi("Frase della firma", "Vicino a te");
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "logo.png", { type: "image/png" })] } });
    expect(await screen.findByRole("img", { name: "Logo, com'è adesso" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Togli la firma" }));
    expect(screen.queryByRole("img", { name: "Firma, com'è adesso" })).not.toBeInTheDocument();
    expect(onModifiche).toHaveBeenLastCalledWith(true);

    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(notifica.successo).toHaveBeenCalledWith("Insegna salvata"));
    expect(ServerCall.put).toHaveBeenCalledWith(apiSito.stile, {
      versione: 7,
      stile: { ...STILE, fontTitoli: "Allura", scheda: "squadrata", fascia: "diritta", accento: "#ffcc00", motto: "Vicino a te", logo: LOGO, firma: null },
    });
  });

  it("se il salvataggio non riesce le scelte restano, con il motivo", async () => {
    apri();
    vi.mocked(ServerCall.put).mockRejectedValue(new Error("Qualcuno ha già cambiato le impostazioni"));
    scrivi("Frase della firma", "Vicino a te");
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(notifica.errore).toHaveBeenCalledWith("Insegna non salvata", "Qualcuno ha già cambiato le impostazioni"));
    expect(screen.getByLabelText("Frase della firma")).toHaveValue("Vicino a te");
  });

  it("in sola lettura non si cambia niente", () => {
    apri(false);
    expect(screen.getByLabelText("Marchio")).toBeDisabled();
    expect(screen.getByLabelText("Carattere dei titoli")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Carica il logo" })).toBeDisabled();
  });
});
