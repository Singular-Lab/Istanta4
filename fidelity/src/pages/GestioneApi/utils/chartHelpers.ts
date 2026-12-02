import { coloreSemantico, opzioniBase } from "@/utils/chartTheme";
import { getColor } from "@/utils/colors";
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
 */
export function createDailyChartData(giorni: GiornoApi[]): ChartData<"bar"> {
  return {
    labels: giorni.map((g) => g.giorno),
    datasets: [
      {
        label: "Riuscite",
        data: giorni.map((g) => g.richieste_totali - g.richieste_fallite),
        backgroundColor: getColor("theme.1", 0.8),
        hoverBackgroundColor: getColor("theme.1"),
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

/** Opzioni del grafico giornaliero. Va chiamata al render: il tema dei grafici legge i colori correnti. */
export function createDailyChartOptions(): ChartOptions<"bar"> {
  return opzioniBase("bar", {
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
