import { useTemaScuro } from "@/hooks/useTemaScuro";
import { applicaDefaultChart } from "@/utils/chartTheme";
import ChartJs, { ChartConfiguration } from "chart.js/auto";
import { useEffect, useRef } from "react";

export interface ChartElement extends HTMLCanvasElement {
  instance: ChartJs;
}

export interface ChartProps
  extends React.ComponentPropsWithoutRef<"canvas">,
  ChartConfiguration {
  width?: number | "auto";
  height?: number | "auto";
  getRef?: (el: ChartElement | null) => void;
}

const init = (el: ChartElement, configurazione: ChartConfiguration) => {
  const canvas = el.getContext("2d");
  if (canvas) {
    applicaDefaultChart(ChartJs);
    // Attach ChartJs instance
    el.instance = new ChartJs(canvas, configurazione);
  }
};

function Chart({
  type = "line",
  data = {
    datasets: [],
  },
  options = {},
  width = "auto",
  height = "auto",
  getRef = () => { },
  className = "",
  ...computedProps
}: ChartProps) {
  const chartRef = useRef<ChartElement>(null);
  // Il grafico nasce con la configurazione del primo render; le successive arrivano con update()
  const primoRender = useRef({ type, data, options, getRef });
  const appenaCreato = useRef(true);
  const temaScuro = useTemaScuro();
  const style = {
    ...(typeof width === "number" ? { width: `${width}px` } : {}),
    ...(typeof height === "number" ? { height: `${height}px` } : {}),
  };

  useEffect(() => {
    const el = chartRef.current;
    if (!el) return;
    const { getRef: passaRiferimento, ...configurazione } = primoRender.current;
    passaRiferimento(el);
    init(el, configurazione);
    // Senza destroy Chart.js resta agganciato al canvas e ai resize della finestra
    return () => el.instance?.destroy();
  }, []);

  useEffect(() => {
    if (appenaCreato.current) {
      appenaCreato.current = false;
      return;
    }
    const istanza = chartRef.current?.instance;
    if (!istanza) return;
    // Al cambio di tema i colori predefiniti si rileggono dalle variabili CSS e le opzioni si
    // riapplicano: chi le calcola con useColoriGrafici le passa gia' con i colori del tema nuovo
    applicaDefaultChart(ChartJs);
    istanza.data = data;
    istanza.options = options;
    istanza.update();
  }, [data, options, temaScuro]);

  return (
    <div
      style={style}
      className={className}
    >
      <canvas  {...computedProps} ref={chartRef}></canvas>
    </div>
  );
}

export default Chart;
