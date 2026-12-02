// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { ApiStatistics } from "../types";
import { createDailyChartData, serieVuota } from "./chartHelpers";
import { descriviChiamante, variazioneSettimanale } from "./statistiche";

const conCrescita = (crescita: number, precedente: number) =>
  ({ crescita_settimanale_percentuale: crescita, richieste_settimana_precedente: precedente }) as ApiStatistics;

describe("variazioneSettimanale", () => {
  it("non c'è senza richieste nei 7 giorni precedenti, anche se il server manda 0%", () => {
    expect(variazioneSettimanale(conCrescita(0, 0))).toBeUndefined();
    expect(variazioneSettimanale({ crescita_settimanale_percentuale: 0 } as ApiStatistics)).toBeUndefined();
  });

  it("indica il segno e la direzione rispetto ai 7 giorni prima", () => {
    expect(variazioneSettimanale(conCrescita(12.4, 310))).toEqual({ valore: "+12,4% rispetto ai 7 giorni prima", direzione: "su" });
    expect(variazioneSettimanale(conCrescita(-5, 40))).toEqual({ valore: "-5,0% rispetto ai 7 giorni prima", direzione: "giu" });
    expect(variazioneSettimanale(conCrescita(0, 40))?.direzione).toBe("stabile");
  });
});

describe("descriviChiamante", () => {
  it("abbrevia l'identificativo della GDO e conserva il valore intero", () => {
    expect(descriviChiamante("gdo:02f364ef-f0e2-40c8-a8af-8b4a614a5477")).toEqual({
      tipo: "GDO",
      codice: "02f364ef",
      completo: "gdo:02f364ef-f0e2-40c8-a8af-8b4a614a5477",
    });
  });

  it("lascia com'è un ruolo senza identificativo e ignora i valori vuoti", () => {
    expect(descriviChiamante("Sconosciuto")).toEqual({ tipo: "Sconosciuto", completo: "Sconosciuto" });
    expect(descriviChiamante("  ")).toBeNull();
    expect(descriviChiamante(undefined)).toBeNull();
  });
});

describe("createDailyChartData", () => {
  it("impila riuscite ed errori così che la barra valga il totale del giorno", () => {
    const dati = createDailyChartData([
      { giorno: "2026-11-30", richieste_totali: 12, richieste_riuscite: 10, richieste_fallite: 1 },
    ]);

    expect(dati.labels).toEqual(["2026-11-30"]);
    expect(dati.datasets.map((d) => d.label)).toEqual(["Riuscite", "Con errore"]);
    expect(dati.datasets[0].data).toEqual([11]);
    expect(dati.datasets[1].data).toEqual([1]);
  });

  it("riconosce una serie senza richieste", () => {
    expect(serieVuota([{ giorno: "2026-11-30", richieste_totali: 0, richieste_riuscite: 0, richieste_fallite: 0 }])).toBe(true);
    expect(serieVuota([{ giorno: "2026-11-30", richieste_totali: 1, richieste_riuscite: 1, richieste_fallite: 0 }])).toBe(false);
  });
});
