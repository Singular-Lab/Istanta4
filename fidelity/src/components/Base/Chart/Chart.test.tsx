// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, render, waitFor } from "@testing-library/react";
import type { ChartData, ChartOptions } from "chart.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Il grafico segue il tema senza ricaricare la pagina: al cambio rilegge i colori predefiniti e si
// aggiorna; quando la pagina lo toglie si distrugge, cosi' Chart.js si stacca dal canvas.

interface GraficoFinto {
  configurazione: { type: string; data: unknown; options: unknown };
  data: unknown;
  options: unknown;
  update: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}

const finti = vi.hoisted(() => ({
  applicaDefaultChart: vi.fn(),
  grafici: [] as GraficoFinto[],
}));

vi.mock("@/utils/chartTheme", () => ({ applicaDefaultChart: finti.applicaDefaultChart }));
vi.mock("chart.js/auto", () => ({
  default: class {
    configurazione: GraficoFinto["configurazione"];
    data: unknown;
    options: unknown;
    update = vi.fn();
    destroy = vi.fn();
    constructor(_contesto: unknown, configurazione: GraficoFinto["configurazione"]) {
      this.configurazione = configurazione;
      this.data = configurazione.data;
      this.options = configurazione.options;
      finti.grafici.push(this);
    }
  },
}));

import Chart, { type ChartElement } from ".";

const DATI: ChartData = { labels: ["Lun", "Mar"], datasets: [{ label: "Richieste", data: [3, 5] }] };
const OPZIONI: ChartOptions = { responsive: true };

beforeEach(() => {
  // jsdom non disegna: basta un contesto qualsiasi perche' il grafico nasca
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as CanvasRenderingContext2D);
});

afterEach(() => {
  document.documentElement.classList.remove("dark");
  finti.grafici.length = 0;
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("Chart", () => {
  it("crea il grafico con tipo, dati e opzioni e lo passa con il canvas a getRef", () => {
    const getRef = vi.fn();
    render(<Chart type="bar" data={DATI} options={OPZIONI} getRef={getRef} />);

    expect(finti.grafici).toHaveLength(1);
    expect(finti.grafici[0].configurazione).toEqual({ type: "bar", data: DATI, options: OPZIONI });
    expect(finti.applicaDefaultChart).toHaveBeenCalledTimes(1);
    expect(getRef).toHaveBeenCalledTimes(1);
    const canvas = getRef.mock.calls[0][0] as ChartElement;
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(canvas.instance).toBe(finti.grafici[0]);
  });

  it("al cambio di tema rilegge i colori predefiniti e aggiorna il grafico, senza ricrearlo", async () => {
    render(<Chart type="line" data={DATI} options={OPZIONI} />);
    const grafico = finti.grafici[0];
    finti.applicaDefaultChart.mockClear();
    expect(grafico.update).not.toHaveBeenCalled();

    act(() => document.documentElement.classList.add("dark"));
    await waitFor(() => expect(grafico.update).toHaveBeenCalledTimes(1));
    expect(finti.applicaDefaultChart).toHaveBeenCalledTimes(1);
    // Le opzioni si riapplicano: Chart.js le risolve di nuovo all'update
    expect(grafico.options).toBe(OPZIONI);

    act(() => document.documentElement.classList.remove("dark"));
    await waitFor(() => expect(grafico.update).toHaveBeenCalledTimes(2));
    expect(finti.applicaDefaultChart).toHaveBeenCalledTimes(2);
    expect(finti.grafici).toHaveLength(1);
  });

  it("con dati e opzioni nuovi aggiorna il grafico esistente", () => {
    const { rerender } = render(<Chart type="bar" data={DATI} options={OPZIONI} />);
    const grafico = finti.grafici[0];
    const nuoviDati: ChartData = { labels: ["Mer"], datasets: [{ label: "Richieste", data: [8] }] };
    const nuoveOpzioni: ChartOptions = { responsive: false };

    rerender(<Chart type="bar" data={nuoviDati} options={nuoveOpzioni} />);

    expect(grafico.update).toHaveBeenCalledTimes(1);
    expect(grafico.data).toBe(nuoviDati);
    expect(grafico.options).toBe(nuoveOpzioni);
    expect(finti.grafici).toHaveLength(1);
  });

  it("distrugge il grafico quando la pagina lo toglie", () => {
    const { unmount } = render(<Chart type="bar" data={DATI} options={OPZIONI} />);
    const grafico = finti.grafici[0];
    expect(grafico.destroy).not.toHaveBeenCalled();

    unmount();

    expect(grafico.destroy).toHaveBeenCalledTimes(1);
  });

  it("dopo la distruzione un cambio di tema non tocca piu' il grafico", async () => {
    const { unmount } = render(<Chart type="bar" data={DATI} options={OPZIONI} />);
    const grafico = finti.grafici[0];
    unmount();

    await act(async () => {
      document.documentElement.classList.add("dark");
    });

    expect(grafico.update).not.toHaveBeenCalled();
  });
});
