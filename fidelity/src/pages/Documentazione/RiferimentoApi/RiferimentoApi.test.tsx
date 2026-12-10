// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const finti = vi.hoisted(() => ({ catalogo: undefined as unknown, errore: false, get: vi.fn() }));

vi.mock("@/components/SessionChecker", () => ({ default: <T,>(Componente: T) => Componente }));
vi.mock("../../../../lib/server_call", () => ({ ServerCall: { get: finti.get } }));
vi.mock("../../Api/Query/hooks", () => ({ useCatalogo: () => ({ data: finti.catalogo, isLoading: false, isError: finti.errore }) }));

import RiferimentoApiPage, { CODICI_ERRORE } from ".";

const catalogo = {
  dati: [
    {
      codice: "volantini", titolo: "Volantini", descrizione: "I volantini pubblicati", campiLiberi: false,
      campi: [
        { campo: "promozione.nome", tipo: "testo", etichetta: "Promozione" },
        { campo: "nome", tipo: "testo", etichetta: "Nome del volantino", calcolo: "Insegna e area; senza nessuna delle due, il nome della promozione." },
      ],
      parametri: [
        { nome: "id_area", tipo: "testo", titolo: "Area", descrizione: "Solo di un'area", valori: ["toscana", "umbria"] },
        { nome: "valida_dal", tipo: "data", titolo: "Valida dal", descrizione: "Serve almeno una fra valida_dal e valida_al" },
      ],
      collegamenti: [
        { dato: "prodotti_volantino", parametro: "id_volantino", daCampo: "id", titolo: "Con i prodotti" },
        { dato: "volantini", parametro: "id_promozione", daCampo: "promozione.id", titolo: "Della stessa promozione", parametri: { valida_dal: "{promozione.valida_dal}" } },
      ],
    },
    {
      codice: "prodotti_volantino", titolo: "Prodotti", descrizione: "I prodotti", campiLiberi: false,
      campi: [
        { campo: "foto", tipo: "elenco", etichetta: "Foto", voci: "url" },
        { campo: "referenze", tipo: "elenco", etichetta: "Referenze del box", voci: [{ campo: "ean", tipo: "elenco", etichetta: "EAN", voci: "testo" }] },
        { campo: "dati_installazione", tipo: "elenco", etichetta: "Campi dell'installazione", voci: "oggetto", suRichiesta: true },
      ],
      parametri: [{ nome: "id_volantino", tipo: "testo", titolo: "Volantino", descrizione: "Id", obbligatorio: true }],
    },
  ],
  funzioni: [
    {
      nome: "percentuale_sconto", titolo: "Sconto in percentuale", descrizione: "Di quanto è sceso il prezzo.", minArgomenti: 2, maxArgomenti: 2,
      argomenti: [{ nome: "Prezzo", aiuto: "Il prezzo in offerta." }, { nome: "Prezzo barrato", aiuto: "Il prezzo di prima." }],
      risultato: "Un numero con un decimale.", nullo: "manca uno dei due prezzi",
      esempio: { riga: { prezzo: 1.5, prezzo_barrato: 2 }, argomenti: [{ campo: "prezzo" }, { campo: "prezzo_barrato" }], risultato: 25 },
    },
    {
      nome: "concat", titolo: "Unisci testi", descrizione: "Unisce campi e testi.", minArgomenti: 2, maxArgomenti: null,
      argomenti: [{ nome: "Testo", aiuto: "Un campo o un testo fisso." }],
      risultato: "Un testo.", nullo: "tutti i valori sono vuoti",
      esempio: { riga: { nome: "Pasta", marca: null }, argomenti: [{ campo: "nome" }, { valore: " " }, { campo: "marca" }], risultato: "Pasta" },
    },
  ],
};

describe("Riferimento delle API dei dati", () => {
  beforeEach(() => {
    finti.catalogo = catalogo;
    finti.errore = false;
    finti.get.mockReset();
  });

  it("mostra ogni dato con indirizzo, parametri, campi e collegamenti", () => {
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByText("GET o POST /api/v1/q/volantini")).toBeInTheDocument();
    expect(screen.getByText("valida_dal")).toBeInTheDocument();
    expect(screen.getByText(/toscana, umbria/)).toBeInTheDocument();
    expect(screen.getByText("promozione.nome")).toBeInTheDocument();
    expect(screen.getByText(/prodotti_volantino \(id_volantino = \{id\}\)/)).toBeInTheDocument();
    expect(screen.getByText(/volantini \(id_promozione = \{promozione\.id\}, valida_dal = \{promozione\.valida_dal\}\)/)).toBeInTheDocument();
    expect(screen.getByText("GET o POST /api/v1/q/prodotti_volantino")).toBeInTheDocument();
  });

  it("un dato con la pagina dimostrativa non la nomina: si vede solo nella prova della pagina Dati API", () => {
    finti.catalogo = { ...catalogo, dati: [{ ...catalogo.dati[0], interfaccia: true }, catalogo.dati[1]] };
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByText("GET o POST /api/v1/q/volantini")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/interfaccia=|Interfaccia dimostrativa|pagina HTML/);
  });

  it("gli elenchi mostrano le loro voci e i campi a richiesta lo dicono", () => {
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByText("elenco di url")).toBeInTheDocument();
    expect(screen.getByText("referenze[].ean")).toBeInTheDocument();
    expect(screen.getByText(/Campi dell'installazione \(esce solo se indicato in campi\)/)).toBeInTheDocument();
  });

  it("sotto l'etichetta di un campo c'è come Fidelity lo calcola", () => {
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByText("Insegna e area; senza nessuna delle due, il nome della promozione.")).toBeInTheDocument();
  });

  it("il capitolo dei campi calcolati spiega ogni funzione: argomenti, quanti, risultato, caso null ed esempio", () => {
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Campi calcolati" })).toBeInTheDocument();
    const riga = screen.getByText("percentuale_sconto").closest("tr")!;
    expect(riga).toHaveTextContent("Sconto in percentuale");
    expect(riga).toHaveTextContent("Prezzo barrato: Il prezzo di prima.");
    expect(riga).toHaveTextContent("2 argomenti.");
    expect(riga).toHaveTextContent("Un numero con un decimale. Vale null se manca uno dei due prezzi.");
    expect(riga).toHaveTextContent('Esempio: prezzo = 1.5, prezzo_barrato = 2 dà 25');
    const unisci = screen.getByText("concat").closest("tr")!;
    expect(unisci).toHaveTextContent("Da 2 a 10 argomenti.");
    expect(unisci).toHaveTextContent('Esempio: nome = "Pasta", " ", marca = null dà "Pasta"');
  });

  it("elenca tutti i codici d'errore con il loro stato", () => {
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    for (const e of CODICI_ERRORE) expect(screen.getByText(e.codice)).toBeInTheDocument();
    expect(CODICI_ERRORE.find((e) => e.codice === "LIMITE_RAGGIUNTO")?.stato).toBe(429);
  });

  it("senza il permesso lo dice e non offre lo schema", () => {
    finti.catalogo = undefined;
    finti.errore = true;
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByText("Il catalogo non è disponibile")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Scarica lo schema/ })).toBeDisabled();
  });

  it("un'installazione senza dati chiamabili lo dice, senza capitoli dei dati", () => {
    finti.catalogo = { dati: [], funzioni: catalogo.funzioni };
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.getByText("Nessun dato chiamabile")).toBeInTheDocument();
    expect(screen.queryByText(/GET o POST/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Scarica lo schema/ })).toBeEnabled();
  });

  it("con dei dati il messaggio del catalogo vuoto non c'è", () => {
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    expect(screen.queryByText("Nessun dato chiamabile")).not.toBeInTheDocument();
  });

  it("lo schema si scarica con la sessione", async () => {
    finti.get.mockResolvedValue({ data: { openapi: "3.0.3" } });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const utente = userEvent.setup();
    render(<MemoryRouter><RiferimentoApiPage /></MemoryRouter>);
    await utente.click(screen.getByRole("button", { name: /Scarica lo schema/ }));

    expect(finti.get).toHaveBeenCalledWith("/api-gdo/openapi");
    expect(clic).toHaveBeenCalled();
    clic.mockRestore();
  });
});
