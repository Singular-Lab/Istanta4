import { useCallback, useEffect, useRef, useState } from "react";
import { twMerge } from "@/utils/twMerge";
import Suggerimento from "../Suggerimento";

interface TestoTroncatoProps {
  testo: string;
  /** Righe visibili prima dei puntini: 1, 2 o 3. */
  righe?: 1 | 2 | 3;
  className?: string;
}

const RIGHE = { 1: "truncate", 2: "line-clamp-2", 3: "line-clamp-3" } as const;

/**
 * Testo che si ferma con i puntini quando non entra: il testo intero compare come suggerimento
 * solo se è davvero tagliato. Il DOM contiene sempre il testo intero, che gli screen reader leggono.
 */
function TestoTroncato({ testo, righe = 1, className }: TestoTroncatoProps) {
  const elemento = useRef<HTMLSpanElement>(null);
  const [tagliato, setTagliato] = useState(false);

  const misura = useCallback(() => {
    const el = elemento.current;
    if (!el) return;
    setTagliato(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
  }, []);

  useEffect(() => {
    misura();
    const el = elemento.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const osservatore = new ResizeObserver(misura);
    osservatore.observe(el);
    return () => osservatore.disconnect();
  }, [misura, testo]);

  return (
    <Suggerimento testo={testo} disattivato={!tagliato}>
      <span ref={elemento} onMouseEnter={misura} className={twMerge("block min-w-0", RIGHE[righe], className)}>
        {testo}
      </span>
    </Suggerimento>
  );
}

export default TestoTroncato;
