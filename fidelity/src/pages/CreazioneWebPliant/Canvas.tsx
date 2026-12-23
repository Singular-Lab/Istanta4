import { useKeyframeEvents } from "@/context/KeyframeEventContext";
import useAutoScroll from "@/hooks/useAutoScroll";
import dayjs from "dayjs";
import { useEffect, useRef } from "react";
import type { PageLayoutItem } from "../../../lib/types";
import Dropzone from "./Dropzone";

interface CanvasProps {
  elementi: PageLayoutItem[];
  scala: number;
  onDeseleziona: () => void;
}

/** La pagina in modifica, al centro dell'editor. */
function Canvas({ elementi, scala, onDeseleziona }: CanvasProps) {
  const area = useRef<HTMLDivElement>(null);
  const { selectedDate, setSelectedDate } = useKeyframeEvents();
  useAutoScroll(area);

  // I blocchi ibridi si vedono solo in una data: se ce ne sono si parte da oggi
  const haIbridi = elementi.some((elemento) => elemento.is_hybrid);
  useEffect(() => {
    if (haIbridi && !selectedDate) setSelectedDate(dayjs().startOf("day"));
  }, [haIbridi, selectedDate, setSelectedDate]);

  return (
    <main ref={area} aria-label="Pagina in modifica" onClick={onDeseleziona} className="min-w-0 flex-1 overflow-auto px-6 pb-10 pt-10">
      <div
        className="sempre-chiaro mx-auto w-full max-w-7xl border border-slate-200 bg-white"
        // Ingrandita, la pagina cresce verso destra: dal centro il lato sinistro non sarebbe raggiungibile
        style={{ transform: `scale(${scala})`, transformOrigin: scala > 1 ? "top left" : "top center" }}
      >
        <Dropzone tipo="pagina" idContenitore="" elementi={elementi} />
      </div>
    </main>
  );
}

export default Canvas;
