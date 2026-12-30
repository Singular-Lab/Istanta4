// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import React from "react";
import { describe, expect, it, vi } from "vitest";

// Con il kit mancante la pagina si ferma prima del layout: bastano segnaposto
vi.mock("@/components/SessionChecker", () => ({ default: (Componente: unknown) => Componente }));
vi.mock("@/components/KitOverview", () => ({ KitOverviewLayout: () => null, KitPreStartView: () => <div>Prima dell'avvio</div> }));
vi.mock("./context/KitContext", () => ({
  KitProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useKit: () => ({ state: { accepted: [], rejected: [], rejectionReasons: {}, staged: [] } }),
}));
// Ogni mutation del kit e' ferma
vi.mock("./hooks/useKitLogic", () => ({
  default: () => new Proxy({}, { get: () => ({ isPending: false, mutate: () => undefined, mutateAsync: async () => undefined }) }),
}));
// TASK-2a519749: la sezione Kit maschera ha i suoi test; qui conta solo quando compare
vi.mock("./SezioneKitMaschera", () => ({ default: ({ idRuntime }: { idRuntime: string }) => <div>Sezione kit maschera di {idRuntime}</div> }));
// TASK-4a7463f3: anche la sezione dei tipi di export ha i suoi test
vi.mock("./SezioneTipiDiExport", () => ({
  default: ({ idRuntime, onSalvati }: { idRuntime: string; onSalvati: () => void }) => <button onClick={onSalvati}>Tipi di export di {idRuntime}</button>,
}));
vi.mock("./SezioneSitoWeb", () => ({ default: ({ idKit }: { idKit: string }) => <div>Sezione sito web di {idKit}</div> }));
const utente = vi.hoisted(() => ({ tipo: "Superadmin" as string }));
vi.mock("@/context/UserContext", () => ({ useUser: () => ({ user: { tipo: utente.tipo } }) }));
vi.mock("../DettaglioSingolaLavorazione/dialogs/DeleteProcessingDialog", () => ({ default: () => null }));
vi.mock("../DettaglioSingolaLavorazione/dialogs/PubblicaKitRuntimeDialog", () => ({ default: () => null }));
vi.mock("../DettaglioSingolaLavorazione/dialogs/RilavoraDialog", () => ({ default: () => null }));
vi.mock("../DettaglioSingolaLavorazione/dialogs/RiportaInLavorazioneDialog", () => ({ default: () => null }));
vi.mock("../DettaglioSingolaLavorazione/dialogs/StartProcessingDialog", () => ({ default: () => null }));
vi.mock("../DettaglioSingolaLavorazione/dialogs/StartRevisionDialog", () => ({ default: () => null }));
vi.mock("../DettaglioSingolaLavorazione/dialogs/UploadErroriDialog", () => ({ default: () => null }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(async () => []) } }));

import DettaglioKit from ".";

describe("Dettaglio kit", () => {
  it("se il kit non arriva mostra la pagina non caricata e Riprova rilancia il loader", async () => {
    const loader = vi.fn(() => ({ kit: null }));
    const router = createMemoryRouter(
      [{ path: "/promozioni/in-corso/dettagli/:idPromo/kits/:idKit", loader, element: <DettaglioKit /> }],
      { initialEntries: ["/promozioni/in-corso/dettagli/p1/kits/k1"] }
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    );

    expect(await screen.findByRole("heading", { name: "Impossibile caricare la pagina" })).toBeInTheDocument();
    expect(screen.getByText("Kit non trovato o non caricato")).toBeInTheDocument();
    expect(loader).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Riprova" }));

    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
  });
});

const apri = (kit: Record<string, unknown>) => {
  const loader = vi.fn(() => ({ kit }));
  const router = createMemoryRouter(
    [{ path: "/promozioni/in-corso/dettagli/:idPromo/kits/:idKit", loader, element: <DettaglioKit /> }],
    { initialEntries: ["/promozioni/in-corso/dettagli/p1/kits/rt-ss"] }
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  return loader;
};

// Il sito delle offerte riguarda i soli volantini; se è configurato lo decide la sezione
describe("Dettaglio kit: sezione Sito web", () => {
  const VOLANTINO = { guidId: "rt-ss", titolo: "Prova", tipo: "AUTOMATICO", lavorazioneStarted: true, tipiExport: [{ id_tipiexport: "t-vol", nome_tipiexport: "Volantino", codice_tipiexport: "VOL" }] };

  it("c'è su un volantino avviato, per ogni utente", async () => {
    utente.tipo = "GDO";
    apri(VOLANTINO);

    expect(await screen.findByText("Sezione sito web di rt-ss")).toBeInTheDocument();
  });

  it("non c'è su un kit POP", async () => {
    utente.tipo = "Superadmin";
    // La sezione Kit maschera dice che la pagina è arrivata
    apri({ ...VOLANTINO, tipiExport: [], kitMaschera: { id: "km-1", pilota: false } });

    await screen.findByText("Sezione kit maschera di rt-ss");
    expect(screen.queryByText(/Sezione sito web/)).not.toBeInTheDocument();
  });

  it("non c'è su un volantino non ancora avviato", async () => {
    apri({ ...VOLANTINO, lavorazioneStarted: false });

    await screen.findByText("Prima dell'avvio");
    expect(screen.queryByText(/Sezione sito web/)).not.toBeInTheDocument();
  });
});

// TASK-2a519749: la sezione Kit maschera compare solo sui figli avviati e solo agli utenti di produzione
describe("Dettaglio kit: sezione Kit maschera", () => {
  const FIGLIO = { guidId: "rt-ss", titolo: "RIL SS LA", tipo: "AUTOMATICO", lavorazioneStarted: true, kitMaschera: { id: "km-1", pilota: false } };

  it.each(["Superadmin", "Agenzia"])("%s vede la sezione sul figlio di un kit maschera", async (tipo) => {
    utente.tipo = tipo;
    apri(FIGLIO);

    expect(await screen.findByText("Sezione kit maschera di rt-ss")).toBeInTheDocument();
  });

  it("un utente non di produzione non la vede", async () => {
    utente.tipo = "GDO";
    apri(FIGLIO);

    await vi.waitFor(() => expect(screen.queryByText(/Sezione kit maschera/)).not.toBeInTheDocument());
  });

  it("un kit normale o non avviato non la mostra", async () => {
    utente.tipo = "Superadmin";
    apri({ ...FIGLIO, kitMaschera: undefined });
    apri({ ...FIGLIO, lavorazioneStarted: false });

    await vi.waitFor(() => expect(screen.queryByText(/Sezione kit maschera/)).not.toBeInTheDocument());
  });
});

// TASK-4a7463f3: i tipi di export si cambiano su ogni kit avviato; quelli di un kit maschera dalla sua sezione
describe("Dettaglio kit: sezione Tipi di export", () => {
  const AVVIATO = { guidId: "rt-ss", titolo: "Volantino SS LA", tipo: "AUTOMATICO", lavorazioneStarted: true };

  it.each(["Superadmin", "Agenzia"])("%s la vede su un kit avviato, e dopo un salvataggio la pagina rilegge il kit", async (tipo) => {
    utente.tipo = tipo;
    const loader = apri(AVVIATO);

    fireEvent.click(await screen.findByRole("button", { name: "Tipi di export di rt-ss" }));

    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
  });

  it("sul figlio di un kit maschera c'è solo la sezione Kit maschera", async () => {
    utente.tipo = "Superadmin";
    apri({ ...AVVIATO, kitMaschera: { id: "km-1", pilota: false } });

    await screen.findByText("Sezione kit maschera di rt-ss");
    expect(screen.queryByRole("button", { name: /Tipi di export di/ })).not.toBeInTheDocument();
  });

  it("non c'è su un kit non ancora avviato", async () => {
    utente.tipo = "Superadmin";
    apri({ ...AVVIATO, lavorazioneStarted: false });

    await screen.findByText("Prima dell'avvio");
    expect(screen.queryByRole("button", { name: /Tipi di export di/ })).not.toBeInTheDocument();
  });

  it("un utente non di produzione non la vede", async () => {
    utente.tipo = "GDO";
    // La sezione Sito web, per ogni utente, dice che la pagina è arrivata
    apri({ ...AVVIATO, tipiExport: [{ id_tipiexport: "t-vol", nome_tipiexport: "Volantino", codice_tipiexport: "VOL" }] });

    await screen.findByText("Sezione sito web di rt-ss");
    expect(screen.queryByRole("button", { name: /Tipi di export di/ })).not.toBeInTheDocument();
  });
});
