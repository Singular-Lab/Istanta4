// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VistaTipiDiExport } from "../../../lib/tipiDiExportKit";

// TASK-4a7463f3: i tipi di export di un kit avviato, dalla sua pagina

const finti = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  notifica: vi.fn(),
  permessi: new Set<string>(),
}));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: finti.get, put: finti.put } }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: finti.notifica }) }));
vi.mock("@/context/PermissionContext", () => ({ usePermission: (codice: string) => finti.permessi.has(codice) }));

import SezioneTipiDiExport from "./SezioneTipiDiExport";

const VISTA: VistaTipiDiExport = {
  disponibili: [
    { id: "t-pop", nome: "Locandine", codice: "POP" },
    { id: "t-vol", nome: "Volantino", codice: "VOL" },
    { id: "t-web", nome: "Web", codice: "WEB" },
  ],
  scelti: ["t-vol", "t-web"],
  conMateriale: ["t-vol"],
  blocco: null,
};
const risposta = (modifiche: Partial<VistaTipiDiExport> = {}) => ({ esito: true, content: { ...VISTA, ...modifiche }, error: "" });

const mostra = (onSalvati?: () => void) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <SezioneTipiDiExport idRuntime="rt-1" onSalvati={onSalvati} />
  </QueryClientProvider>
);
const salva = () => screen.getByRole("button", { name: "Salva tipi di export" });

describe("Sezione Tipi di export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    finti.permessi = new Set(["kit_runtime.cambia_stato"]);
    finti.get.mockResolvedValue(risposta());
  });

  it("le caselle partono dai tipi del kit; quello con del materiale non si toglie", async () => {
    mostra();

    expect(await screen.findByLabelText("Volantino")).toBeChecked();
    expect(screen.getByLabelText("Volantino")).toBeDisabled();
    expect(screen.getByLabelText("Volantino")).toHaveAccessibleDescription("Ha già del materiale: non si toglie");
    expect(screen.getByLabelText("Web")).toBeChecked();
    expect(screen.getByLabelText("Web")).toBeEnabled();
    expect(screen.getByLabelText("Locandine")).not.toBeChecked();
    expect(finti.get).toHaveBeenCalledWith("/kitRuntime/rt-1/tipiDiExport");
    // Nessuna differenza, niente da salvare
    expect(salva()).toBeDisabled();
  });

  it("toglie un tipo e ne aggiunge uno: PUT con i soli identificativi, poi la sezione e il kit si aggiornano", async () => {
    finti.put.mockResolvedValue(risposta({ scelti: ["t-vol", "t-pop"] }));
    const onSalvati = vi.fn();
    mostra(onSalvati);

    fireEvent.click(await screen.findByLabelText("Web"));
    fireEvent.click(screen.getByLabelText("Locandine"));
    fireEvent.click(salva());

    await vi.waitFor(() => expect(finti.put).toHaveBeenCalledWith("/kitRuntime/rt-1/tipiDiExport", {
      tipiDiExportInKit: [{ tipoDiExportGuidID: "t-vol" }, { tipoDiExportGuidID: "t-pop" }],
    }));
    await vi.waitFor(() => expect(finti.notifica).toHaveBeenCalledWith({ titolo: "Tipi di export del kit salvati" }, { variant: "success" }));
    expect(onSalvati).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Locandine")).toBeChecked();
    expect(screen.getByLabelText("Web")).not.toBeChecked();
    expect(salva()).toBeDisabled();
  });

  it("Istanta non conferma: il motivo si vede, la scelta resta e si può riprovare", async () => {
    finti.put.mockRejectedValue(new Error("Istanta non ha confermato i tipi di export: restano quelli di prima."));
    const onSalvati = vi.fn();
    mostra(onSalvati);

    fireEvent.click(await screen.findByLabelText("Locandine"));
    fireEvent.click(salva());

    expect(await screen.findByRole("alert")).toHaveTextContent("Istanta non ha confermato i tipi di export");
    expect(screen.getByLabelText("Locandine")).toBeChecked();
    expect(salva()).toBeEnabled();
    expect(onSalvati).not.toHaveBeenCalled();
    expect(finti.notifica).not.toHaveBeenCalled();
  });

  it("senza nessun tipo non si salva", async () => {
    finti.get.mockResolvedValue(risposta({ scelti: ["t-web"], conMateriale: [] }));
    mostra();

    fireEvent.click(await screen.findByLabelText("Web"));

    expect(salva()).toBeDisabled();
  });

  it("se non si cambiano mostra i tipi del kit e il motivo, senza caselle", async () => {
    finti.get.mockResolvedValue(risposta({ blocco: "Il kit è pubblicato: i tipi di export non si possono più cambiare." }));
    mostra();

    expect(await screen.findByText(/Il kit è pubblicato/)).toBeInTheDocument();
    expect(screen.getByText("Volantino")).toBeInTheDocument();
    expect(screen.queryByText("Locandine")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salva tipi di export" })).not.toBeInTheDocument();
  });

  it("senza il permesso dice quale serve", async () => {
    finti.permessi = new Set();
    mostra();

    expect(await screen.findByText(/Serve il permesso "Cambiare stato"/)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("tipi non caricati: il motivo e Riprova", async () => {
    finti.get.mockRejectedValueOnce(new Error("Errore del server"));
    mostra();

    expect(await screen.findByRole("alert")).toHaveTextContent("Errore del server");
    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));

    expect(await screen.findByLabelText("Volantino")).toBeChecked();
  });
});
