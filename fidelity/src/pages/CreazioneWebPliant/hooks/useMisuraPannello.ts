import { useCallback, useEffect, useState, type KeyboardEvent, type MouseEvent } from "react";

interface OpzioniMisura {
  /** Chiave in localStorage: la misura resta fra una visita e l'altra. */
  chiave: string;
  predefinita: number;
  minima: number;
  massima: number;
  /** x: la maniglia è sul lato sinistro e regola la larghezza; y: è in alto e regola l'altezza. */
  asse: "x" | "y";
}

const PASSO_TASTIERA = 20;

/** Larghezza o altezza di un pannello, regolabile trascinando la sua maniglia o con le frecce. */
export function useMisuraPannello({ chiave, predefinita, minima, massima, asse }: OpzioniMisura) {
  const limita = useCallback((valore: number) => Math.min(massima, Math.max(minima, valore)), [minima, massima]);
  const [misura, setMisura] = useState(() => limita(Number(localStorage.getItem(chiave)) || predefinita));
  const [partenza, setPartenza] = useState<{ puntatore: number; misura: number } | null>(null);

  useEffect(() => {
    if (!partenza) return;
    const muovi = (evento: globalThis.MouseEvent) => {
      evento.preventDefault();
      const puntatore = asse === "x" ? evento.clientX : evento.clientY;
      setMisura(limita(partenza.misura + partenza.puntatore - puntatore));
    };
    const lascia = () => setPartenza(null);
    window.addEventListener("mousemove", muovi);
    window.addEventListener("mouseup", lascia);
    return () => {
      window.removeEventListener("mousemove", muovi);
      window.removeEventListener("mouseup", lascia);
    };
  }, [partenza, asse, limita]);

  useEffect(() => {
    if (!partenza) localStorage.setItem(chiave, String(misura));
  }, [partenza, chiave, misura]);

  const onMouseDown = (evento: MouseEvent) =>
    setPartenza({ puntatore: asse === "x" ? evento.clientX : evento.clientY, misura });

  const onKeyDown = (evento: KeyboardEvent) => {
    const [aumenta, riduci] = asse === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    if (evento.key !== aumenta && evento.key !== riduci) return;
    evento.preventDefault();
    setMisura((attuale) => limita(attuale + (evento.key === aumenta ? PASSO_TASTIERA : -PASSO_TASTIERA)));
  };

  return { misura, minima, massima, inCorso: partenza !== null, onMouseDown, onKeyDown };
}
