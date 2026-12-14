import IconButton from "@/components/Base/IconButton";
import { useEffect, useRef, type ReactNode } from "react";

interface PannelloLateraleProps {
  id: string;
  /** Il titolo del dettaglio: il nome della promozione o il giorno. */
  titolo: string;
  sottotitolo?: ReactNode;
  /** Cambia a ogni nuova apertura (per esempio l'id della promozione): il fuoco torna sul titolo. */
  chiave: string;
  onChiudi: () => void;
  children: ReactNode;
}

/**
 * Il dettaglio a lato della linea del tempo, senza lasciare la pagina: si apre col fuoco sul titolo,
 * si chiude con la X o con Esc e il fuoco torna dove era prima.
 */
export function PannelloLaterale({ id, titolo, sottotitolo, chiave, onChiudi, children }: PannelloLateraleProps) {
  const intestazione = useRef<HTMLHeadingElement | null>(null);
  const prima = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!prima.current && document.activeElement instanceof HTMLElement) prima.current = document.activeElement;
    intestazione.current?.focus({ preventScroll: true });
  }, [chiave]);

  useEffect(
    () => () => {
      // Alla chiusura il fuoco torna a chi l'aveva, se c'è ancora
      const elemento = prima.current;
      if (elemento && document.contains(elemento)) elemento.focus({ preventScroll: true });
    },
    []
  );

  return (
    <aside
      id={id}
      aria-label={`Dettaglio: ${titolo}`}
      onKeyDown={evento => {
        if (evento.key === "Escape" && !evento.defaultPrevented) {
          evento.preventDefault();
          onChiudi();
        }
      }}
      className="flex max-h-[calc(70vh+2px)] w-full flex-none flex-col overflow-hidden rounded-control border border-slate-200 bg-white lg:w-96"
    >
      <div className="flex items-start gap-2 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 ref={intestazione} tabIndex={-1} className="truncate text-base font-semibold text-slate-800 outline-none" title={titolo}>
            {titolo}
          </h2>
          {sottotitolo && <div className="mt-1 text-xs text-slate-500">{sottotitolo}</div>}
        </div>
        <IconButton icona="X" etichetta="Chiudi il dettaglio" misura="sm" variante="ghost" onClick={onChiudi} />
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">{children}</div>
    </aside>
  );
}

export default PannelloLaterale;
