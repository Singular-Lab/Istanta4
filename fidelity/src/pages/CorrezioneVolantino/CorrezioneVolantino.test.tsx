// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { percorsoCampiReferenza, percorsoEliminazioneBox, type ReferenzaDaCorreggere, type VolantinoDaCorreggere } from "../../../lib/correzioneVolantino/tipi";
import { ServerCall } from "../../../lib/server_call";
import CorrezioneVolantino from "./index";

// jsdom non implementa ResizeObserver, usato da Headless UI nelle finestre di conferma
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const finti = vi.hoisted(() => ({ volantino: null as unknown, sito: { stato: "non-configurato" } as unknown }));

vi.mock("../../../lib/server_call", () => ({
  ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), getUrl: () => "", getCSRFToken: () => "" },
}));
vi.mock("@/components/SessionChecker", () => ({ default: (Componente: unknown) => Componente }));
vi.mock("@/context/NotificationContext", () => ({
  useNotification: () => ({ notifica: { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() } }),
}));
vi.mock("@/context/PermissionContext", () => ({ usePermission: () => true }));
vi.mock("@/hooks/useSocket", () => ({ useSocket: () => null }));

const lettura = {
  nome: { valore: "Latte intero", fonti: [] },
  marca: { valore: null, fonti: [] },
  formato: { valore: null, fonti: [] },
  codice: { valore: null, fonti: [] },
  ean: { valore: null, fonti: [] },
  prezzo: { valore: 1.29, fonti: [] },
  barrato: { valore: null, fonti: [] },
  sconto: { valore: null, fonti: [] },
  prezzoCalcolato: { valore: null, fonti: [] },
  meccanica: { valore: null, fonti: [] },
  sottocosto: { valore: false, fonti: [] },
  prodotti: 1,
};

const VERSIONE = "2026-12-01T10:00:00.000Z";

const referenza = (id: string, codiceBox: string, pagina: number | null, nome = "Latte intero", codice: string | null = null): ReferenzaDaCorreggere => ({
  id,
  versione: VERSIONE,
  codiceBox,
  pagina,
  riquadro: pagina === null ? null : { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
  proporzionePagina: 0.7,
  campi: { data_fields: { nome }, compiled_fields: [], meccanica: "", foto: [], foto_extra: [], group_elements: [] },
  lettura: { ...lettura, nome: { valore: nome, fonti: [] }, codice: { valore: codice, fonti: [] } },
});

const volantinoDiProva = (modifiche: Partial<VolantinoDaCorreggere> = {}): VolantinoDaCorreggere => ({
  kit: { id: "k1", titolo: "VOLANTINO_PROVA", nomePromo: "Promo di prova", area: "Toscana", canale: "Superstore", data: "2026-11-20", storico: false, idGdo: "g1", pubblicato: true },
  pdf: { idFile: "f1", nome: "volantino.pdf", idOlimpo: "o1", pagine: 2 },
  pdfPrecedente: null,
  pagine: 2,
  referenze: [referenza("r1", "B1", 1), referenza("r2", "B2", 2)],
  righePuntiVendita: [
    {
      id: "pv1",
      posizione: 1,
      riga: "Firenze - Via Roma 1",
      regione: null,
      provincia: "FI",
      gruppo: null,
      localita: "Firenze",
      indirizzo: "Via Roma 1",
      telefono: null,
      idPuntoVendita: null,
      nomePuntoVendita: null,
      abbinamento: null,
    },
  ],
  ...modifiche,
});

/** Il volantino da correggere e il suo stato sul sito delle offerte; nessun caricamento del PDF in corso. */
const rispondi = async (percorso: string) => {
  if (percorso === "/edizioni-web/kit/k1") return finti.sito;
  return percorso.startsWith("/correzione-volantini/caricamenti") ? null : finti.volantino;
};

const apri = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/sistema/correzione-volantini/k1"]}>
        <Routes>
          <Route path="/sistema/correzione-volantini/:idKit" element={<CorrezioneVolantino />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("CorrezioneVolantino", () => {
  beforeEach(() => {
    finti.volantino = volantinoDiProva();
    vi.mocked(ServerCall.get).mockReset();
    vi.mocked(ServerCall.get).mockImplementation(rispondi);
    vi.mocked(ServerCall.delete).mockReset();
    vi.mocked(ServerCall.delete).mockResolvedValue({ eliminate: 1 });
    // L'anteprima della lettura della riga scelta
    vi.mocked(ServerCall.post).mockReset();
    vi.mocked(ServerCall.post).mockResolvedValue(lettura);
  });

  it("mostra il volantino con il nome leggibile, il ritorno agli insight e le tre schede", async () => {
    apri();
    expect(await screen.findByRole("heading", { name: "Superstore Toscana" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Apri gli insight/ })).toHaveAttribute("href", "/volantini/tutti_i_volantini?kit=k1");
    const schede = screen.getByRole("radiogroup", { name: "Cosa correggere" });
    expect(within(schede).getByRole("radio", { name: /Box/ })).toHaveAttribute("aria-checked", "true");
    expect(within(schede).getByRole("radio", { name: /Punti vendita/ })).toBeInTheDocument();
    expect(within(schede).getByRole("radio", { name: /PDF/ })).toBeInTheDocument();
    expect(ServerCall.get).toHaveBeenCalledWith("/correzione-volantini/k1");
  });

  it("nella scheda Punti vendita elimina la riga solo dopo la conferma, che dice che non si annulla", async () => {
    apri();
    await screen.findByRole("heading", { name: "Superstore Toscana" });
    fireEvent.click(screen.getByRole("radio", { name: /Punti vendita/ }));
    expect(screen.getByText("Firenze - Via Roma 1")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Elimina la riga 1" }));
    const finestra = await screen.findByRole("dialog");
    expect(within(finestra).getByText(/non si può annullare da questa pagina/)).toBeInTheDocument();
    expect(ServerCall.delete).not.toHaveBeenCalled();

    fireEvent.click(within(finestra).getByRole("button", { name: "Elimina la riga" }));
    await waitFor(() => expect(ServerCall.delete).toHaveBeenCalledWith("/correzione-volantini/k1/righe-pv/pv1"));
  });

  it("offre il ripristino del PDF precedente solo quando c'è", async () => {
    const { unmount } = apri();
    await screen.findByRole("heading", { name: "Superstore Toscana" });
    fireEvent.click(screen.getByRole("radio", { name: /PDF/ }));
    expect(screen.queryByRole("button", { name: /Ripristina il PDF precedente/ })).not.toBeInTheDocument();
    unmount();

    finti.volantino = volantinoDiProva({ pdfPrecedente: { idOlimpo: "o0", pagine: 2, sostituitoIl: "2026-12-01T09:00:00.000Z" } });
    apri();
    await screen.findByRole("heading", { name: "Superstore Toscana" });
    fireEvent.click(screen.getByRole("radio", { name: /PDF/ }));
    expect(screen.getByRole("button", { name: /Ripristina il PDF precedente/ })).toBeVisible();
  });

  it("elimina la sola referenza scelta del box, con la sua versione, dopo una conferma che dice pagina, codice e prodotto", async () => {
    finti.volantino = volantinoDiProva({
      referenze: [referenza("r1", "B1", 1, "Biscotti", "111"), { ...referenza("r1b", "B1", 1, "Yogurt bianco", "123"), versione: "2026-12-02T08:30:00.000Z" }],
    });
    apri();
    await screen.findByRole("heading", { name: "Superstore Toscana" });
    fireEvent.click(within(screen.getByRole("list", { name: "Box: Pagina 1" })).getByRole("button", { name: /Biscotti/ }));
    fireEvent.change(screen.getByLabelText("Riga del box"), { target: { value: "r1b" } });

    fireEvent.click(screen.getByRole("button", { name: "Elimina questa referenza" }));
    const finestra = await screen.findByRole("dialog");
    expect(within(finestra).getByText("Codice del box").nextElementSibling).toHaveTextContent("B1");
    expect(within(finestra).getByText("Pagina").nextElementSibling).toHaveTextContent("1");
    const prodotti = within(finestra).getByRole("list", { name: "Prodotti che si tolgono" });
    expect(within(prodotti).getAllByRole("listitem").map(voce => voce.textContent)).toEqual(["Yogurt bianco (123)"]);
    expect(within(finestra).getByText(/non si può annullare da questa pagina/)).toBeInTheDocument();
    expect(ServerCall.delete).not.toHaveBeenCalled();

    fireEvent.click(within(finestra).getByRole("button", { name: "Elimina la referenza" }));
    await waitFor(() => expect(ServerCall.delete).toHaveBeenCalledWith(percorsoEliminazioneBox("k1", "r1b", "2026-12-02T08:30:00.000Z", true)));
    expect(vi.mocked(ServerCall.delete).mock.calls[0][0]).toContain("soloRiga=1");
  });

  it("il box intero si elimina dallo stesso pannello, senza soloRiga", async () => {
    finti.volantino = volantinoDiProva({ referenze: [referenza("r1", "B1", 1, "Biscotti", "111"), referenza("r1b", "B1", 1, "Yogurt bianco", "123")] });
    apri();
    await screen.findByRole("heading", { name: "Superstore Toscana" });
    fireEvent.click(within(screen.getByRole("list", { name: "Box: Pagina 1" })).getByRole("button", { name: /Biscotti/ }));
    fireEvent.click(screen.getByRole("button", { name: "Elimina il box" }));
    const finestra = await screen.findByRole("dialog");
    const prodotti = within(finestra).getByRole("list", { name: "Prodotti che si tolgono" });
    expect(within(prodotti).getAllByRole("listitem").map(voce => voce.textContent)).toEqual(["Biscotti (111)", "Yogurt bianco (123)"]);
    fireEvent.click(within(finestra).getByRole("button", { name: "Elimina il box" }));
    await waitFor(() => expect(ServerCall.delete).toHaveBeenCalledWith(percorsoEliminazioneBox("k1", "r1", VERSIONE, false)));
  });

  it("un volantino non pubblicato si vede in sola lettura: niente modifiche, eliminazioni, aggiunte o PDF", async () => {
    const volantino = volantinoDiProva({ pdfPrecedente: { idOlimpo: "o0", pagine: 2, sostituitoIl: "2026-12-01T09:00:00.000Z" } });
    finti.volantino = { ...volantino, kit: { ...volantino.kit, pubblicato: false } };
    apri();
    await screen.findByRole("heading", { name: "Superstore Toscana" });
    expect(screen.getByText("Si correggono solo i volantini pubblicati")).toBeInTheDocument();

    // Box: si sceglie e si guarda, senza disegnare né eliminare
    expect(screen.queryByRole("button", { name: /Disegna un box/ })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("list", { name: "Box: Pagina 1" })).getByRole("button", { name: /Latte intero/ }));
    expect(screen.queryByRole("button", { name: /Elimina/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Salva/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Da sinistra")).toHaveAttribute("readonly");

    // Punti vendita: le righe si vedono, senza comandi
    fireEvent.click(screen.getByRole("radio", { name: /Punti vendita/ }));
    expect(screen.getByText("Firenze - Via Roma 1")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Correggi la riga/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Elimina la riga/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Aggiungi una riga/ })).not.toBeInTheDocument();

    // PDF: le pagine si vedono, niente caricamento, sostituzione o ripristino
    fireEvent.click(screen.getByRole("radio", { name: /PDF/ }));
    expect(screen.getByRole("list", { name: "Pagine del PDF" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Sostituisci il PDF/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ripristina il PDF precedente/ })).not.toBeInTheDocument();

    expect(ServerCall.delete).not.toHaveBeenCalled();
    expect(ServerCall.patch).not.toHaveBeenCalled();
    expect(ServerCall.put).not.toHaveBeenCalled();
  });
});

describe("CorrezioneVolantino, pannello del box", () => {
  /** Un box con un codice, un prezzo impaginato e qualche altro campo dati, letto dai suoi campi. */
  const conCampi = (): ReferenzaDaCorreggere => ({
    ...referenza("r1", "B1", 1),
    campi: {
      data_fields: { nome: "Latte intero", codice_referenza: "123", reparto: "29" },
      compiled_fields: [{ label_name: "prezzo", content: "1,29" }],
      meccanica: "",
      foto: [],
      foto_extra: [],
      group_elements: [],
    },
  });
  const letturaConFonti = {
    ...lettura,
    codice: { valore: "123", fonti: ["data_fields.codice_referenza"] },
    prezzo: { valore: 1.29, fonti: ["compiled_fields[0]"] },
  };

  beforeEach(() => {
    finti.volantino = volantinoDiProva({ referenze: [conCampi(), referenza("r2", "B2", 2)] });
    finti.sito = { stato: "non-configurato" };
    vi.mocked(ServerCall.get).mockReset();
    vi.mocked(ServerCall.get).mockImplementation(rispondi);
    vi.mocked(ServerCall.post).mockReset();
    vi.mocked(ServerCall.post).mockResolvedValue(letturaConFonti);
    vi.mocked(ServerCall.patch).mockReset();
  });

  const scegliIlBox = async () => {
    await screen.findByRole("heading", { name: "Superstore Toscana" });
    fireEvent.click(within(screen.getByRole("list", { name: "Box: Pagina 1" })).getByRole("button", { name: /Latte intero/ }));
    await screen.findByText("da campo codice_referenza");
  };

  it("mette la lettura in cima, con le fonti scritte per chi corregge, prima della posizione e dei campi", async () => {
    apri();
    await scegliIlBox();

    const lettura = screen.getByRole("heading", { name: "Come la legge Fidelity" });
    const posizione = screen.getByRole("heading", { name: /^Posizione/ });
    const campi = screen.getByRole("heading", { name: "Campi" });
    expect(lettura.compareDocumentPosition(posizione) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(posizione.compareDocumentPosition(campi) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("da testo prezzo")).toBeInTheDocument();
    expect(screen.getAllByText("calcolato").length).toBeGreaterThan(0);
    expect(screen.queryByText(/data_fields\.|compiled_fields\[/)).not.toBeInTheDocument();
  });

  it("dalla lettura mostra solo i campi da cui viene un valore, anche nella scheda dei testi, e poi di nuovo tutti", async () => {
    apri();
    await scegliIlBox();

    fireEvent.click(screen.getByRole("button", { name: "Mostra i campi di Codice" }));
    const dati = screen.getByRole("list", { name: "Campi dati" });
    expect(within(dati).getAllByRole("listitem")).toHaveLength(1);
    expect(within(dati).getByText("codice_referenza")).toBeInTheDocument();
    expect(screen.getByText("Campi di")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mostra i campi di Prezzo" }));
    expect(screen.getByRole("radio", { name: /Testi impaginati/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Testo di prezzo")).toHaveValue("1,29");

    fireEvent.click(screen.getAllByRole("button", { name: "Mostra tutti i campi" })[0]);
    fireEvent.click(screen.getByRole("radio", { name: /Campi dati/ }));
    expect(within(screen.getByRole("list", { name: "Campi dati" })).getAllByRole("listitem")).toHaveLength(3);
  });

  it("la ricerca restringe i campi dati per nome o per valore, senza badare alle maiuscole", async () => {
    apri();
    await scegliIlBox();

    fireEvent.change(screen.getByRole("searchbox", { name: "Cerca un campo" }), { target: { value: "CODICE" } });
    expect(within(screen.getByRole("list", { name: "Campi dati" })).getAllByRole("listitem")).toHaveLength(1);

    fireEvent.change(screen.getByRole("searchbox", { name: "Cerca un campo" }), { target: { value: "29" } });
    expect(within(screen.getByRole("list", { name: "Campi dati" })).getByText("reparto")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Cerca un campo" }), { target: { value: "nessuno" } });
    expect(screen.getByText("Nessun campo con questo testo.")).toBeInTheDocument();
  });

  it("la barra in fondo conta le modifiche da salvare e salva solo il campo cambiato", async () => {
    vi.mocked(ServerCall.patch).mockResolvedValue({ ...conCampi(), versione: "2026-12-01T11:00:00.000Z" });
    apri();
    await scegliIlBox();

    expect(screen.getByText("Nessuna modifica")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salva i campi/ })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Valore di nome"), { target: { value: "Latte scremato" } });
    expect(screen.getByText("1 modifica da salvare")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Valore di reparto"), { target: { value: "30" } });
    expect(screen.getByText("2 modifiche da salvare")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Salva i campi/ }));
    await waitFor(() =>
      expect(ServerCall.patch).toHaveBeenCalledWith(percorsoCampiReferenza("k1", "r1"), {
        versione: VERSIONE,
        modifiche: { data_fields: { imposta: { nome: "Latte scremato", reparto: "30" } } },
      })
    );
  });

  it("dopo una correzione, se il volantino è sul sito delle offerte, avvisa che lì ci sono ancora i dati di prima", async () => {
    const sito = { nonAmmesso: null, semaforo: { colore: "verde" }, edizione: { versione: 1, creataIl: VERSIONE }, href: null };
    finti.sito = { ...sito, stato: "online" };
    vi.mocked(ServerCall.patch).mockImplementation(async () => {
      finti.sito = { ...sito, stato: "dati-nuovi" };
      return { ...conCampi(), versione: "2026-12-01T11:00:00.000Z" };
    });
    apri();
    await scegliIlBox();
    expect(screen.queryByText("Dati nuovi, non ancora sul sito")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Valore di nome"), { target: { value: "Latte scremato" } });
    fireEvent.click(screen.getByRole("button", { name: /Salva i campi/ }));

    expect(await screen.findByText("Dati nuovi, non ancora sul sito")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aggiorna il sito" })).toBeInTheDocument();
  });

  it("le eliminazioni stanno dopo i campi, lontane dal salvataggio", async () => {
    apri();
    await scegliIlBox();

    const salva = screen.getByRole("button", { name: /Salva i campi/ });
    const elimina = screen.getByRole("button", { name: "Elimina il box" });
    expect(salva.compareDocumentPosition(elimina) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

