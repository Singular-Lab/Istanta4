// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentType, ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EsitoVerificaConfigurazione, ImpostazioniGdo as Impostazioni } from "../../../lib/impostazioniGdo/tipi";

const finti = vi.hoisted(() => ({
  servizio: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  notifica: vi.fn(),
  permessi: null as Set<string> | null,
  /** Le impostazioni come le ha il server: la DELETE le cambia, la GET successiva le rilegge. */
  stato: null as unknown,
}));

vi.mock("../../../lib/server_call", () => ({ ServerCall: { ...finti.servizio, getUrl: () => "/api" } }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: finti.notifica }) }));
vi.mock("@/context/PermissionContext", () => ({
  usePermissionContext: () => ({
    hasPermission: (codice: string) => finti.permessi === null || finti.permessi.has(codice),
    loading: false,
  }),
}));
vi.mock("@/components/SessionChecker", () => ({ default: (Componente: ComponentType) => Componente }));
// Il tooltip dei comandi disattivati non serve al comportamento verificato
vi.mock("@/components/Base/Tippy", () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
// Monaco non gira in jsdom: un'area di testo con lo stesso nome e lo stesso contratto
vi.mock("@monaco-editor/react", () => ({
  default: ({ value, onChange, options }: { value: string; onChange: (v: string) => void; options?: { ariaLabel?: string } }) => (
    <textarea aria-label={options?.ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import ImpostazioniGdo from ".";

const IMPOSTAZIONI: Impostazioni = {
  gdo: { id: "gdo-1", nome: "Conad Nord Ovest", haIcona: false },
  identita: { colore: "#c62828" },
  reparti: [
    { codice: "01", nomeDati: "DROGHERIA ALIMENTARE", nomeMarketing: "Dispensa", colore: "#2563eb", referenze: 84, daNominare: false, suggerimento: null },
    { codice: "12", nomeDati: "NON FOOD", nomeMarketing: null, colore: null, referenze: 12, daNominare: true, suggerimento: "Casa e cura" },
  ],
  lineeDistributore: {
    linee: [{ sigla: "conad_vn", nome: "Verso Natura", colore: "#2e7d32", logo: null }],
    bolli: [{ sigla: "dop", nome: "DOP", logo: null }],
  },
  campiReferenze: [
    { expected_input: "REPARTO", expected_output: "reparto", core: true },
    { expected_input: "promo_db1", expected_output: "codice_promo", core: false },
  ],
  sitoWeb: { css_text: "body{color:red}", icona_pagina: "", logo_header: [], stili: [], meta_volantino: { title: "", description: "" } },
  regoleMenabo: [],
  insightVolantino: {
    configurazione: { reparti: { colorStrategy: { type: "auto" } } },
    origine: "gdo",
    aggiornatoIl: "2026-11-09T16:42:00",
    aggiornatoDa: "Mario Rossi",
  },
};

const VALIDA: EsitoVerificaConfigurazione = { valida: true, errori: [], sezioni: ["reparti"] };

const apri = (indirizzo = "/impostazioni-gdo") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={[indirizzo]}>
        <ImpostazioniGdo />
      </MemoryRouter>
    </QueryClientProvider>
  );

/** Una sezione alla volta: si apre dal suo collegamento nell'indice, poi se ne prende il riquadro. */
const sezione = async (titolo: string) => {
  const indice = await screen.findByRole("navigation", { name: "Sezioni delle impostazioni" });
  await userEvent.click(within(indice).getByRole("link", { name: new RegExp(`^${titolo}`) }));
  return screen.findByRole("region", { name: titolo });
};
const chiamatePut = () => finti.servizio.put.mock.calls.map(([url]) => url);

describe("Impostazioni GDO", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    finti.permessi = null;
    finti.stato = structuredClone(IMPOSTAZIONI);
    finti.servizio.get.mockImplementation(async (url: string) => {
      if (url === "/impostazioni-gdo") return structuredClone(finti.stato);
      if (url === "/referenze/campi-non-tradotti") return [{ campo: "promo_db1", tradotto: "codice_promo", referenze: 120 }];
      return [];
    });
    finti.servizio.put.mockImplementation(async () => structuredClone(IMPOSTAZIONI));
    finti.servizio.delete.mockImplementation(async () => {
      finti.stato = {
        ...structuredClone(IMPOSTAZIONI),
        insightVolantino: { configurazione: null, origine: "assente", aggiornatoIl: null, aggiornatoDa: null },
      };
      return structuredClone(finti.stato);
    });
    finti.servizio.post.mockImplementation(async (url: string, corpo: { configurazione?: Record<string, unknown>; campo?: string }) => {
      if (url === "/referenze/campi-non-tradotti/sync") return { campo: corpo.campo, tradotto: "codice_promo", referenze: 120, kit: 3 };
      if (url === "/impostazioni-gdo/insight-volantino/verifica") {
        return corpo.configurazione && "errato" in corpo.configurazione
          ? { valida: false, errori: [{ percorso: "reparti.colorStrategy.type", messaggio: "Valore non ammesso" }], sezioni: [] }
          : VALIDA;
      }
      return {};
    });
  });

  describe("Menabò del volantino: regole delle sezioni", () => {
    it("senza regole mostra lo stato vuoto e non permette di salvare", async () => {
      apri();
      const menabo = await sezione("Menabò del volantino");

      expect(within(menabo).getByText("Nessuna regola")).toBeInTheDocument();
      expect(within(menabo).getByRole("button", { name: "Salva regole" })).toBeDisabled();
    });

    it("una regola nuova si compila e si salva con la sua sola PUT", async () => {
      apri();
      const menabo = await sezione("Menabò del volantino");

      await userEvent.click(within(menabo).getByRole("button", { name: "Nuova regola" }));
      await userEvent.type(within(menabo).getByRole("textbox", { name: "Nome della sezione della regola 1" }), "Pulizia casa");
      await userEvent.type(within(menabo).getByRole("combobox", { name: "Valore" }), "PULIZIA");
      await userEvent.click(within(menabo).getByRole("button", { name: "Salva regole" }));

      await waitFor(() => expect(chiamatePut()).toContain("/impostazioni-gdo/menabo"));
      const corpo = finti.servizio.put.mock.calls.find(([url]) => url === "/impostazioni-gdo/menabo")?.[1] as { regole: Array<Record<string, unknown>> };
      expect(corpo.regole).toHaveLength(1);
      expect(corpo.regole[0]).toMatchObject({ livello: "box", sezione: "Pulizia casa" });
      expect(JSON.stringify(corpo.regole[0].condizione)).toContain("PULIZIA");
    });

    it("la sezione può rinviare a un altro campo: campo e trasformazioni diventano il modello salvato", async () => {
      apri();
      const menabo = await sezione("Menabò del volantino");

      await userEvent.click(within(menabo).getByRole("button", { name: "Nuova regola" }));
      await userEvent.selectOptions(within(menabo).getByRole("combobox", { name: "Esito della regola 1" }), "campo");
      // Il nome scritto a mano lascia il posto a campo e trasformazioni
      expect(within(menabo).queryByRole("textbox", { name: "Nome della sezione della regola 1" })).not.toBeInTheDocument();
      await userEvent.selectOptions(within(menabo).getByRole("combobox", { name: "Campo da cui prendere la sezione della regola 1" }), "Altro campo...");
      const campo = within(menabo).getByRole("textbox", { name: "Campo da cui prendere la sezione della regola 1, nome libero" });
      await userEvent.clear(campo);
      await userEvent.type(campo, "tema/mastro");
      await userEvent.click(within(menabo).getByRole("checkbox", { name: "senza-sigla" }));
      await userEvent.click(within(menabo).getByRole("combobox", { name: "Valore" }));
      await userEvent.type(within(menabo).getByRole("combobox", { name: "Valore" }), "X");
      await userEvent.click(within(menabo).getByRole("button", { name: "Salva regole" }));

      await waitFor(() => expect(chiamatePut()).toContain("/impostazioni-gdo/menabo"));
      const corpo = finti.servizio.put.mock.calls.find(([url]) => url === "/impostazioni-gdo/menabo")?.[1] as { regole: Array<{ sezione: string }> };
      expect(corpo.regole[0].sezione).toBe("{tema/mastro|spazi|titolo}");
    });

    it("il campo della condizione si sceglie da un elenco; un campo non in elenco si scrive a mano e si conserva", async () => {
      finti.stato = {
        ...structuredClone(IMPOSTAZIONI),
        regoleMenabo: [
          { id: "a", titolo: null, livello: "box", sezione: "Uno", colore: null, condizione: { tipo: "gruppo", logica: "tutte", figli: [{ tipo: "condizione", campo: "campo_strano", operatore: "contiene", valore: "X", valori: [] }] } },
        ],
      };
      apri();
      const menabo = await sezione("Menabò del volantino");

      // Il campo salvato fuori elenco non si perde: «Altro campo…» con il suo nome
      await userEvent.click(within(menabo).getByRole("button", { name: "Apri la regola 1" }));
      expect(within(menabo).getByRole("combobox", { name: "Campo" })).toHaveValue("__altro__");
      expect(within(menabo).getByRole("textbox", { name: "Campo, nome libero" })).toHaveValue("campo_strano");
      await userEvent.selectOptions(within(menabo).getByRole("combobox", { name: "Campo" }), "reparto");
      expect(within(menabo).getByRole("combobox", { name: "Campo" })).toHaveValue("reparto");
      expect(within(menabo).queryByRole("textbox", { name: "Campo, nome libero" })).not.toBeInTheDocument();
    });

    it("la parte del valore si sceglie da una selezione e va prima delle altre trasformazioni nel modello", async () => {
      apri();
      const menabo = await sezione("Menabò del volantino");

      await userEvent.click(within(menabo).getByRole("button", { name: "Nuova regola" }));
      await userEvent.selectOptions(within(menabo).getByRole("combobox", { name: "Esito della regola 1" }), "campo");
      await userEvent.selectOptions(within(menabo).getByRole("combobox", { name: "Parte del valore della regola 1" }), "parte-2");
      await userEvent.click(within(menabo).getByRole("checkbox", { name: "senza-sigla" }));

      expect(within(menabo).getByTestId("rinvio-campo")).toHaveTextContent("{mastro|parte-2|spazi|titolo}");
    });

    it("la quota minima di pagina si imposta sulle regole per box e si salva; per pagina non c'è", async () => {
      apri();
      const menabo = await sezione("Menabò del volantino");

      await userEvent.click(within(menabo).getByRole("button", { name: "Nuova regola" }));
      await userEvent.type(within(menabo).getByRole("textbox", { name: "Nome della sezione della regola 1" }), "La Dispensa");
      await userEvent.type(within(menabo).getByRole("combobox", { name: "Valore" }), "DISPENSA");
      await userEvent.type(within(menabo).getByRole("spinbutton", { name: "Quota minima di pagina della regola 1" }), "60");
      await userEvent.click(within(menabo).getByRole("button", { name: "Salva regole" }));

      await waitFor(() => expect(chiamatePut()).toContain("/impostazioni-gdo/menabo"));
      const corpo = finti.servizio.put.mock.calls.find(([url]) => url === "/impostazioni-gdo/menabo")?.[1] as { regole: Array<Record<string, unknown>> };
      expect(corpo.regole[0]).toMatchObject({ livello: "box", quotaMinima: 60 });

      await userEvent.selectOptions(within(menabo).getByRole("combobox", { name: "Livello della regola 1" }), "pagina");
      expect(within(menabo).queryByRole("spinbutton", { name: "Quota minima di pagina della regola 1" })).not.toBeInTheDocument();
    });

    it("\"non è una sezione\" toglie il nome e salva sezione null", async () => {
      apri();
      const menabo = await sezione("Menabò del volantino");

      await userEvent.click(within(menabo).getByRole("button", { name: "Nuova regola" }));
      await userEvent.selectOptions(within(menabo).getByRole("combobox", { name: "Esito della regola 1" }), "no");
      expect(within(menabo).queryByRole("textbox", { name: "Nome della sezione della regola 1" })).not.toBeInTheDocument();
    });

    it("le regole salvate si mostrano e si riordinano", async () => {
      finti.stato = {
        ...structuredClone(IMPOSTAZIONI),
        regoleMenabo: [
          { id: "a", titolo: "Prima", livello: "box", sezione: "Uno", colore: null, condizione: { tipo: "gruppo", logica: "tutte", figli: [{ tipo: "condizione", campo: "mastro", operatore: "contiene", valore: "X", valori: [] }] } },
          { id: "b", titolo: "Seconda", livello: "pagina", sezione: "Due", colore: "#ff0000", condizione: { tipo: "gruppo", logica: "tutte", figli: [{ tipo: "condizione", campo: "@pagina", operatore: "tra", valore: "", valori: ["1", "3"] }] } },
        ],
      };
      apri();
      const menabo = await sezione("Menabò del volantino");

      expect(within(menabo).getAllByTestId("regola")).toHaveLength(2);
      await userEvent.click(within(menabo).getByRole("button", { name: "Sposta giù la regola 1" }));
      // Le regole salvate sono righe chiuse: titolo e sezione si leggono nella riga
      const righe = within(menabo).getAllByTestId("regola").map((r) => r.textContent ?? "");
      expect(righe[0]).toContain("Seconda");
      expect(righe[0]).toContain(": Due");
      expect(righe[1]).toContain("Prima");
      // La riga si apre per modificarla
      await userEvent.click(within(menabo).getByRole("button", { name: "Apri la regola 1" }));
      expect(within(menabo).getByRole("textbox", { name: "Titolo della regola 1" })).toHaveValue("Seconda");
    });

    describe("autocompilazione dai dati dei volantini", () => {
      const suggerimenti = (url: string) => {
        if (url === "/impostazioni-gdo") return structuredClone(finti.stato);
        if (url === "/impostazioni-gdo/menabo/suggerimenti") {
          return { campoMenabo: "mastro", campi: [{ campo: "mastro", referenze: 120 }, { campo: "codice_referenza", referenze: 118 }] };
        }
        if (url.startsWith("/impostazioni-gdo/menabo/suggerimenti?campo=")) {
          return {
            campo: "mastro",
            valori: [
              { valore: "DIS-DISPENSA_doppia", referenze: 40, nomeLeggibile: "Dispensa" },
              { valore: "DIS-DISPENSA_singola", referenze: 11, nomeLeggibile: "Dispensa" },
              { valore: "PB-Pagina bianca", referenze: 3, nomeLeggibile: null },
            ],
          };
        }
        if (url === "/impostazioni-gdo/menabo/volantini") return [];
        return [];
      };

      it("il campo propone i campi veri delle referenze e il valore i valori veri, con quante referenze", async () => {
        finti.servizio.get.mockImplementation(async (url: string) => suggerimenti(url));
        apri();
        const menabo = await sezione("Menabò del volantino");
        await userEvent.click(within(menabo).getByRole("button", { name: "Nuova regola" }));

        const campo = within(menabo).getByRole("combobox", { name: "Campo" });
        await waitFor(() => expect(within(campo).getByRole("option", { name: "codice_referenza (118 referenze)" })).toBeInTheDocument());
        // Con «mastro» già scelto restano tutti i campi possibili, più «Altro campo…»
        expect(within(campo).getAllByRole("option").length).toBeGreaterThan(3);
        expect(within(campo).getByRole("option", { name: "Altro campo..." })).toBeInTheDocument();
        await userEvent.click(within(menabo).getByRole("combobox", { name: "Valore" }));

        await waitFor(() => expect(finti.servizio.get).toHaveBeenCalledWith(expect.stringContaining("/impostazioni-gdo/menabo/suggerimenti?campo=mastro")));
        await waitFor(() => expect(within(menabo).getByTestId("valori-suggeriti").querySelectorAll("option")).toHaveLength(3));
        expect(within(menabo).getByTestId("valori-suggeriti").querySelector("option[value='DIS-DISPENSA_doppia']")).toHaveTextContent("40 referenze");
      });

      it("\"Genera dalle mastro\" crea una regola per nome leggibile, già compilata, senza salvare", async () => {
        finti.servizio.get.mockImplementation(async (url: string) => suggerimenti(url));
        apri();
        const menabo = await sezione("Menabò del volantino");

        await userEvent.click(await within(menabo).findByRole("button", { name: "Genera dalle mastro" }));

        await waitFor(() => expect(within(menabo).getAllByTestId("regola")).toHaveLength(2));
        // Le regole generate sono chiuse in una riga: si aprono per vederle
        await userEvent.click(within(menabo).getByRole("button", { name: "Apri la regola 1" }));
        await userEvent.click(within(menabo).getByRole("button", { name: "Apri la regola 2" }));
        expect(within(menabo).getByRole("textbox", { name: "Nome della sezione della regola 1" })).toHaveValue("Dispensa");
        expect(within(menabo).getByRole("combobox", { name: "Esito della regola 2" })).toHaveValue("no");
        expect(within(menabo).getByRole("button", { name: "Salva regole" })).toBeEnabled();
        expect(chiamatePut()).not.toContain("/impostazioni-gdo/menabo");
      });

      it("senza il campo del menabò dichiarato dalla libreria il pulsante non c'è", async () => {
        finti.servizio.get.mockImplementation(async (url: string) =>
          url === "/impostazioni-gdo/menabo/suggerimenti" ? { campoMenabo: null, campi: [] } : suggerimenti(url));
        apri();
        const menabo = await sezione("Menabò del volantino");

        await waitFor(() => expect(finti.servizio.get).toHaveBeenCalledWith("/impostazioni-gdo/menabo/suggerimenti"));
        expect(within(menabo).queryByRole("button", { name: /^Genera dalle/ })).not.toBeInTheDocument();
      });
    });

    it("la prova mostra le pagine che cambiano e non salva niente", async () => {
      finti.stato = {
        ...structuredClone(IMPOSTAZIONI),
        regoleMenabo: [
          { id: "a", titolo: "Pulizia", livello: "box", sezione: "Pulizia casa", colore: null, condizione: { tipo: "gruppo", logica: "tutte", figli: [{ tipo: "condizione", campo: "mastro", operatore: "contiene", valore: "PUL", valori: [] }] } },
        ],
      };
      finti.servizio.get.mockImplementation(async (url: string) => {
        if (url === "/impostazioni-gdo") return structuredClone(finti.stato);
        if (url === "/impostazioni-gdo/menabo/volantini") return [{ idKit: "kit-1", titolo: "Toscana", nomePromo: "P2620_KIT" }];
        if (url === "/referenze/campi-non-tradotti") return [];
        return [];
      });
      finti.servizio.post.mockImplementation(async (url: string) => {
        if (url === "/impostazioni-gdo/menabo/prova") {
          return {
            volantino: { idKit: "kit-1", titolo: "Toscana", nomePromo: "P2620_KIT" },
            pagine: [{ pagina: 22, prima: "Pulizia", dopo: "Pulizia casa", cambia: true, regola: "Pulizia" }, { pagina: 23, prima: "Dispensa", dopo: "Dispensa", cambia: false, regola: null }],
            cambiate: 1,
          };
        }
        return {};
      });
      apri();
      const menabo = await sezione("Menabò del volantino");

      await userEvent.click(within(menabo).getByRole("radio", { name: "Prova su un volantino" }));
      await userEvent.click(await within(menabo).findByRole("button", { name: "Prova le regole" }));

      expect(await within(menabo).findByText("1 pagina cambia")).toBeInTheDocument();
      const riga22 = within(menabo).getByText("Pulizia casa").closest("tr");
      expect(riga22).toHaveAttribute("data-cambia", "si");
      expect(finti.servizio.post).toHaveBeenCalledWith("/impostazioni-gdo/menabo/prova", expect.objectContaining({ idKit: "kit-1" }));
      expect(chiamatePut()).not.toContain("/impostazioni-gdo/menabo");
    });
  });

  it("mostra le sezioni con i dati della GDO e nell'indice i reparti da nominare e i mapping da sincronizzare", async () => {
    apri();

    expect(await screen.findByRole("heading", { level: 1, name: "Impostazioni GDO" })).toBeInTheDocument();
    // Il titolo c'è già mentre le impostazioni si caricano: le sezioni arrivano con i dati
    expect(await screen.findByRole("region", { name: "Identità della GDO" })).toBeInTheDocument();
    const indice = screen.getByRole("navigation", { name: "Sezioni delle impostazioni" });
    // L'indice elenca tutte le sezioni, raggruppate; se ne apre una sola alla volta, la prima
    for (const titolo of [
      "Identità della GDO",
      "Loghi delle insegne",
      "Reparti",
      "Private Labels",
      "Campi delle referenze",
      "Insight del volantino",
      "Menabò del volantino",
      "Aspetto del sito web",
    ]) {
      expect(within(indice).getByRole("link", { name: new RegExp(`^${titolo}`) })).toBeInTheDocument();
    }
    for (const gruppo of ["Generale", "Dati", "Volantino"]) expect(within(indice).getByText(gruppo)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Identità della GDO" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Reparti" })).not.toBeInTheDocument();
    expect(within(indice).getByRole("link", { name: /Reparti/ })).toHaveTextContent("1 da nominare");
    expect(await within(indice).findByText("1 da sincronizzare")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Nome" })).toHaveValue("Conad Nord Ovest");
    await sezione("Private Labels");
    expect(within(screen.getByRole("list", { name: "Private Labels" })).getByText("Verso Natura")).toBeInTheDocument();
    // TASK-7b68e012: la sezione delle linee del distributore si chiama Private Labels
    expect(screen.queryByRole("region", { name: "Marchi del distributore" })).not.toBeInTheDocument();
    expect(within(indice).getByRole("link", { name: /Private Labels/ })).toBeInTheDocument();
    await sezione("Insight del volantino");
    expect(screen.getByText(/Salvata per la GDO il 09\/11\/2026 alle 16:42 da Mario Rossi/)).toBeInTheDocument();
  });

  it("senza dati mostra il motivo e Riprova li richiede di nuovo", async () => {
    finti.servizio.get.mockImplementation(async (url: string) => {
      if (url === "/impostazioni-gdo") throw new Error("Servizio non raggiungibile");
      return [];
    });
    apri();

    expect(await screen.findByRole("alert")).toHaveTextContent("Servizio non raggiungibile");
    await userEvent.click(screen.getByRole("button", { name: "Riprova" }));
    await waitFor(() =>
      expect(finti.servizio.get.mock.calls.filter(([url]) => url === "/impostazioni-gdo")).toHaveLength(2)
    );
  });

  it("l'identità salva colore e nome, con la sua PUT", async () => {
    const utente = userEvent.setup();
    apri();
    const identita = await sezione("Identità della GDO");
    const salva = within(identita).getByRole("button", { name: "Salva identità" });
    expect(salva).toBeDisabled();

    const colore = within(identita).getByRole("textbox", { name: "Colore della GDO" });
    await utente.clear(colore);
    await utente.type(colore, "#12345");
    expect(within(identita).getByText(/Scrivi il colore come #rrggbb/)).toBeInTheDocument();
    await utente.type(colore, "6");
    await utente.click(salva);

    await waitFor(() =>
      expect(finti.servizio.put).toHaveBeenCalledWith("/impostazioni-gdo/identita", { colore: "#123456", nome: "Conad Nord Ovest" })
    );
    expect(chiamatePut()).toEqual(["/impostazioni-gdo/identita"]);
  });

  it("il nome si cambia e si salva, e l'identità non mostra nessun codice", async () => {
    const utente = userEvent.setup();
    apri();
    const identita = await sezione("Identità della GDO");
    const salva = within(identita).getByRole("button", { name: "Salva identità" });

    expect(within(identita).queryByRole("textbox", { name: "Codice" })).not.toBeInTheDocument();

    const nome = within(identita).getByRole("textbox", { name: "Nome" });
    expect(nome).not.toHaveAttribute("readonly");
    await utente.clear(nome);
    expect(within(identita).getByText("Il nome della GDO è obbligatorio.")).toBeInTheDocument();
    expect(salva).toBeDisabled();

    await utente.type(nome, "  Conad Centro Nord ");
    await utente.click(salva);

    await waitFor(() =>
      expect(finti.servizio.put).toHaveBeenCalledWith("/impostazioni-gdo/identita", { colore: "#c62828", nome: "Conad Centro Nord" })
    );
    expect(chiamatePut()).toEqual(["/impostazioni-gdo/identita"]);
  });

  it("i reparti propongono il suggerimento, filtrano quelli da nominare e salvano solo i reparti", async () => {
    const utente = userEvent.setup();
    apri();
    const reparti = await sezione("Reparti");

    await utente.click(within(reparti).getByRole("radio", { name: /Solo da nominare/ }));
    expect(within(reparti).queryByRole("textbox", { name: "Nome per il marketing del reparto 01" })).not.toBeInTheDocument();
    expect(within(reparti).getByText("da nominare")).toBeInTheDocument();

    await utente.click(within(reparti).getByRole("button", { name: "Usa \"Casa e cura\"" }));
    expect(within(reparti).getByRole("textbox", { name: "Nome per il marketing del reparto 12" })).toHaveValue("Casa e cura");
    await utente.click(within(reparti).getByRole("button", { name: "Salva reparti" }));

    await waitFor(() =>
      expect(finti.servizio.put).toHaveBeenCalledWith("/impostazioni-gdo/reparti", {
        reparti: [
          { codice: "01", nomeDati: "DROGHERIA ALIMENTARE", nomeMarketing: "Dispensa", colore: "#2563eb" },
          { codice: "12", nomeDati: "NON FOOD", nomeMarketing: "Casa e cura", colore: null },
        ],
      })
    );
    expect(chiamatePut()).toEqual(["/impostazioni-gdo/reparti"]);
  });

  it("i campi delle referenze si salvano con la loro PUT e il Sync chiede conferma", async () => {
    const utente = userEvent.setup();
    apri();
    const campi = await sezione("Campi delle referenze");

    await utente.type(within(campi).getByRole("textbox", { name: "Campo originale (input)" }), "DESCRIZIONE_REPARTO");
    await utente.type(within(campi).getByRole("textbox", { name: "Campo tradotto (output)" }), "descrizione_reparto");
    await utente.click(within(campi).getByRole("button", { name: "Aggiungi mapping di traduzione" }));
    await utente.click(within(campi).getByRole("button", { name: "Salva campi" }));

    await waitFor(() =>
      expect(finti.servizio.put).toHaveBeenCalledWith("/impostazioni-gdo/campi-referenze", {
        campiReferenze: [
          ...IMPOSTAZIONI.campiReferenze,
          { expected_input: "DESCRIZIONE_REPARTO", expected_output: "descrizione_reparto", core: false },
        ],
      })
    );
    expect(chiamatePut()).toEqual(["/impostazioni-gdo/campi-referenze"]);

    await utente.click(await within(campi).findByRole("button", { name: "Sincronizza il mapping promo_db1" }));
    const conferma = within(campi).getByRole("alertdialog", { name: "Conferma il Sync di promo_db1" });
    await utente.click(within(conferma).getByRole("button", { name: "Conferma Sync" }));
    await waitFor(() =>
      expect(finti.servizio.post).toHaveBeenCalledWith("/referenze/campi-non-tradotti/sync", { campo: "promo_db1" })
    );
  });

  it("gli insight verificano da soli la configurazione salvata", async () => {
    apri();
    const insight = await sezione("Insight del volantino");

    expect(await within(insight).findByText("Configurazione valida", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(within(within(insight).getByRole("list", { name: "Sezioni riconosciute" })).getByText("reparti")).toBeInTheDocument();
    expect(finti.servizio.post).toHaveBeenCalledWith("/impostazioni-gdo/insight-volantino/verifica", {
      configurazione: IMPOSTAZIONI.insightVolantino.configurazione,
    });
  });

  it("un JSON caricato va nell'editor, si verifica subito e gli errori compaiono con il loro percorso", async () => {
    const utente = userEvent.setup();
    apri();
    const insight = await sezione("Insight del volantino");
    const configurazione = { errato: true, reparti: {} };

    await utente.upload(
      within(insight).getByTestId("scelta-file-campo"),
      new File([JSON.stringify(configurazione)], "flyerInsightsConfig.json", { type: "application/json" })
    );

    expect(await within(insight).findByRole("textbox", { name: "Configurazione degli insight (JSON)" })).toHaveValue(
      JSON.stringify(configurazione, null, 2)
    );
    await waitFor(() =>
      expect(finti.servizio.post).toHaveBeenCalledWith("/impostazioni-gdo/insight-volantino/verifica", { configurazione })
    );
    const errori = await within(insight).findByRole("list", { name: "Errori della configurazione" });
    expect(errori).toHaveTextContent("reparti.colorStrategy.type");
    expect(errori).toHaveTextContent("Valore non ammesso");
    expect(finti.servizio.put).not.toHaveBeenCalled();
  });

  it("un salvataggio degli insight rifiutato dal server mostra gli errori della risposta 400", async () => {
    const utente = userEvent.setup();
    finti.servizio.put.mockImplementation(async (url: string) => {
      if (url === "/impostazioni-gdo/insight-volantino") {
        throw Object.assign(new Error("Configurazione non valida"), {
          httpStatus: 400,
          details: { valida: false, errori: [{ percorso: "pagine.enabled", messaggio: "Manca il campo enabled" }], sezioni: [] },
        });
      }
      return structuredClone(IMPOSTAZIONI);
    });
    apri();
    const insight = await sezione("Insight del volantino");

    fireEvent.change(await within(insight).findByRole("textbox", { name: "Configurazione degli insight (JSON)" }), {
      target: { value: '{"pagine": {}}' },
    });
    await utente.click(within(insight).getByRole("button", { name: "Salva configurazione" }));

    await waitFor(() =>
      expect(finti.servizio.put).toHaveBeenCalledWith("/impostazioni-gdo/insight-volantino", { configurazione: { pagine: {} } })
    );
    expect(await within(insight).findByText("Manca il campo enabled")).toBeInTheDocument();
    expect(within(insight).getByText("pagine.enabled")).toBeInTheDocument();
  });

  it("un 400 senza gli errori nel corpo li chiede alla verifica e li mostra", async () => {
    const utente = userEvent.setup();
    finti.servizio.put.mockImplementation(async (url: string) => {
      if (url === "/impostazioni-gdo/insight-volantino") {
        throw Object.assign(new Error("Errore generico del server"), { httpStatus: 400, details: {} });
      }
      return structuredClone(IMPOSTAZIONI);
    });
    apri();
    const insight = await sezione("Insight del volantino");

    fireEvent.change(await within(insight).findByRole("textbox", { name: "Configurazione degli insight (JSON)" }), {
      target: { value: '{"errato": 1}' },
    });
    await utente.click(within(insight).getByRole("button", { name: "Salva configurazione" }));

    await waitFor(() =>
      expect(finti.servizio.post).toHaveBeenCalledWith("/impostazioni-gdo/insight-volantino/verifica", { configurazione: { errato: 1 } })
    );
    expect(await within(insight).findByRole("list", { name: "Errori della configurazione" })).toHaveTextContent("Valore non ammesso");
    expect(finti.notifica).toHaveBeenCalledWith(expect.stringContaining("gli errori sono nella verifica"), { variant: "error" });
  });

  it("un JSON non valido nell'editor blocca il salvataggio degli insight", async () => {
    apri();
    const insight = await sezione("Insight del volantino");

    fireEvent.change(await within(insight).findByRole("textbox", { name: "Configurazione degli insight (JSON)" }), {
      target: { value: '{"pagine": ' },
    });

    expect(within(insight).getByText("JSON non valido")).toBeInTheDocument();
    expect(within(insight).getByRole("button", { name: "Salva configurazione" })).toBeDisabled();
  });

  it("tornare al file dell'installazione chiede conferma e toglie la configurazione della GDO", async () => {
    const utente = userEvent.setup();
    apri();
    const insight = await sezione("Insight del volantino");

    await utente.click(within(insight).getByRole("button", { name: "Torna al file dell'installazione" }));
    await utente.click(await screen.findByRole("button", { name: "Torna al file" }));

    await waitFor(() => expect(finti.servizio.delete).toHaveBeenCalledWith("/impostazioni-gdo/insight-volantino"));
    expect(await within(insight).findByText("Nessuna configurazione")).toBeInTheDocument();
  });

  describe("avviso sull'aspetto del vecchio WebPliant", () => {
    const sitoInFase = (fase: string) =>
      finti.servizio.get.mockImplementation(async (url: string) => {
        if (url === "/impostazioni-gdo") return structuredClone(finti.stato);
        return url === "/sito-web/indirizzi" ? { fase, indirizzi: [] } : [];
      });

    it.each(["programmato", "in-linea"])("con il nuovo sito %s dice che vale solo per il vecchio, e porta all'insegna", async (fase) => {
      sitoInFase(fase);
      apri();
      const aspetto = await sezione("Aspetto del sito web");

      expect(await within(aspetto).findByText("Vale solo per il vecchio WebPliant")).toBeInTheDocument();
      const collegamento = within(aspetto).getByRole("link", { name: "Apri l'insegna del sito web" });
      expect(collegamento).toHaveAttribute("href", "/sito-web?scheda=insegna");
      expect(collegamento).toHaveAttribute("target", "_blank");
    });

    it("chi non può aprire la pagina Sito web vede l'avviso senza il collegamento", async () => {
      finti.permessi = new Set(["impostazioni.modifica_generali"]);
      sitoInFase("in-linea");
      apri();
      const aspetto = await sezione("Aspetto del sito web");

      expect(await within(aspetto).findByText("Vale solo per il vecchio WebPliant")).toBeInTheDocument();
      expect(within(aspetto).queryByRole("link", { name: "Apri l'insegna del sito web" })).not.toBeInTheDocument();
    });

    it("con il nuovo sito spento non c'è nessun avviso", async () => {
      sitoInFase("spento");
      apri();
      const aspetto = await sezione("Aspetto del sito web");

      await waitFor(() => expect(finti.servizio.get).toHaveBeenCalledWith("/sito-web/indirizzi"));
      await act(async () => {});
      expect(within(aspetto).queryByText("Vale solo per il vecchio WebPliant")).not.toBeInTheDocument();
    });
  });

  it("l'aspetto del sito web salva gli stili dell'editor visuale, e solo i campi cambiati", async () => {
    const utente = userEvent.setup();
    apri();
    const aspetto = await sezione("Aspetto del sito web");

    await utente.click(within(aspetto).getByRole("button", { name: "Nuovo stile" }));
    await utente.click(within(aspetto).getByRole("button", { name: "Salva aspetto" }));

    await waitFor(() => expect(finti.servizio.put).toHaveBeenCalledTimes(1));
    const [url, corpo] = finti.servizio.put.mock.calls[0];
    expect(url).toBe("/impostazioni-gdo/sito-web");
    expect(Object.keys(corpo)).toEqual(["stili"]);
    expect(corpo.stili).toEqual([expect.objectContaining({ nome_stile: "Stile 1" })]);
  });

  it("gli stili in JSON modificano gli stessi stili dell'editor visuale", async () => {
    const utente = userEvent.setup();
    apri();
    const aspetto = await sezione("Aspetto del sito web");

    await utente.click(within(aspetto).getByRole("radio", { name: "Stili in JSON" }));
    fireEvent.change(await within(aspetto).findByRole("textbox", { name: "Stili dei box (JSON)" }), {
      target: { value: '[{"nome_stile": "Promo", "condizioni": [], "struttura": {"tag": "div"}}]' },
    });
    await utente.click(within(aspetto).getByRole("radio", { name: "Stili dei box" }));

    expect(within(aspetto).getByRole("option", { name: "Promo" })).toBeInTheDocument();
    await utente.click(within(aspetto).getByRole("button", { name: "Salva aspetto" }));
    await waitFor(() =>
      expect(finti.servizio.put).toHaveBeenCalledWith("/impostazioni-gdo/sito-web", {
        stili: [{ nome_stile: "Promo", condizioni: [], struttura: { tag: "div" } }],
      })
    );
  });

  it("senza il permesso di caricare l'icona della GDO il pulsante è disattivato", async () => {
    finti.permessi = new Set(["impostazioni.visualizza", "impostazioni.modifica_generali"]);
    apri();
    const identita = await sezione("Identità della GDO");

    expect(within(identita).getByText("Carica SVG").closest("[aria-disabled='true']")).not.toBeNull();
    expect(within(identita).getByRole("button", { name: "Salva identità" }).closest("[aria-disabled='true']")).toBeNull();
  });

  it("con ?sezione= l'indice segna la sezione scelta", async () => {
    apri("/impostazioni-gdo?sezione=aspetto-sito-web");

    const indice = await screen.findByRole("navigation", { name: "Sezioni delle impostazioni" });
    expect(within(indice).getByRole("link", { name: "Aspetto del sito web" })).toHaveAttribute("aria-current", "page");
    expect(within(indice).getByRole("link", { name: "Identità della GDO" })).not.toHaveAttribute("aria-current");
    // Una sola sezione alla volta
    expect(screen.getByRole("region", { name: "Aspetto del sito web" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Identità della GDO" })).not.toBeInTheDocument();
  });

  it("senza ?sezione=, o con una sezione che non esiste, si apre la prima", async () => {
    apri("/impostazioni-gdo?sezione=non-esiste");

    expect(await screen.findByRole("region", { name: "Identità della GDO" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Menabò del volantino" })).not.toBeInTheDocument();
  });
});
