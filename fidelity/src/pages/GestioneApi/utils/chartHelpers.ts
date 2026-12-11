import { creaColoriGrafici, type ColoriGrafici } from "@/utils/chartTheme";
import { formatNumero } from "@/utils/format";
import type { ChartData, ChartOptions, TooltipItem } from "chart.js";
import type { GiornoApi } from "../types";

const dataDelGiorno = (giorno: string) => {
  const [anno, mese, numero] = giorno.split("-").map(Number);
  return new Date(anno, mese - 1, numero);
};

const ETICHETTA_ASSE = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short" });
const ETICHETTA_TOOLTIP = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long" });

/** "30 nov" sull'asse, "lunedì 30 novembre" nel suggerimento. */
export const etichettaGiorno = (giorno: string, estesa = false) =>
  (estesa ? ETICHETTA_TOOLTIP : ETICHETTA_ASSE).format(dataDelGiorno(giorno));

/** True se nei giorni della serie non è arrivata nessuna richiesta. */
export const serieVuota = (giorni: GiornoApi[]) => giorni.every((g) => g.richieste_totali === 0);

/**
 * Barre impilate per giorno: le richieste senza errore nel colore del tema,
 * quelle con errore (codice 400 o più) in rosso. L'altezza è il totale del giorno.
 * `colori` viene da useColoriGrafici: cambiando tema il grafico si ricalcola.
 */
export function createDailyChartData(giorni: GiornoApi[], colori: ColoriGrafici = creaColoriGrafici()): ChartData<"bar"> {
  const { coloreSemantico, paletteColore } = colori;
  return {
    labels: giorni.map((g) => g.giorno),
    datasets: [
      {
        label: "Riuscite",
        data: giorni.map((g) => g.richieste_totali - g.richieste_fallite),
        backgroundColor: paletteColore(0, 0.8),
        hoverBackgroundColor: paletteColore(0),
        borderRadius: 2,
        maxBarThickness: 18,
        stack: "richieste",
      },
      {
        label: "Con errore",
        data: giorni.map((g) => g.richieste_fallite),
        backgroundColor: coloreSemantico("negativo", 0.75),
        hoverBackgroundColor: coloreSemantico("negativo"),
        borderRadius: 2,
        maxBarThickness: 18,
        stack: "richieste",
      },
    ],
  };
}

/** Opzioni del grafico giornaliero, con i colori di `colori` (da useColoriGrafici, come per i dati). */
export function createDailyChartOptions(colori: ColoriGrafici = creaColoriGrafici()): ChartOptions<"bar"> {
  return colori.opzioniBase("bar", {
    plugins: {
      legend: { display: false },
      tooltip: {
        mode: "index",
        intersect: false,
        callbacks: {
          title: (voci: TooltipItem<"bar">[]) => (voci[0] ? etichettaGiorno(String(voci[0].label), true) : ""),
          label: (voce: TooltipItem<"bar">) => `${voce.dataset.label}: ${formatNumero(Number(voce.raw))}`,
          footer: (voci: TooltipItem<"bar">[]) =>
            `Totale: ${formatNumero(voci.reduce((somma, voce) => somma + Number(voce.raw), 0))}`,
        },
      },
    },
    scales: {
      x: {
        stacked: true,
        grid: { display: false },
        ticks: {
          autoSkip: true,
          maxTicksLimit: 10,
          maxRotation: 0,
          callback(valore) {
            return etichettaGiorno(String(this.getLabelForValue(Number(valore))));
          },
        },
      },
      y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
    },
  });
}
