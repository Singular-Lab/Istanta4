// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PeriodoCalendario, PromoCalendario } from "../../lib/consultazione/calendarioPromo";
import type { PromoPianificazione } from "../../lib/pianificazione/pianificazione";

// Spec calendario-volantini e pianificazione-promo: le righe della linea del tempo sono le promozioni
// degli anni in vista (uno o due), chieste un anno per volta e unite una volta sola; cambiando anni
// restano le righe di prima finché arrivano le nuove.

const finti = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../../lib/server_call", () => ({ ServerCall: { get: finti.get, put: vi.fn(), post: vi.fn(), delete: vi.fn() } }));

import { useCalendarioPromo, usePianificazionePromo } from "./promoNelTempo";

const nuovoWrapper = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

const anno = (numero: number): PeriodoCalendario => ({ dal: `${numero}-01-01`, al: `${numero}-12-31` });
const ANNI_2026_2027 = [anno(2026), anno(2027)];

const promo = (id: string, dal: string, al: string) => ({ id, nome: id, dal, al }) as PromoCalendario;
const inPianificazione = (id: string, consegna: string | null, dal: string) => ({ id, nome: id, consegna, dal, al: dal }) as PromoPianificazione;

/** L'anno chiesto al server, dai parametri dal e al della richiesta. */
const annoChiesto = (indirizzo: string) => {
  const parametri = new URL(indirizzo, "http://localhost").searchParams;
  return `${parametri.get("dal")}/${parametri.get("al")}`;
};

/** Una risposta che arriva solo quando il test la fa arrivare. */
function inSospeso<T>() {
  let arriva: (valore: T) => void = () => undefined;
  const promessa = new Promise<T>(risolvi => (arriva = risolvi));
  return { promessa, arriva };
}

describe("useCalendarioPromo", () => {
  beforeEach(() => {
    finti.get.mockReset();
  });

  it("chiede un anno per volta e unisce le promozioni in ordine d'inizio, una volta sola anche quando toccano due anni", async () => {
    const PER_ANNO: Record<string, PromoCalendario[]> = {
      "2026-01-01/2026-12-31": [promo("natale", "2026-12-01", "2026-12-24"), promo("capodanno", "2026-12-28", "2027-01-06")],
      "2027-01-01/2027-12-31": [promo("capodanno", "2026-12-28", "2027-01-06"), promo("gennaio", "2027-01-11", "2027-01-24")],
    };
    finti.get.mockImplementation(async (indirizzo: string) => ({ ...anno(Number(annoChiesto(indirizzo).slice(0, 4))), promozioni: PER_ANNO[annoChiesto(indirizzo)] }));

    const { result } = renderHook(() => useCalendarioPromo(ANNI_2026_2027), { wrapper: nuovoWrapper() });

    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(finti.get.mock.calls.map(([indirizzo]) => annoChiesto(indirizzo as string)).sort()).toEqual(["2026-01-01/2026-12-31", "2027-01-01/2027-12-31"]);
    expect(result.current.data?.promozioni.map(voce => voce.id)).toEqual(["natale", "capodanno", "gennaio"]);
    expect(result.current.data).toMatchObject({ dal: "2026-01-01", al: "2027-12-31" });
  });

  it("entrando in un anno nuovo tiene le righe di prima finché arriva, poi aggiunge le sue in fondo", async () => {
    const del2027 = inSospeso<unknown>();
    finti.get.mockImplementation((indirizzo: string) =>
      annoChiesto(indirizzo).startsWith("2026") ? Promise.resolve({ ...anno(2026), promozioni: [promo("natale", "2026-12-01", "2026-12-24")] }) : del2027.promessa
    );
    const { result, rerender } = renderHook(({ anni }) => useCalendarioPromo(anni), { wrapper: nuovoWrapper(), initialProps: { anni: [anno(2026)] } });
    await waitFor(() => expect(result.current.data?.promozioni.map(voce => voce.id)).toEqual(["natale"]));

    rerender({ anni: ANNI_2026_2027 });
    expect(result.current.isPending).toBe(false);
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.promozioni.map(voce => voce.id)).toEqual(["natale"]);

    del2027.arriva({ ...anno(2027), promozioni: [promo("gennaio", "2027-01-11", "2027-01-24")] });
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data?.promozioni.map(voce => voce.id)).toEqual(["natale", "gennaio"]);
  });

  it("dopo un salto a un anno mai chiesto mostra le righe di prima, non il caricamento, finché arriva il nuovo", async () => {
    const del2028 = inSospeso<unknown>();
    finti.get.mockImplementation((indirizzo: string) =>
      annoChiesto(indirizzo).startsWith("2027") ? Promise.resolve({ ...anno(2027), promozioni: [promo("pasqua", "2027-03-01", "2027-04-30")] }) : del2028.promessa
    );
    const { result, rerender } = renderHook(({ anni }) => useCalendarioPromo(anni), { wrapper: nuovoWrapper(), initialProps: { anni: [anno(2027)] } });
    await waitFor(() => expect(result.current.data?.promozioni.map(voce => voce.id)).toEqual(["pasqua"]));

    rerender({ anni: [anno(2028)] });
    expect(result.current.isPending).toBe(false);
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.promozioni.map(voce => voce.id)).toEqual(["pasqua"]);

    del2028.arriva({ ...anno(2028), promozioni: [promo("carnevale", "2028-02-01", "2028-02-14")] });
    await waitFor(() => expect(result.current.data?.promozioni.map(voce => voce.id)).toEqual(["carnevale"]));
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it("se un anno non arriva lo dice, con l'errore del servizio", async () => {
    finti.get.mockImplementation((indirizzo: string) =>
      annoChiesto(indirizzo).startsWith("2026") ? Promise.resolve({ ...anno(2026), promozioni: [] }) : Promise.reject(new Error("Servizio non raggiungibile"))
    );
    const { result } = renderHook(() => useCalendarioPromo(ANNI_2026_2027), { wrapper: nuovoWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe("Servizio non raggiungibile");
    expect(result.current.isPending).toBe(false);
  });
});

describe("usePianificazionePromo", () => {
  beforeEach(() => {
    finti.get.mockReset();
  });

  it("unisce due anni nell'ordine del server: dalla consegna più vicina, senza consegna in fondo, poi per inizio", async () => {
    const PER_ANNO: Record<string, PromoPianificazione[]> = {
      "2026-01-01/2026-12-31": [inPianificazione("natale", "2026-11-10", "2026-12-01"), inPianificazione("senza-2026", null, "2026-12-15")],
      "2027-01-01/2027-12-31": [
        inPianificazione("gennaio", "2026-12-05", "2027-01-11"),
        inPianificazione("febbraio-b", "2027-01-10", "2027-02-08"),
        inPianificazione("febbraio-a", "2027-01-10", "2027-02-01"),
        inPianificazione("senza-2027", null, "2027-01-04"),
      ],
    };
    finti.get.mockImplementation(async (indirizzo: string) => ({ ...anno(Number(annoChiesto(indirizzo).slice(0, 4))), promozioni: PER_ANNO[annoChiesto(indirizzo)] }));

    const { result } = renderHook(() => usePianificazionePromo(ANNI_2026_2027), { wrapper: nuovoWrapper() });

    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data?.promozioni.map(voce => voce.id)).toEqual(["natale", "gennaio", "febbraio-a", "febbraio-b", "senza-2026", "senza-2027"]);
  });
});
