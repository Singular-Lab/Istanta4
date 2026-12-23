// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const FUNZIONI = [
  {
    nome: "percentuale_sconto", titolo: "Sconto in percentuale", descrizione: "Di quanto è sceso il prezzo.", minArgomenti: 2, maxArgomenti: 2,
    argomenti: [{ nome: "Prezzo", aiuto: "Il prezzo in offerta." }, { nome: "Prezzo barrato", aiuto: "Il prezzo di prima." }],
    risultato: "Un numero con un decimale.", nullo: "manca uno dei due prezzi",
    esempio: { riga: { prezzo: 1.5, prezzo_barrato: 2 }, argomenti: [{ campo: "prezzo" }, { campo: "prezzo_barrato" }], risultato: 25 },
  },
  {
    nome: "concat", titolo: "Unisci testi", descrizione: "Unisce campi e testi in un testo solo.", minArgomenti: 2, maxArgomenti: null,
    argomenti: [{ nome: "Testo", aiuto: "Un campo o un testo fisso." }],
    risultato: "Un testo.", nullo: "tutti i valori sono vuoti",
    esempio: { riga: { nome: "Pasta", marca: "Marca Uno" }, argomenti: [{ campo: "nome" }, { valore: " " }, { campo: "marca" }], risultato: "Pasta Marca Uno" },
  },
  {
    nome: "data", titolo: "Data gg/mm/aaaa", descrizione: "Scrive una data come gg/mm/aaaa.", minArgomenti: 1, maxArgomenti: 1,
    argomenti: [{ nome: "Data", aiuto: "Un campo data." }],
    risultato: "Un testo gg/mm/aaaa.", nullo: "il campo è vuoto o non è una data",
    esempio: { riga: { promozione: { valida_dal: "2026-10-26" } }, argomenti: [{ campo: "promozione.valida_dal" }], risultato: "26/10/2026" },
  },
];

const volantini = {
  codice: "volantini",
  titolo: "Volantini",
  descrizione: "I volantini pubblicati",
  campiLiberi: false,
  campi: [
    { campo: "id", tipo: "testo", etichetta: "Identificativo del volantino" },
    { campo: "codice", tipo: "testo", etichetta: "Codice del volantino" },
    { campo: "promozione.nome", tipo: "testo", etichetta: "Promozione" },
    { campo: "promozione.valida_dal", tipo: "data", etichetta: "Valida dal" },
  ],
  parametri: [
    { nome: "cerca", tipo: "testo", titolo: "Cerca", descrizione: "Testo da cercare" },
    // Come nel catalogo vero: i dati con validità si leggono solo per date
    { nome: "valida_dal", tipo: "data", titolo: "Valida dal", descrizione: "Primo giorno" },
    { nome: "valida_al", tipo: "data", titolo: "Valida al", descrizione: "Ultimo giorno" },
  ],
  collegamenti: [
    { dato: "prodotti_volantino", parametro: "id_volantino", daCampo: "id", titolo: "Con i prodotti" },
    { dato: "sintesi_volantino", parametro: "id_volantino", daCampo: "id", titolo: "Con la sintesi" },
    { dato: "volantini", parametro: "id_promozione", daCampo: "promozione.id", titolo: "Con gli altri volantini", parametri: { valida_dal: "{promozione.valida_dal}" } },
  ],
};
const PARAMETRO_VOLANTINO = { nome: "id_volantino", tipo: "testo", titolo: "Volantino", descrizione: "Id", obbligatorio: true };
const prodotti = {
  codice: "prodotti_volantino", titolo: "Prodotti di un volantino", descrizione: "I prodotti", campiLiberi: false,
  campi: [{ campo: "id", tipo: "testo", etichetta: "Identificativo del prodotto" }, { campo: "dati_installazione", tipo: "elenco", etichetta: "Campi dell'installazione", voci: "oggetto", suRichiesta: true }],
  parametri: [PARAMETRO_VOLANTINO],
};
const sintesi = {
  codice: "sintesi_volantino", titolo: "Sintesi di un volantino", descrizione: "La sintesi", campiLiberi: false, rigaUnica: true,
  campi: [{ campo: "sconto_medio", tipo: "numero", etichetta: "Sconto medio", calcolo: "Media degli sconti dei prodotti che ne hanno uno, in %." }],
  parametri: [PARAMETRO_VOLANTINO],
};

const storia = {
  codice: "storia_referenza", titolo: "Storia di una referenza", descrizione: "La storia di un EAN", campiLiberi: true, interfaccia: true,
  campi: [{ campo: "nome", tipo: "testo", etichetta: "Nome della referenza" }],
  parametri: [{ nome: "ean", tipo: "testo", titolo: "EAN", descrizione: "L'EAN della referenza", obbligatorio: true }],
};
const PAGINA = "<!DOCTYPE html><html lang=\"it\"><body><h1>Olio extravergine</h1></body></html>";
/** La stessa pagina nel tema chiaro di Fidelity, come la mostra la prova. */
const PAGINA_CHIARA = "<!DOCTYPE html><html data-tema=\"chiaro\" lang=\"it\"><body><h1>Olio extravergine</h1></body></html>";

const finti = vi.hoisted(() => ({
  dati: [] as unknown[],
  chiavi: [] as unknown[],
  genera: vi.fn(),
  post: vi.fn(),
  uso: undefined as unknown,
}));

vi.mock("../../../../lib/server_call", () => ({ ServerCall: { post: finti.post, get: vi.fn(), getUrl: () => "/api" } }));
vi.mock("@/components/SessionChecker", () => ({ default: <T,>(Componente: T) => Componente }));
vi.mock("../../GestioneApi/components/test-api/MonacoJsonViewer", () => ({
  default: ({ value }: { value: string }) => <pre data-testid="risposta">{value}</pre>,
}));
vi.mock("./hooks", () => ({
  useCatalogo: () => ({ data: { dati: finti.dati, funzioni: FUNZIONI }, isLoading: false }),
  useChiavi: () => ({ data: finti.chiavi }),
  useGeneraChiave: () => ({ mutateAsync: finti.genera, isPending: false }),
  useRevocaChiave: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUsoChiave: (id: string | null) => ({ data: id ? finti.uso : undefined, isLoading: false }),
}));

import DatiApiPage from ".";
import { corpoDellaProva, corpoDi, paginaNelTema, richiestaDi, STATO_VUOTO } from "./CostruttoreChiamata";
import { esempioChiamata } from "./esempiChiamata";
import CostruttorePage from "./PaginaCostruttore";

describe("Pagina Dati API", () => {
  beforeEach(() => {
    finti.dati = [volantini];
    finti.chiavi = [];
    finti.genera.mockReset();
    finti.uso = undefined;
  });

  it("elenca i dati del catalogo con indirizzo fisso e rimanda al costruttore", () => {
    render(<MemoryRouter><DatiApiPage /></MemoryRouter>);
    expect(screen.getByText("/api/v1/q/volantini")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Costruisci chiamata" })).toBeInTheDocument();
    expect(screen.getByText("Nessuna chiave")).toBeInTheDocument();
  });

  it("le tabelle dei dati e delle chiavi scorrono nel loro riquadro: sul telefono non allargano la pagina", () => {
    render(<MemoryRouter><DatiApiPage /></MemoryRouter>);

    const tabelle = screen.getAllByRole("table");
    expect(tabelle).toHaveLength(2);
    for (const tabella of tabelle) expect(tabella.parentElement).toHaveClass("overflow-x-auto");
  });

  it("mostra la chiave generata una volta sola", async () => {
    finti.genera.mockResolvedValue({ id_chiave: "k9", etichetta: "Sito", prefisso: "fid_zz99aabb", creata_il: "2026-11-30T10:00:00Z", scade_il: "2027-11-30T10:00:00Z", prova: false, chiave: `fid_zz99aabb${"0".repeat(40)}` });
    const utente = userEvent.setup();
    render(<MemoryRouter><DatiApiPage /></MemoryRouter>);
    await utente.click(screen.getByRole("button", { name: /Nuova chiave/ }));
    await utente.click(screen.getByRole("button", { name: "Genera chiave" }));
    expect(await screen.findByText(/fid_zz99aabb/)).toBeInTheDocument();
    expect(screen.getByText("Copiala ora")).toBeInTheDocument();
  });

  it("la nuova chiave parte con le opzioni scelte: scadenza, dati, IP, limite, prova", async () => {
    finti.genera.mockResolvedValue({ id_chiave: "k9", etichetta: "Sito", prefisso: "fid_zz99aabb", creata_il: "x", scade_il: "y", prova: true, chiave: "fid_zz99aabb" });
    const utente = userEvent.setup();
    render(<MemoryRouter><DatiApiPage /></MemoryRouter>);
    await utente.click(screen.getByRole("button", { name: /Nuova chiave/ }));
    await utente.type(screen.getByLabelText("Nome"), "Sito");
    await utente.selectOptions(screen.getByLabelText("Scade tra"), "90");
    await utente.type(screen.getByLabelText("Richieste al minuto"), "300");
    await utente.click(screen.getByLabelText("Volantini"));
    await utente.type(screen.getByLabelText("Indirizzi IP ammessi"), "203.0.113.10, 203.0.113.11");
    await utente.click(screen.getByLabelText(/Chiave di prova/));
    await utente.click(screen.getByRole("button", { name: "Genera chiave" }));

    expect(finti.genera).toHaveBeenCalledWith({ etichetta: "Sito", scadenza_giorni: 90, dati_ammessi: ["volantini"], ip_ammessi: ["203.0.113.10", "203.0.113.11"], prova: true, limite_minuto: 300 });
  });

  it("l'elenco delle chiavi mostra scadenza, limiti, prova e lo stato: attiva, in scadenza, scaduta, revocata", () => {
    const k = (id: string, extra: Record<string, unknown>) => ({ id_chiave: id, etichetta: `Chiave ${id}`, prefisso: "fid_ab12cd34", creata_il: "2026-11-01T10:00:00Z", scade_il: "2027-11-01T10:00:00Z", revocata_il: null, ultimo_uso: null, dati_ammessi: [], ip_ammessi: [], limite_minuto: null, prova: false, scaduta: false, in_scadenza: false, ...extra });
    finti.chiavi = [
      k("a", {}),
      k("b", { in_scadenza: true, dati_ammessi: ["volantini"], ip_ammessi: ["1.1.1.1"], limite_minuto: 50 }),
      k("c", { scaduta: true }),
      k("d", { revocata_il: "2026-11-02T10:00:00Z" }),
      k("e", { prova: true }),
    ];
    render(<MemoryRouter><DatiApiPage /></MemoryRouter>);

    expect(screen.getAllByText("Attiva")).toHaveLength(2);
    expect(screen.getByText("In scadenza")).toBeInTheDocument();
    expect(screen.getByText("Scaduta")).toBeInTheDocument();
    expect(screen.getByText("Revocata")).toBeInTheDocument();
    expect(screen.getByText("Prova")).toBeInTheDocument();
    expect(screen.getByText("1 dati, 1 IP, 50/min")).toBeInTheDocument();
    expect(screen.getAllByText("Tutti i dati, 120/min").length).toBeGreaterThan(0);
  });

  it("il quadro d'uso mostra richieste, errori, tempi, limitate e i dati più chiamati", async () => {
    finti.chiavi = [{ id_chiave: "a", etichetta: "Sito", prefisso: "fid_ab12cd34", creata_il: "2026-11-01T10:00:00Z", scade_il: "2027-11-01T10:00:00Z", revocata_il: null, ultimo_uso: null, dati_ammessi: [], ip_ammessi: [], limite_minuto: null, prova: false, scaduta: false, in_scadenza: false }];
    finti.uso = { ultime_24h: 12, ultimi_7g: 80, errori: 4, percentuale_errori: 5, limitate: 2, mediana_ms: 120, p95_ms: 900, ultimo_uso: null, dati_piu_chiamati: [{ dato: "volantini", richieste: 60 }] };
    const utente = userEvent.setup();
    render(<MemoryRouter><DatiApiPage /></MemoryRouter>);
    await utente.click(screen.getByRole("button", { name: "Uso" }));

    expect(screen.getByText("Uso della chiave Sito")).toBeInTheDocument();
    expect(screen.getByText("5%")).toBeInTheDocument();
    expect(screen.getByText("120 ms")).toBeInTheDocument();
    expect(screen.getByText("900 ms")).toBeInTheDocument();
    expect(screen.getByText("volantini")).toBeInTheDocument();
    expect(screen.getByText("60")).toBeInTheDocument();
  });
});

describe("richiesta generata", () => {
  it("una chiamata semplice è una GET con parametri, campi annidati, ordine e pagina nell'indirizzo", () => {
    const corpo = corpoDi(volantini as never, { ...STATO_VUOTO, valori: { cerca: "pasta", valida_dal: "2026-12-01", valida_al: "oggi" }, campi: [{ campo: "id", come: "" }, { campo: "promozione.nome", come: "" }], ordinaPer: "promozione.nome", ordine: "desc", pagina: "2", righe: "20" });
    const r = richiestaDi("volantini", corpo);

    expect(r.metodo).toBe("GET");
    expect(r.indirizzo).toBe("/api/v1/q/volantini?cerca=pasta&valida_dal=2026-12-01&valida_al=oggi&campi=id%2Cpromozione.nome&ordina_per=promozione.nome&ordine=desc&pagina=2&righe_per_pagina=20");
    expect(r.json).toBeNull();
  });

  it("un nome uguale al percorso non è una rinomina: il campo resta annidato", () => {
    expect(corpoDi(volantini as never, { ...STATO_VUOTO, campi: [{ campo: "promozione.nome", come: "promozione.nome" }] }).campi).toEqual(["promozione.nome"]);
  });

  it("calcolati o rinomine rendono la chiamata una POST con il JSON", () => {
    const corpo = corpoDi(volantini as never, {
      ...STATO_VUOTO,
      campi: [{ campo: "promozione.nome", come: "promozione" }],
      calcolati: [{ come: "t", funzione: "maiuscolo", argomenti: [{ campo: "codice" }] }],
    });
    const r = richiestaDi("volantini", corpo);

    expect(r.metodo).toBe("POST");
    expect(JSON.parse(r.json!)).toEqual({
      campi: [{ campo: "promozione.nome", come: "promozione" }],
      calcolati: [{ come: "t", funzione: "maiuscolo", argomenti: [{ campo: "codice" }] }],
    });
    expect(esempioChiamata("curl", r, "https://x.test")).toContain("-X POST");
    expect(esempioChiamata("curl", r, "https://x.test")).toContain("x-api-key: LA_TUA_API_KEY");
    expect(esempioChiamata("javascript", r, "https://x.test")).toContain("FIDELITY_API_KEY");
  });

  it("non manda quello che non è stato indicato", () => {
    expect(corpoDi(volantini as never, STATO_VUOTO)).toEqual({});
    expect(richiestaDi("volantini", {}).indirizzo).toBe("/api/v1/q/volantini");
  });

  it("la chiamata non nomina mai l'interfaccia dimostrativa: la chiede solo la prova con la sessione, accanto alla richiesta", () => {
    // Spec api-per-gdo, "Interfaccia dimostrativa solo nella prova"
    const corpo = corpoDi(storia as never, { ...STATO_VUOTO, valori: { ean: "8003170050884" } });
    expect(corpo).toEqual({ parametri: { ean: "8003170050884" } });
    expect(richiestaDi("storia_referenza", corpo)).toEqual({ metodo: "GET", indirizzo: "/api/v1/q/storia_referenza?ean=8003170050884", json: null });
    const conCalcolato = richiestaDi("storia_referenza", { ...corpo, calcolati: [{ come: "x", funzione: "maiuscolo", argomenti: [{ campo: "nome" }] }] });
    expect(JSON.parse(conCalcolato.json!)).not.toHaveProperty("interfaccia");
    // La prova con la sessione la manda accanto alla richiesta, solo se chiesta
    expect(corpoDellaProva(corpo, true)).toEqual({ parametri: { ean: "8003170050884" }, interfaccia: true });
    expect(corpoDellaProva(corpo, false)).toEqual(corpo);
  });
});

describe("chiamata composita", () => {
  it("i dati collegati rendono la chiamata una POST con incorpora; i vuoti non partono", () => {
    const corpo = corpoDi(volantini as never, {
      ...STATO_VUOTO,
      campi: [{ campo: "id", come: "" }],
      collegati: [{ dato: "prodotti_volantino", come: "prodotti_volantino", parametri: { id_volantino: "{id}" }, campi: "nome, posizione.x", uno: false }],
    });
    const r = richiestaDi("volantini", corpo);

    expect(r.metodo).toBe("POST");
    expect(JSON.parse(r.json!)).toEqual({ campi: ["id"], incorpora: [{ dato: "prodotti_volantino", parametri: { id_volantino: "{id}" }, campi: ["nome", "posizione.x"] }] });
    expect(corpoDi(volantini as never, { ...STATO_VUOTO, collegati: [{ dato: "confronto_edizione", come: "confronto", parametri: { id_volantino: "  " }, campi: "", uno: true }] }).incorpora)
      .toEqual([{ dato: "confronto_edizione", come: "confronto", uno: true }]);
  });
});

describe("Costruttore di una chiamata", () => {
  const apri = () =>
    render(
      <MemoryRouter initialEntries={["/gestione-api/query/volantini"]}>
        <Routes>
          <Route path="/gestione-api/query/:dato" element={<CostruttorePage />} />
        </Routes>
      </MemoryRouter>
    );

  beforeEach(() => {
    finti.dati = [volantini, prodotti, sintesi];
    finti.post.mockReset();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("senza scelte la chiamata è l'indirizzo del dato e mostra i comandi con la chiave come segnaposto", () => {
    apri();
    expect(document.body.textContent).toContain(`${window.location.origin}/api/v1/q/volantini`);
    expect(document.body.textContent).toContain("x-api-key: LA_TUA_API_KEY");
  });

  it("scegliere campi, parametri e rinomine aggiorna la richiesta; senza nome il campo resta annidato", async () => {
    const utente = userEvent.setup();
    apri();
    await utente.type(screen.getByLabelText("Cerca"), "pasta");
    await utente.click(screen.getByLabelText(/Identificativo del volantino/));
    await utente.click(screen.getByLabelText(/^Promozione/));
    expect(screen.getByLabelText("Nome in uscita di promozione.nome")).toHaveValue("");
    expect(document.body.textContent).toContain("/api/v1/q/volantini?cerca=pasta&valida_dal=oggi&valida_al=oggi&campi=id%2Cpromozione.nome");

    await utente.type(screen.getByLabelText("Nome in uscita di promozione.nome"), "promozione");
    expect(screen.getAllByText("POST").length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('"come": "promozione"');
  });

  it("un oggetto si chiede intero e l'ordine si sceglie fra i suoi campi", async () => {
    const utente = userEvent.setup();
    apri();
    await utente.type(screen.getByLabelText("Un oggetto intero"), "promozione");
    await utente.click(screen.getByRole("button", { name: "Aggiungi" }));
    expect(document.body.textContent).toContain("/api/v1/q/volantini?valida_dal=oggi&valida_al=oggi&campi=promozione");

    await utente.selectOptions(screen.getByLabelText("Ordina per"), "promozione.valida_dal");
    expect(document.body.textContent).toContain("ordina_per=promozione.valida_dal");
    expect(within(screen.getByLabelText("Ordina per")).queryByRole("option", { name: "id" })).not.toBeInTheDocument();
  });

  it("un campo calcolato si compone con una funzione e i suoi argomenti", async () => {
    const utente = userEvent.setup();
    apri();
    await utente.click(screen.getByRole("button", { name: /Campo calcolato/ }));
    await utente.type(screen.getByLabelText("Nome del campo calcolato"), "etichetta");
    await utente.type(screen.getByLabelText("Testo 1"), "titolo");
    await utente.selectOptions(screen.getByLabelText("Tipo dell'argomento 2"), "valore");
    await utente.type(screen.getByLabelText("Testo 2"), "!");

    expect(document.body.textContent).toContain('"funzione": "concat"');
    expect(document.body.textContent).toContain('"valore": "!"');
  });

  it("la funzione scelta si spiega con il risultato, il caso null e un esempio; un campo che il dato non ha lo dice", async () => {
    const utente = userEvent.setup();
    apri();
    await utente.click(screen.getByRole("button", { name: /Campo calcolato/ }));
    expect(document.body.textContent).toContain("Unisce campi e testi in un testo solo.");
    expect(document.body.textContent).toContain("Un testo. Vale null se tutti i valori sono vuoti.");
    expect(document.body.textContent).toContain('Esempio: nome = "Pasta", " ", marca = "Marca Uno" dà "Pasta Marca Uno"');

    await utente.selectOptions(screen.getByLabelText("Funzione del campo calcolato"), "percentuale_sconto");
    expect(document.body.textContent).toContain("Prezzo: Il prezzo in offerta.");
    expect(document.body.textContent).toContain("Prezzo barrato: Il prezzo di prima.");
    expect(document.body.textContent).toContain("Esempio: prezzo = 1.5, prezzo_barrato = 2 dà 25");

    await utente.type(screen.getByLabelText("Prezzo 1"), "prezzo");
    await utente.type(screen.getByLabelText("Prezzo barrato 2"), "promozione.nome");
    expect(document.body.textContent).toContain("Questo dato non ha il campo prezzo: il risultato sarà null.");
    expect(document.body.textContent).not.toContain("Questo dato non ha il campo promozione.nome");
    // Al posto dell'aiuto c'è l'avviso
    expect(document.body.textContent).not.toContain("Prezzo: Il prezzo in offerta.");
  });

  it("senza campi calcolati propone gli esempi che usano i campi del dato; un clic ne aggiunge uno e la chiamata diventa POST", async () => {
    const utente = userEvent.setup();
    apri();
    const esempi = screen.getByRole("group", { name: "Esempi pronti" });
    // Volantini ha promozione.valida_dal ma non nome, marca o sconto: un esempio solo
    expect(within(esempi).getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Inizio validità gg/mm/aaaa"]);

    await utente.click(within(esempi).getByRole("button", { name: /Inizio validità/ }));
    expect(screen.queryByRole("group", { name: "Esempi pronti" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Nome del campo calcolato")).toHaveValue("valida_dal_gg_mm_aaaa");
    expect(document.body.textContent).toContain('"funzione": "data"');
    expect(document.body.textContent).toContain('"campo": "promozione.valida_dal"');
    expect(screen.getAllByText("POST").length).toBeGreaterThan(0);
  });

  it("sotto ogni campo c'è come Fidelity lo calcola, se il catalogo lo spiega", () => {
    render(
      <MemoryRouter initialEntries={["/gestione-api/query/sintesi_volantino"]}>
        <Routes>
          <Route path="/gestione-api/query/:dato" element={<CostruttorePage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText("Media degli sconti dei prodotti che ne hanno uno, in %.")).toBeInTheDocument();
  });

  it("la scorciatoia aggiunge il dato collegato con il parametro preso dalla riga e la chiamata diventa POST", async () => {
    const utente = userEvent.setup();
    apri();
    await utente.click(screen.getByRole("button", { name: "Con i prodotti" }));

    expect(screen.getByLabelText("Volantino del dato collegato 1")).toHaveValue("{id}");
    expect(screen.getByLabelText(/Una riga sola/)).not.toBeChecked();
    expect(screen.getAllByText("POST").length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('"incorpora"');
    expect(document.body.textContent).toContain('"id_volantino": "{id}"');
    expect(screen.getByRole("button", { name: "Con i prodotti" })).toBeDisabled();
  });

  it("un dato con una riga sola si collega come oggetto", async () => {
    const utente = userEvent.setup();
    apri();
    await utente.click(screen.getByRole("button", { name: "Con la sintesi" }));

    expect(screen.getByLabelText(/Una riga sola/)).toBeChecked();
    expect(document.body.textContent).toContain('"uno": true');
  });

  it("un dato collegato si cambia, si rinomina, si limita nei campi e si toglie", async () => {
    const utente = userEvent.setup();
    apri();
    await utente.click(screen.getByRole("button", { name: "Con i prodotti" }));
    await utente.type(screen.getByLabelText("Campi del dato collegato 1"), "id");
    await utente.clear(screen.getByLabelText("Nome del dato collegato 1"));
    await utente.type(screen.getByLabelText("Nome del dato collegato 1"), "prodotti");
    expect(document.body.textContent).toContain('"come": "prodotti"');
    expect(document.body.textContent).toContain('"campi": [');

    await utente.click(screen.getByRole("button", { name: "Togli il dato collegato 1" }));
    expect(document.body.textContent).not.toContain('"incorpora"');
  });

  it("con la sessione prova la stessa richiesta e mostra stato e risposta; non usa fetch", async () => {
    finti.post.mockResolvedValue({ data: { totale: 1, dati: [{ codice: "Volantino A" }] } });
    const utente = userEvent.setup();
    apri();
    await utente.type(screen.getByLabelText("Cerca"), "pasta");
    await utente.click(screen.getByRole("button", { name: /^Prova$/ }));

    expect(finti.post).toHaveBeenCalledWith("/api-gdo/dati/volantini/prova", { parametri: { cerca: "pasta", valida_dal: "oggi", valida_al: "oggi" } });
    expect(await screen.findByText("200")).toBeInTheDocument();
    expect(screen.getByTestId("risposta").textContent).toContain("Volantino A");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("con una chiave chiama l'indirizzo vero senza sessione e non la salva", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ status: 401, headers: new Headers({ "content-type": "application/json" }), json: async () => ({ success: false }) });
    const utente = userEvent.setup();
    apri();
    await utente.click(within(screen.getByRole("radiogroup", { name: "Autenticazione" })).getByRole("radio", { name: "Una chiave" }));
    expect(screen.getByRole("button", { name: /^Prova$/ })).toBeDisabled();
    await utente.type(screen.getByLabelText("Chiave"), "fid_abc");
    await utente.click(screen.getByRole("button", { name: /^Prova$/ }));

    expect(fetch).toHaveBeenCalledWith("/api/v1/q/volantini?valida_dal=oggi&valida_al=oggi", { method: "GET", headers: { "x-api-key": "fid_abc" }, body: undefined, credentials: "omit" });
    expect(await screen.findByText("401")).toBeInTheDocument();
    expect(finti.post).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it("un parametro obbligatorio mancante blocca la prova e dice quale; un campo a richiesta lo dice", () => {
    finti.dati = [prodotti];
    render(
      <MemoryRouter initialEntries={["/gestione-api/query/prodotti_volantino"]}>
        <Routes>
          <Route path="/gestione-api/query/:dato" element={<CostruttorePage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText(/Parametri obbligatori: Volantino/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Prova$/ })).toBeDisabled();
    expect(screen.getByText("a richiesta")).toBeInTheDocument();
  });

  it("un dato con validità parte dalle date di oggi; senza nessuna data la prova è bloccata e lo dice", async () => {
    const utente = userEvent.setup();
    apri();
    expect(screen.getByLabelText("Valida dal")).toHaveValue("oggi");
    expect(screen.getByLabelText("Valida al")).toHaveValue("oggi");
    expect(screen.queryByText("Indica almeno una data")).not.toBeInTheDocument();

    await utente.clear(screen.getByLabelText("Valida dal"));
    expect(screen.queryByText("Indica almeno una data")).not.toBeInTheDocument();
    await utente.clear(screen.getByLabelText("Valida al"));
    expect(screen.getByText("Indica almeno una data")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Prova$/ })).toBeDisabled();
    expect(document.body.textContent).not.toContain("valida_dal=");
  });

  it("la data di un parametro si scrive come giorno o come espressione, e si sceglie fra le espressioni", async () => {
    const utente = userEvent.setup();
    apri();
    const dal = screen.getByLabelText("Valida dal");
    await utente.clear(dal);
    await utente.type(dal, "1/12/2026");
    await utente.tab();
    expect(dal).toHaveValue("01/12/2026");
    expect(document.body.textContent).toContain("valida_dal=2026-12-01");

    await utente.clear(dal);
    await utente.type(dal, "fine_mese+1m");
    await utente.tab();
    expect(document.body.textContent).toContain("valida_dal=fine_mese%2B1m");

    await utente.click(screen.getAllByRole("button", { name: "Scegli la data" })[1]);
    await utente.click(await screen.findByRole("button", { name: "inizio_anno" }));
    expect(screen.getByLabelText("Valida al")).toHaveValue("inizio_anno");
  });

  it("un collegamento d'esempio porta anche le date nel modello", async () => {
    const utente = userEvent.setup();
    apri();
    await utente.click(screen.getByRole("button", { name: "Con gli altri volantini" }));
    expect(document.body.textContent).toContain('"valida_dal": "{promozione.valida_dal}"');
    expect(document.body.textContent).toContain('"valida_al": "oggi"');
    expect(document.body.textContent).toContain('"id_promozione": "{promozione.id}"');
  });

  it("un dato che non è nel catalogo lo dice", () => {
    finti.dati = [];
    apri();
    expect(screen.getByText("Questo dato non è nel catalogo")).toBeInTheDocument();
  });
});

describe("Interfaccia dimostrativa nel costruttore", () => {
  const apriStoria = () =>
    render(
      <MemoryRouter initialEntries={["/gestione-api/query/storia_referenza"]}>
        <Routes>
          <Route path="/gestione-api/query/:dato" element={<CostruttorePage />} />
        </Routes>
      </MemoryRouter>
    );

  /** EAN scritto: l'interfaccia è già chiesta all'apertura, per la prova con la sessione. */
  const preparaChiamata = async (utente: ReturnType<typeof userEvent.setup>) => {
    await utente.type(screen.getByLabelText("EAN"), "8003170050884");
  };

  beforeEach(() => {
    finti.dati = [storia, volantini];
    finti.post.mockReset();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("per un dato che ne ha una è chiesta già all'apertura, solo nella prova con la sessione: la chiamata mostrata e gli esempi non la nominano", async () => {
    const utente = userEvent.setup();
    const { unmount } = apriStoria();
    const prova = screen.getByRole("region", { name: "Prova" });
    expect(within(prova).getByLabelText("Interfaccia dimostrativa")).toBeChecked();
    await preparaChiamata(utente);
    expect(document.body.textContent).toContain("/api/v1/q/storia_referenza?ean=8003170050884");
    expect(document.body.textContent).not.toMatch(/interfaccia=|"interfaccia"/);
    // Spenta o accesa, la chiamata mostrata è la stessa
    await utente.click(screen.getByLabelText("Interfaccia dimostrativa"));
    expect(document.body.textContent).toContain("/api/v1/q/storia_referenza?ean=8003170050884");
    expect(document.body.textContent).not.toMatch(/interfaccia=|"interfaccia"/);
    // Con una chiave la prova chiama l'indirizzo vero, che risponde solo in JSON: l'interfaccia non c'è
    await utente.click(within(screen.getByRole("radiogroup", { name: "Autenticazione" })).getByRole("radio", { name: "Una chiave" }));
    expect(screen.queryByLabelText("Interfaccia dimostrativa")).not.toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={["/gestione-api/query/volantini"]}>
        <Routes>
          <Route path="/gestione-api/query/:dato" element={<CostruttorePage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.queryByLabelText("Interfaccia dimostrativa")).not.toBeInTheDocument();
  });

  it("con la sessione la prova mostra la pagina in un riquadro isolato a tutta larghezza, e anche il JSON delle stesse righe", async () => {
    finti.post.mockResolvedValue({ data: { totale: 1, dati: [{ nome: "Olio extravergine" }] }, interfaccia: PAGINA });
    const utente = userEvent.setup();
    apriStoria();
    await preparaChiamata(utente);
    await utente.click(screen.getByRole("button", { name: /^Prova$/ }));

    expect(finti.post).toHaveBeenCalledWith("/api-gdo/dati/storia_referenza/prova", { parametri: { ean: "8003170050884" }, interfaccia: true });
    const riquadro = await screen.findByTitle("Interfaccia dimostrativa");
    expect(riquadro.tagName).toBe("IFRAME");
    expect(riquadro.getAttribute("sandbox")).toBe("");
    expect(riquadro.getAttribute("srcdoc")).toBe(PAGINA_CHIARA);
    expect(screen.queryByTestId("risposta")).not.toBeInTheDocument();
    // Non nel riquadro Prova a destra: nella sezione Risultato sotto il costruttore, alta quasi quanto la finestra
    const sezione = screen.getByRole("region", { name: "Risultato" });
    expect(sezione).toContainElement(riquadro);
    expect(screen.getByRole("region", { name: "Prova" })).not.toContainElement(riquadro);
    expect(within(screen.getByRole("region", { name: "Prova" })).getByText("La pagina dimostrativa è qui sotto, a tutta larghezza.")).toBeInTheDocument();
    expect(riquadro.className).toContain("h-[80vh]");

    await utente.click(within(screen.getByRole("radiogroup", { name: "Mostra" })).getByRole("radio", { name: "JSON" }));
    expect(within(sezione).getByTestId("risposta").textContent).toContain("Olio extravergine");
    expect(screen.queryByTitle("Interfaccia dimostrativa")).not.toBeInTheDocument();
  });

  it("spenta l'interfaccia, la prova manda la richiesta in JSON e mostra il JSON nel riquadro Prova", async () => {
    finti.post.mockResolvedValue({ data: { totale: 1, dati: [{ nome: "Olio extravergine" }] } });
    const utente = userEvent.setup();
    apriStoria();
    await preparaChiamata(utente);
    await utente.click(screen.getByLabelText("Interfaccia dimostrativa"));
    await utente.click(screen.getByRole("button", { name: /^Prova$/ }));

    expect(finti.post).toHaveBeenCalledWith("/api-gdo/dati/storia_referenza/prova", { parametri: { ean: "8003170050884" } });
    expect(within(screen.getByRole("region", { name: "Prova" })).getByTestId("risposta").textContent).toContain("Olio extravergine");
    expect(screen.queryByTitle("Interfaccia dimostrativa")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Risultato" })).not.toBeInTheDocument();
  });

  it("con una chiave la prova chiama l'indirizzo vero senza interfaccia e mostra il JSON; un errore resta JSON", async () => {
    const fetchFinto = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchFinto.mockResolvedValueOnce({ status: 200, headers: new Headers({ "content-type": "application/json" }), json: async () => ({ success: true, dati: [{ nome: "Olio extravergine" }] }) });
    const utente = userEvent.setup();
    apriStoria();
    await preparaChiamata(utente);
    await utente.click(within(screen.getByRole("radiogroup", { name: "Autenticazione" })).getByRole("radio", { name: "Una chiave" }));
    await utente.type(screen.getByLabelText("Chiave"), "fid_abc");
    await utente.click(screen.getByRole("button", { name: /^Prova$/ }));

    expect(fetchFinto).toHaveBeenCalledWith("/api/v1/q/storia_referenza?ean=8003170050884", { method: "GET", headers: { "x-api-key": "fid_abc" }, body: undefined, credentials: "omit" });
    expect(await screen.findByText("200")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Prova" })).getByTestId("risposta").textContent).toContain("Olio extravergine");
    expect(screen.queryByTitle("Interfaccia dimostrativa")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Risultato" })).not.toBeInTheDocument();

    fetchFinto.mockResolvedValueOnce({ status: 400, headers: new Headers({ "content-type": "application/json" }), json: async () => ({ success: false, errore: { codice: "PARAMETRO_NON_VALIDO" } }) });
    await utente.click(screen.getByRole("button", { name: /^Prova$/ }));
    expect(await screen.findByText("400")).toBeInTheDocument();
    expect(screen.getByTestId("risposta").textContent).toContain("PARAMETRO_NON_VALIDO");
  });

  it("la pagina ha il tema che l'utente vede in Fidelity, non quello del sistema operativo, e lo segue quando cambia", async () => {
    finti.post.mockResolvedValue({ data: { totale: 1, dati: [] }, interfaccia: PAGINA });
    document.documentElement.classList.add("dark");
    try {
      const utente = userEvent.setup();
      apriStoria();
      await preparaChiamata(utente);
      await utente.click(screen.getByRole("button", { name: /^Prova$/ }));
      const riquadro = await screen.findByTitle("Interfaccia dimostrativa");
      expect(riquadro.getAttribute("srcdoc")).toBe(PAGINA_CHIARA.replace('data-tema="chiaro"', 'data-tema="scuro"'));

      act(() => document.documentElement.classList.remove("dark"));
      await waitFor(() => expect(screen.getByTitle("Interfaccia dimostrativa").getAttribute("srcdoc")).toBe(PAGINA_CHIARA));
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });

  it("il tema si mette su <html> della pagina, qualunque cosa abbia", () => {
    expect(paginaNelTema("<!DOCTYPE html>\n<html lang=\"it\"><head></head></html>", true)).toBe("<!DOCTYPE html>\n<html data-tema=\"scuro\" lang=\"it\"><head></head></html>");
    expect(paginaNelTema("<HTML><body></body></HTML>", false)).toBe("<HTML data-tema=\"chiaro\"><body></body></HTML>");
    // Solo il tag html, non un testo che comincia allo stesso modo
    expect(paginaNelTema("<htmlx><html>", false)).toBe("<htmlx><html data-tema=\"chiaro\">");
  });

  it("la pagina si apre in una scheda nuova, senza legame con Fidelity", async () => {
    finti.post.mockResolvedValue({ data: { totale: 1, dati: [] }, interfaccia: PAGINA });
    const crea = vi.fn((_blob: Blob) => "blob:fidelity/pagina");
    // Gli indirizzi blob finti valgono solo per questo test
    const originali = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
    Object.assign(URL, { createObjectURL: crea, revokeObjectURL: vi.fn() });
    const apriScheda = vi.spyOn(window, "open").mockImplementation(() => null);
    try {
      const utente = userEvent.setup();
      apriStoria();
      await preparaChiamata(utente);
      await utente.click(screen.getByRole("button", { name: /^Prova$/ }));
      await utente.click(await screen.findByRole("button", { name: "Apri in una nuova scheda" }));

      expect(crea.mock.calls[0][0].type).toBe("text/html");
      // Nel tema di Fidelity anche nella scheda nuova
      expect(await crea.mock.calls[0][0].text()).toBe(PAGINA_CHIARA);
      expect(apriScheda).toHaveBeenCalledWith("blob:fidelity/pagina", "_blank", "noopener");
    } finally {
      apriScheda.mockRestore();
      Object.assign(URL, originali);
    }
  });
});
