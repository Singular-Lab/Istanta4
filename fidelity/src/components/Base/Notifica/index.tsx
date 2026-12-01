import { isValidElement, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { twMerge } from "@/utils/twMerge";
import Button from "../Button";
import IconButton from "../IconButton";
import Lucide from "../Lucide";

export type TonoNotifica = "success" | "error" | "warning" | "info";

/** Contenuto strutturato di una notifica: titolo breve, dettaglio facoltativo, al massimo un'azione. */
export interface ContenutoNotifica {
  titolo: string;
  dettaglio?: ReactNode;
  azione?: { etichetta: string; onClick: () => void };
}

export interface VoceNotifica {
  id: string;
  /** Notifiche con la stessa chiave non si accumulano: si conta la ripetizione. */
  chiave?: string;
  contenuto: ReactNode | ContenutoNotifica;
  tono?: TonoNotifica;
  /** Millisecondi prima della chiusura automatica; 0 = resta finché non la si chiude. */
  durata: number;
  /** Quante volte è arrivata la stessa notifica. */
  ripetizioni: number;
}

export const isContenutoNotifica = (valore: unknown): valore is ContenutoNotifica =>
  typeof valore === "object" &&
  valore !== null &&
  !isValidElement(valore) &&
  typeof (valore as ContenutoNotifica).titolo === "string";

const ICONE: Record<TonoNotifica, string> = {
  success: "CircleCheck",
  error: "CircleAlert",
  warning: "TriangleAlert",
  info: "Info",
};

const COLORI: Record<TonoNotifica, string> = {
  success: "text-success",
  error: "text-danger",
  warning: "text-amber-600",
  info: "text-sky-600",
};

// Durata della dissolvenza in uscita; la stessa della classe duration-150
const USCITA_MS = 150;

interface NotificaProps {
  voce: VoceNotifica;
  onChiudi: (id: string) => void;
}

/**
 * Card di una notifica. Si chiude da sola dopo `durata`, ma il tempo si ferma finché il puntatore
 * o il focus sono sopra; una ripetizione della stessa notifica fa ripartire il tempo.
 */
function Notifica({ voce, onChiudi }: NotificaProps) {
  const [entrata, setEntrata] = useState(false);
  const [uscita, setUscita] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restante = useRef(voce.durata);
  const inizio = useRef(0);
  const inPausa = useRef(false);

  const chiudi = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setUscita(true);
    setTimeout(() => onChiudi(voce.id), USCITA_MS);
  }, [onChiudi, voce.id]);

  const avvia = useCallback(() => {
    if (voce.durata <= 0 || inPausa.current) return;
    if (timer.current) clearTimeout(timer.current);
    inizio.current = Date.now();
    timer.current = setTimeout(chiudi, restante.current);
  }, [chiudi, voce.durata]);

  const pausa = () => {
    if (inPausa.current) return;
    inPausa.current = true;
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      restante.current = Math.max(0, restante.current - (Date.now() - inizio.current));
    }
  };

  const riprendi = () => {
    inPausa.current = false;
    avvia();
  };

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntrata(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Alla comparsa e a ogni ripetizione il tempo riparte da capo
  useEffect(() => {
    restante.current = voce.durata;
    avvia();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [voce.ripetizioni, voce.durata, avvia]);

  const strutturata = isContenutoNotifica(voce.contenuto) ? voce.contenuto : null;
  const visibile = entrata && !uscita;

  return (
    <div
      // Gli errori interrompono subito lo screen reader, le altre notifiche restano "polite" dal contenitore
      role={voce.tono === "error" ? "alert" : undefined}
      onMouseEnter={pausa}
      onMouseLeave={riprendi}
      onFocus={pausa}
      onBlur={riprendi}
      className={twMerge(
        "pointer-events-auto flex w-96 max-w-[calc(100vw-2rem)] items-start gap-3 rounded-card border border-slate-200 bg-white p-4 shadow-overlay",
        "transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none",
        "dark:border-darkmode-400 dark:bg-darkmode-600",
        visibile ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0 motion-reduce:translate-y-0"
      )}
    >
      {strutturata ? (
        <>
          {voce.tono && (
            <Lucide icon={ICONE[voce.tono]} aria-hidden="true" className={twMerge("mt-0.5 h-5 w-5 flex-none", COLORI[voce.tono])} />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
              {strutturata.titolo}
              {voce.ripetizioni > 1 && (
                <>
                  <span aria-hidden="true" className="ml-2 text-xs font-normal tabular-nums text-slate-500">
                    ×{voce.ripetizioni}
                  </span>
                  <span className="sr-only">, ripetuta {voce.ripetizioni} volte</span>
                </>
              )}
            </p>
            {strutturata.dettaglio && (
              <div className="mt-0.5 text-sm text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">{strutturata.dettaglio}</div>
            )}
            {strutturata.azione && (
              <Button
                variant="link"
                size="sm"
                className="-ml-2.5 mt-1"
                onClick={() => {
                  strutturata.azione?.onClick();
                  chiudi();
                }}
              >
                {strutturata.azione.etichetta}
              </Button>
            )}
          </div>
        </>
      ) : (
        <div className="min-w-0 flex-1 text-sm text-slate-700 dark:text-slate-200">
          {voce.contenuto as ReactNode}
          {voce.ripetizioni > 1 && (
            <span className="ml-2 text-xs tabular-nums text-slate-500">
              <span aria-hidden="true">×{voce.ripetizioni}</span>
              <span className="sr-only">, ripetuta {voce.ripetizioni} volte</span>
            </span>
          )}
        </div>
      )}
      <IconButton icona="X" etichetta="Chiudi notifica" misura="sm" suggerimento={false} className="-mr-1.5 -mt-1.5" onClick={chiudi} />
    </div>
  );
}

export default Notifica;
