// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiStatistics, GiornoApi } from "../../GestioneApi/types";

const finti = vi.hoisted(() => ({
  statistiche: {} as Record<string, unknown>,
  grafico: vi.fn(),
}));

vi.mock("@/components/SessionChecker", () => ({ default: <T,>(Componente: T) => Componente }));
vi.mock("@/components/Base/Chart", () => ({
  default: (props: { data: unknown }) => {
    finti.grafico(props.data);
    return <canvas data-testid="grafico" />;
  },
}));
vi.mock("../../GestioneApi/components/statistics/ExportButton", () => ({ default: () => null }));
vi.mock("../../GestioneApi/hooks/useStatistics", () => ({ useStatistics: () => finti.statistiche }));

import StatistichePage from ".";

const periodo = (richieste_totali: number, richieste_fallite = 0) => ({
  richieste_totali,
  richieste_riuscite: richieste_totali - richieste_fallite,
  richieste_fallite,
  tempo_medio_ms: 20,
});

const giorni = (valori: number[]): GiornoApi[] =>
  valori.map((richieste_totali, indice) => ({
    giorno: `2026-11-${String(indice + 3).padStart(2, "0")}`,
    richieste_totali,
    richieste_riuscite: richieste_totali,
    richieste_fallite: 0,
  }));

const statistiche = (override: Partial<ApiStatistics> = {}): ApiStatistics => ({
  totale_richieste: 53,
  richieste_riuscite: 52,
  richieste_fallite: 1,
  tempo_medio_risposta_ms: 27,
  richieste_oggi: 0,
  crescita_settimanale_percentuale: 0,
  richieste_settimana_precedente: 0,
  richieste_per_giorno: giorni(Array(30).fill(0)),
  endpoint_piu_utilizzati: [
    { endpoint: "/api/v1/q/storia_referenza", dato: "storia_referenza", richieste: 33, tempo_medio_ms: 24 },
    { endpoint: "/api/v1/q/sintesi_volantino", dato: "sintesi_volantino", richieste: 11, tempo_medio_ms: 20 },
  ],
  attivita_recente: [
    {
      orario: "12:01", data: "30/11/2026", endpoint: "/api/v1/q/storia_referenza", dato: "storia_referenza", metodo: "get",
      stato: "success", codice_risposta: 200, tempo_risposta_ms: 15, ip_richiedente: "10.0.0.1",
      ruolo_utente: "gdo:02f364ef-f0e2-40c8-a8af-8b4a614a5477", gdo: "Conad Centro Nord", errore: null, stack_trace: null,
    },
    {
      orario: "11:50", data: "30/11/2026", endpoint: "/api/v1/q/sintesi_volantino", dato: "sintesi_volantino", metodo: "POST",
      stato: "error", codice_risposta: 401, tempo_risposta_ms: 120, ip_richiedente: "10.0.0.1",
      ruolo_utente: "gdo:sconosciuta", gdo: null, errore: "CHIAVE_MANCANTE", stack_trace: null,
    },
  ],
  statistiche_per_endpoint: [],
  statistiche_per_ruolo: [],
  statistiche_temporali: { ultimo_giorno: periodo(0), ultima_settimana: periodo(11), ultimo_mese: periodo(11, 1) },
  dispositivi: {
    sistemi_operativi: [
      { os: "Linux", totale_richieste: 11, richieste_riuscite: 11, richieste_fallite: 0, tempo_medio_ms: 20 },
      { os: "Windows", totale_richieste: 35, richieste_riuscite: 34, richieste_fallite: 1, tempo_medio_ms: 32 },
    ],
  },
  ...override,
} as ApiStatistics);

const apri = (dati: ApiStatistics) => {
  finti.statistiche = { stats: dati, statsLoading: false, statsError: null, refetchStats: vi.fn() };
  return render(<StatistichePage />);
};

const card = (etichetta: string) => screen.getByText(etichetta, { selector: "dt" }).closest("dl") as HTMLElement;

describe("Statistiche API", () => {
  beforeEach(() => finti.grafico.mockReset());

  it("senza richieste nei 7 giorni precedenti non mostra una variazione settimanale", () => {
    apri(statistiche());

    expect(screen.queryByText(/rispetto ai 7 giorni prima/)).not.toBeInTheDocument();
    expect(within(card("Richieste")).getByText("11 negli ultimi 7 giorni")).toBeInTheDocument();
  });

  it("con un confronto mostra la variazione rispetto ai 7 giorni prima", () => {
    apri(statistiche({ richieste_settimana_precedente: 310, crescita_settimanale_percentuale: 12.4 }));

    expect(within(card("Richieste")).getByText("+12,4% rispetto ai 7 giorni prima")).toBeInTheDocument();
  });

  it("gli indicatori non hanno icone e il tasso dice su quante richieste", () => {
    apri(statistiche());

    expect(within(card("Tasso di successo")).getByText("52 su 53 riuscite")).toBeInTheDocument();
    expect(screen.queryByText("Endpoint leader")).not.toBeInTheDocument();
    for (const etichetta of ["Richieste", "Tasso di successo", "Errori", "Tempo medio"]) {
      expect(card(etichetta).parentElement?.querySelector("div[aria-hidden='true']")).toBeNull();
    }
  });

  it("la classifica mostra i dati della GDO chiamati, senza il percorso", () => {
    apri(statistiche());

    const sezione = screen.getByRole("heading", { name: "Dati più chiamati" }).closest("section") as HTMLElement;
    expect(within(sezione).getByText("storia_referenza")).toBeInTheDocument();
    expect(within(sezione).getByText("sintesi_volantino")).toBeInTheDocument();
    expect(within(sezione).queryByText(/\/api\//)).not.toBeInTheDocument();
  });

  it("i sistemi operativi sono in ordine di richieste, con l'errore evidenziato solo sotto il 95%", () => {
    apri(statistiche());

    const sezione = screen.getByRole("heading", { name: "Sistemi operativi" }).closest("section") as HTMLElement;
    const righe = within(sezione).getAllByRole("listitem");
    expect(righe[0]).toHaveTextContent("Windows");
    expect(righe[1]).toHaveTextContent("Linux");
    expect(within(righe[1]).getByText("100,0% riuscite")).not.toHaveClass("text-danger");
  });

  it("senza richieste negli ultimi 30 giorni non disegna il grafico", () => {
    apri(statistiche());

    expect(screen.getByText("Nessuna richiesta negli ultimi 30 giorni")).toBeInTheDocument();
    expect(screen.queryByTestId("grafico")).not.toBeInTheDocument();
  });

  it("con richieste disegna una barra per giorno", () => {
    const serie = giorni([...Array(29).fill(0), 7]);
    apri(statistiche({ richieste_per_giorno: serie }));

    expect(screen.getByTestId("grafico")).toBeInTheDocument();
    const dati = finti.grafico.mock.calls.at(-1)?.[0] as { labels: string[] };
    expect(dati.labels).toHaveLength(30);
  });

  it("un server senza serie giornaliera mostra solo i totali dei periodi", () => {
    apri(statistiche({ richieste_per_giorno: undefined }));

    expect(screen.queryByText("Nessuna richiesta negli ultimi 30 giorni")).not.toBeInTheDocument();
    expect(screen.queryByTestId("grafico")).not.toBeInTheDocument();
    expect(screen.getByText("Ultimi 30 giorni")).toBeInTheDocument();
  });

  it("l'attività recente conta gli errori e mostra per ogni richiesta il dato e la GDO", () => {
    apri(statistiche());

    const sezione = screen.getByRole("heading", { name: "Attività recente" }).closest("section") as HTMLElement;
    expect(within(sezione).getByText("1 con errore")).toBeInTheDocument();
    const [, prima, seconda] = within(sezione).getAllByRole("row");
    expect(within(prima).getByText("storia_referenza")).toBeInTheDocument();
    expect(within(prima).getByText("Conad Centro Nord")).toBeInTheDocument();
    expect(within(prima).getByText("GET")).toBeInTheDocument();
    expect(within(seconda).getByText("sintesi_volantino")).toBeInTheDocument();
    expect(within(seconda).getByText("Chiave non riconosciuta")).toBeInTheDocument();
    expect(within(sezione).queryByText(/02f364ef/)).not.toBeInTheDocument();
  });
});
