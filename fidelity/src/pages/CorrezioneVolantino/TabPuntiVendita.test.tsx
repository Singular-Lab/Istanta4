// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { RigaPuntoVenditaDaCorreggere } from "../../../lib/correzioneVolantino/tipi";
import { TabPuntiVendita } from "./TabPuntiVendita";

vi.mock("../../../lib/server_call", () => ({
  ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), getUrl: () => "", getCSRFToken: () => "" },
}));
vi.mock("@/context/NotificationContext", () => ({
  useNotification: () => ({ notifica: { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() } }),
}));

const riga = (posizione: number, testo: string, modifiche: Partial<RigaPuntoVenditaDaCorreggere> = {}): RigaPuntoVenditaDaCorreggere => ({
  id: `pv${posizione}`,
  posizione,
  riga: testo,
  regione: null,
  provincia: null,
  gruppo: null,
  localita: null,
  indirizzo: null,
  telefono: null,
  idPuntoVendita: null,
  nomePuntoVendita: null,
  abbinamento: null,
  ...modifiche,
});

// In ordine sparso: la tabella le mette per posizione
const RIGHE = [
  riga(3, "Prato - Viale Europa 10", { localita: "Prato" }),
  riga(1, "Firenze - Via Roma 1", { localita: "Firenze", indirizzo: "Via Roma 1" }),
  riga(2, "Forlì - Corso Mazzini 5", { localita: "Forlì", idPuntoVendita: "id-forli", nomePuntoVendita: "CONAD FORLI MAZZINI", abbinamento: "indirizzo" }),
];

const apri = (righe = RIGHE, solaLettura = false) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <TabPuntiVendita idKit="k1" righe={righe} solaLettura={solaLettura} />
      </MemoryRouter>
    </QueryClientProvider>
  );

const tabella = () => screen.getByRole("table");
/** Il testo stampato delle righe visibili, nell'ordine della tabella. */
const righeVisibili = () =>
  within(tabella())
    .queryAllByRole("row")
    .slice(1)
    .map(voce => within(voce).queryAllByRole("cell")[1]?.textContent);

describe("TabPuntiVendita", () => {
  it("riassume righe e collegamenti sotto il titolo, con l'indicazione su come si ricollegano", () => {
    apri();
    expect(screen.getByText("3 righe, 1 collegata a un punto vendita")).toBeInTheDocument();
    expect(screen.getByText("Correggendo località, indirizzo, telefono o provincia la riga si ricollega ai punti vendita")).toBeInTheDocument();
  });

  it("in sola lettura resta il riepilogo, senza l'indicazione sulle correzioni", () => {
    apri(RIGHE, true);
    expect(screen.getByText("3 righe, 1 collegata a un punto vendita")).toBeInTheDocument();
    expect(screen.queryByText(/la riga si ricollega ai punti vendita/)).not.toBeInTheDocument();
  });

  it("le righe non collegate dicono Da collegare, quelle collegate il nome del punto vendita", () => {
    apri();
    const [, primaRiga, secondaRiga] = within(tabella()).getAllByRole("row");
    expect(within(primaRiga).getByText("Da collegare")).toBeInTheDocument();
    expect(within(secondaRiga).getByRole("link", { name: "CONAD FORLI MAZZINI" })).toHaveAttribute("href", "/punti-vendita/id-forli");
    expect(within(secondaRiga).getByText("per indirizzo")).toBeInTheDocument();
    expect(screen.queryByText("Non collegato")).not.toBeInTheDocument();
  });

  it("i filtri contano le righe e Da collegare nasconde quelle collegate, senza rinumerare", () => {
    apri();
    const filtri = screen.getByRole("radiogroup", { name: "Righe da mostrare" });
    expect(within(filtri).getByRole("radio", { name: "Tutte 3" })).toHaveAttribute("aria-checked", "true");
    expect(within(filtri).getByRole("radio", { name: "Collegate 1" })).toBeInTheDocument();
    expect(righeVisibili()).toEqual(["Firenze - Via Roma 1", "Forlì - Corso Mazzini 5", "Prato - Viale Europa 10"]);

    fireEvent.click(within(filtri).getByRole("radio", { name: "Da collegare 2" }));
    expect(righeVisibili()).toEqual(["Firenze - Via Roma 1", "Prato - Viale Europa 10"]);
    expect(screen.queryByRole("link", { name: "CONAD FORLI MAZZINI" })).not.toBeInTheDocument();
    // Il numero resta la posizione nella lista stampata
    expect(screen.getByRole("button", { name: "Correggi la riga 3" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Correggi la riga 2" })).not.toBeInTheDocument();
  });

  it("la ricerca restringe le righe senza badare a maiuscole e accenti, e i conteggi la seguono", () => {
    apri();
    fireEvent.change(screen.getByRole("searchbox", { name: "Cerca nella lista dei punti vendita" }), { target: { value: "FORLI" } });
    expect(righeVisibili()).toEqual(["Forlì - Corso Mazzini 5"]);
    const filtri = screen.getByRole("radiogroup", { name: "Righe da mostrare" });
    expect(within(filtri).getByRole("radio", { name: "Tutte 1" })).toBeInTheDocument();
    expect(within(filtri).getByRole("radio", { name: "Da collegare 0" })).toBeInTheDocument();
  });

  it("senza righe con il filtro lo dice dentro la tabella", () => {
    apri();
    fireEvent.click(screen.getByRole("radio", { name: /Collegate/ }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Cerca nella lista dei punti vendita" }), { target: { value: "prato" } });
    expect(within(tabella()).getByText("Nessuna riga con questo filtro")).toBeInTheDocument();
    expect(screen.queryByText("Prato - Viale Europa 10")).not.toBeInTheDocument();
  });

  it("senza lista dei punti vendita niente filtri né riepilogo", () => {
    apri([]);
    expect(screen.getByText("Il volantino non ha una lista di punti vendita.")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByText("Nessuna riga")).not.toBeInTheDocument();
  });
});
