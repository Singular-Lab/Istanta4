// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STATO_ORDINI_STAMPA } from "../../../lib/enums";

vi.mock("socket.io-client", () => ({
  default: () => ({ on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() }),
}));
const finti = vi.hoisted(() => ({ axiosPost: vi.fn(), axiosGet: vi.fn(), showNotification: vi.fn(), get: vi.fn() }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: finti.showNotification }) }));
vi.mock("../../../lib/server_call", () => ({
  ServerCall: {
    get: finti.get,
    post: vi.fn(() => new Promise(() => {})),
    put: vi.fn(() => new Promise(() => {})),
    getUrl: () => "/api",
    ensureCSRFToken: vi.fn(async () => "token-csrf"),
  },
}));
vi.mock("axios", () => ({ default: { post: finti.axiosPost, get: finti.axiosGet } }));

import RevisioneOrdiniDiStampa from ".";

const apri = async (
  stato: string,
  dettagli: unknown[] | Promise<unknown[]> = [],
  storico: () => Promise<unknown[]> = async () => [],
) => {
  finti.get.mockImplementation((url: string) => {
    if (url === "/getDettagliOrdineDiStampa?id=o1") return Promise.resolve(dettagli);
    if (url === "/getOrdiniInviiByOrdineStampa?id=o1") return storico();
    return Promise.resolve(null);
  });
  const router = createMemoryRouter(
    [
      {
        path: "/ods-in-corso/revisione",
        loader: () => ({
          id: "o1",
          ordine: { id_ordinistampa: "o1", stato_ordinistampa: stato },
          promo: { id: "p1", nome: "Volantino ottobre", nomeTipografia: "Tipografia di prova", validita_dal: "2026-10-01", validita_al: "2026-10-15" },
        }),
        element: <RevisioneOrdiniDiStampa />,
      },
    ],
    { initialEntries: ["/ods-in-corso/revisione?id=o1"] }
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  await screen.findByRole("heading", { level: 1 });
};

describe("Revisione ordine di stampa", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_WS_URL", "http://localhost/api");
    finti.axiosPost.mockReset();
    finti.axiosGet.mockReset();
    finti.showNotification.mockReset();
    finti.get.mockReset();
  });

  it("senza kit mostra lo stato vuoto dentro la sezione dei kit, con la ricerca", async () => {
    await apri(STATO_ORDINI_STAMPA.IN_REVISIONE);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ordine di stampa, Volantino ottobre");
    expect(screen.getByRole("link", { name: /Torna agli ordini/ })).toHaveAttribute("href", "/ods-in-corso");

    const sezione = screen.getByRole("region", { name: "Kit dell'ordine" });
    expect(await within(sezione).findByRole("searchbox", { name: "Cerca per titolo, area, canale" })).toBeInTheDocument();
    expect(within(sezione).getByRole("heading", { name: "Nessun kit da revisionare" })).toBeInTheDocument();
    // Senza kit disponibili non c'è niente da inviare
    expect(screen.queryByRole("button", { name: /Manda file alla tipografia/ })).not.toBeInTheDocument();
  });

  it("un ordine completato si apre in sola lettura con gli invii e la loro ricerca", async () => {
    await apri(STATO_ORDINI_STAMPA.FINITO);

    expect(screen.getByRole("heading", { level: 1, name: "Ordine di stampa, Volantino ottobre" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Torna agli ordini completati" })).toHaveAttribute("href", "/ods-completati");

    const invii = await screen.findByRole("region", { name: "Invii effettuati (0)" });
    expect(await within(invii).findByRole("searchbox", { name: "Cerca nei kit inviati" })).toBeInTheDocument();
    expect(within(invii).getByRole("heading", { name: "Nessun invio trovato" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Kit dell'ordine" })).not.toBeInTheDocument();
  });

  it("mostra titolo, codice, tipografia e storico anche quando i kit sono ancora in caricamento", async () => {
    await apri(STATO_ORDINI_STAMPA.IN_REVISIONE, new Promise(() => {}));

    expect(screen.getByRole("heading", { level: 1, name: "Ordine di stampa, Volantino ottobre" })).toBeInTheDocument();
    expect(screen.getByText(/#O1, Tipografia di prova, 01\/10\/2026/)).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Kit dell'ordine" }))
      .getByText("Caricamento in corso...")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Invii effettuati (0)" })).toBeInTheDocument();
  });

  it("lascia consultare i kit quando lo storico fallisce e sblocca la selezione dopo Riprova", async () => {
    const storico = vi.fn<() => Promise<unknown[]>>()
      .mockRejectedValueOnce(new Error("Storico non disponibile"))
      .mockResolvedValue([]);
    await apri(STATO_ORDINI_STAMPA.IN_REVISIONE, [
      { guidId: "kit-1", titolo: "Volantino nord", files: [], stato_lavorazione: "PUBBLICATO" },
    ], storico);

    const kit = await screen.findByRole("checkbox", { name: "Seleziona Volantino nord" });
    expect(kit).toBeDisabled();
    const invii = screen.getByRole("region", { name: "Invii effettuati" });
    fireEvent.click(await within(invii).findByRole("button", { name: "Riprova" }));
    await vi.waitFor(() => expect(kit).toBeEnabled());
    expect(storico).toHaveBeenCalledTimes(2);
  });

  // Spec interfaccia-operatore "Nome leggibile del kit di lavorazione": il titolo della pagina nomina gia'
  // la promozione, quindi ogni kit si chiama con formato, insegna e area; il titolo tecnico resta come codice
  it("i kit si chiamano con il nome leggibile, il titolo tecnico resta come codice e si cerca anche per nome", async () => {
    await apri(STATO_ORDINI_STAMPA.IN_REVISIONE, [
      { guidId: "kit-1", titolo: "VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY", nome: "Volantino, Superstore Emilia", files: [], stato_lavorazione: "PUBBLICATO" },
      { guidId: "kit-2", titolo: "LOC_SSTO_A3", nome: null, files: [], stato_lavorazione: "PUBBLICATO" },
    ]);

    expect(await screen.findByRole("checkbox", { name: "Seleziona Volantino, Superstore Emilia" })).toBeInTheDocument();
    expect(screen.getByText("Volantino, Superstore Emilia")).toBeInTheDocument();
    expect(screen.getByText("Codice: VOLANTINO_SSCNCY_SSEM_VOL_SSCNCY")).toBeInTheDocument();
    // Senza nome resta il titolo tecnico, senza ripeterlo come codice
    expect(screen.getByRole("checkbox", { name: "Seleziona LOC_SSTO_A3" })).toBeInTheDocument();
    expect(screen.queryByText("Codice: LOC_SSTO_A3")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Cerca per titolo, area, canale" }), { target: { value: "superstore emilia" } });
    expect(screen.getByRole("checkbox", { name: "Seleziona Volantino, Superstore Emilia" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Seleziona LOC_SSTO_A3" })).not.toBeInTheDocument();
  });

  it("Scarica ZIP chiede lo ZIP del kit a POST /downloadKitZip con i suoi file e il token CSRF", async () => {
    const files = [
      { id: "f1", nome: "pagina-1.pdf", id_olimpo_cloud: "olimpo-1" },
      { id: "f2", nome: "pagina-2.pdf", id_olimpo_cloud: "olimpo-2" },
    ];
    finti.axiosPost.mockResolvedValue({ status: 200, data: new Blob(["zip"]) });
    // jsdom non crea URL per i Blob: restano finti per tutto il file (l'URL si libera dopo un timer)
    URL.createObjectURL = vi.fn(() => "blob:zip");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await apri(STATO_ORDINI_STAMPA.IN_REVISIONE, [
      { guidId: "kit-1", titolo: "Volantino nord", files, stato_lavorazione: "PUBBLICATO" },
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Espandi kit" }));
    fireEvent.click(await screen.findByRole("button", { name: "Scarica ZIP" }));

    await vi.waitFor(() => expect(click).toHaveBeenCalledOnce());
    // Il link temporaneo non resta nella pagina
    expect(document.querySelector("a[download]")).toBeNull();
    expect(finti.axiosPost).toHaveBeenCalledWith(
      "/api/downloadKitZip",
      { lavorazioneId: "kit-1", files },
      expect.objectContaining({ responseType: "blob", withCredentials: true, headers: { "x-csrf-token": "token-csrf" } })
    );
    // La vecchia rotta GET /getFileZipDownload non esiste
    expect(finti.axiosGet).not.toHaveBeenCalled();
    expect(finti.showNotification).not.toHaveBeenCalledWith("Download del file ZIP non riuscito.", expect.anything());
    click.mockRestore();
  });

  it("se il server non restituisce lo ZIP avvisa che il download non e' riuscito", async () => {
    finti.axiosPost.mockRejectedValue(new Error("Request failed with status code 500"));

    await apri(STATO_ORDINI_STAMPA.IN_REVISIONE, [
      { guidId: "kit-1", titolo: "Volantino nord", files: [{ id: "f1", nome: "pagina-1.pdf" }], stato_lavorazione: "PUBBLICATO" },
    ]);
    fireEvent.click(await screen.findByRole("button", { name: "Espandi kit" }));
    fireEvent.click(await screen.findByRole("button", { name: "Scarica ZIP" }));

    await vi.waitFor(() => expect(finti.showNotification).toHaveBeenCalledWith("Download del file ZIP non riuscito.", { variant: "error" }));
  });
});
