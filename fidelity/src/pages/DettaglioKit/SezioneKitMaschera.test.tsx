// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// TASK-2a519749: la sezione Kit maschera della pagina di un kit figlio

const finti = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  notifica: vi.fn(),
  permessi: new Set<string>(),
}));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: finti.get, put: finti.put } }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: finti.notifica }) }));
vi.mock("@/context/PermissionContext", () => ({ usePermission: (codice: string) => finti.permessi.has(codice) }));

import SezioneKitMaschera, { type VistaKitMaschera } from "./SezioneKitMaschera";

const figlio = (id: string, canale: string, pilota: boolean) => ({
  guidIdRuntime: id, guidCanale: canale.toLowerCase(), guidArea: "la", stato: "IN_LAVORAZIONE",
  nomeCanale: canale, codiceCanale: canale, nomeArea: "Lazio", codiceArea: "LA", pilota,
});
const KIT: VistaKitMaschera = {
  id: "km-1", idPromo: "p1", idDesign: "d-ril", titolo: "RIL", idPilota: "rt-cn",
  canaliScelti: ["ss", "cn"], areeScelte: ["la"],
  tipiDiExport: {
    disponibili: [{ id: "t-stampa", nome: "Stampa", codice: "STAMPA" }, { id: "t-web", nome: "Web", codice: "WEB" }],
    scelti: ["t-stampa"], conMateriale: [], blocco: null,
  },
  figli: [figlio("rt-ss", "SS", false), figlio("rt-cn", "CN", true)],
};

const mostra = (onTipiSalvati?: () => void) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <SezioneKitMaschera idRuntime="rt-ss" onTipiSalvati={onTipiSalvati} />
  </QueryClientProvider>
);

describe("Sezione Kit maschera", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    finti.permessi = new Set(["kit_runtime.cambia_stato"]);
    finti.get.mockResolvedValue({ esito: true, content: KIT, error: "" });
  });

  it("mostra i figli con il pilota, questo kit e l'avviso sul materiale gia' esportato", async () => {
    mostra();

    expect(await screen.findByLabelText("CN, Lazio")).toBeChecked();
    expect(screen.getByLabelText("SS, Lazio")).not.toBeChecked();
    expect(screen.getByText("Questo kit")).toBeInTheDocument();
    expect(screen.getByText(/Il materiale già esportato resta sul vecchio pilota/)).toBeInTheDocument();
    expect(finti.get).toHaveBeenCalledWith("/kitMaschera/diRuntime/rt-ss");
    // Senza un pilota diverso non c'e' nulla da salvare
    expect(screen.getByRole("button", { name: "Salva pilota" })).toBeDisabled();
  });

  it("cambio del pilota riuscito: PUT col nuovo pilota e la sezione si aggiorna", async () => {
    finti.put.mockResolvedValue({ esito: true, content: { ...KIT, idPilota: "rt-ss", figli: [figlio("rt-ss", "SS", true), figlio("rt-cn", "CN", false)] }, error: "" });
    mostra();

    fireEvent.click(await screen.findByLabelText("SS, Lazio"));
    fireEvent.click(screen.getByRole("button", { name: "Salva pilota" }));

    await vi.waitFor(() => expect(finti.put).toHaveBeenCalledWith("/kitMaschera/km-1/pilota", { guidIdRuntime: "rt-ss" }));
    await vi.waitFor(() => expect(finti.notifica).toHaveBeenCalledWith({ titolo: "Pilota del kit maschera cambiato" }, { variant: "success" }));
    expect(screen.getByLabelText("SS, Lazio")).toBeChecked();
  });

  it("Istanta non conferma: l'errore si vede e il pilota resta quello di prima", async () => {
    finti.put.mockRejectedValue(new Error("Istanta non ha confermato il cambio del pilota: il pilota resta quello di prima."));
    mostra();

    fireEvent.click(await screen.findByLabelText("SS, Lazio"));
    fireEvent.click(screen.getByRole("button", { name: "Salva pilota" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Istanta non ha confermato il cambio del pilota");
    expect(screen.getByLabelText("CN, Lazio")).toBeChecked();
  });

  it("tipi di export: le caselle partono da quelli del kit e si salvano con PUT", async () => {
    finti.put.mockResolvedValue({ esito: true, content: { ...KIT, tipiDiExport: { ...KIT.tipiDiExport, scelti: ["t-stampa", "t-web"] } }, error: "" });
    const onTipiSalvati = vi.fn();
    mostra(onTipiSalvati);

    expect(await screen.findByLabelText("Stampa")).toBeChecked();
    expect(screen.getByLabelText("Web")).not.toBeChecked();
    fireEvent.click(screen.getByLabelText("Web"));
    fireEvent.click(screen.getByRole("button", { name: "Salva tipi di export" }));

    // Solo gli identificativi: filtro e webhook dei tipi che restano li tiene il server
    await vi.waitFor(() => expect(finti.put).toHaveBeenCalledWith("/kitMaschera/km-1/tipiDiExport", {
      tipiDiExportInKit: [{ tipoDiExportGuidID: "t-stampa" }, { tipoDiExportGuidID: "t-web" }],
    }));
    await vi.waitFor(() => expect(onTipiSalvati).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("Web")).toBeChecked();
  });

  it("tipi di export rifiutati: il motivo si vede e la scelta fatta resta", async () => {
    finti.put.mockRejectedValue(new Error("Istanta non ha confermato i tipi di export: restano quelli di prima."));
    mostra();

    fireEvent.click(await screen.findByLabelText("Web"));
    fireEvent.click(screen.getByRole("button", { name: "Salva tipi di export" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Istanta non ha confermato i tipi di export");
    expect(screen.getByLabelText("Web")).toBeChecked();
  });

  it("un runtime che non e' figlio di un kit maschera non mostra nulla", async () => {
    finti.get.mockResolvedValue({ esito: true, content: null, error: "" });
    mostra();

    await vi.waitFor(() => expect(finti.get).toHaveBeenCalled());
    await vi.waitFor(() => expect(screen.queryByText("Kit maschera")).not.toBeInTheDocument());
  });
});
