import { forwardRef, useCallback, useId, useState, type ReactNode } from "react";
import { twMerge } from "@/utils/twMerge";
import Lucide from "../Lucide";
import { ANELLO_FOCUS } from "../focus";

/**
 * Stato di una sezione che si apre e si chiude, con l'id del contenuto da dare ad aria-controls.
 * Il contenuto va reso solo da aperto, oppure con `hidden={!aperto}`.
 */
export function useEspandibile(inizialeAperto = false) {
  const [aperto, setAperto] = useState(inizialeAperto);
  const idContenuto = useId();
  const alterna = useCallback(() => setAperto((attuale) => !attuale), []);
  return { aperto, setAperto, alterna, idContenuto };
}

type PosizioneFreccia = "inizio" | "fine";

interface PropsComuni extends Omit<React.ComponentPropsWithoutRef<"button">, "onClick" | "type" | "children"> {
  aperto: boolean;
  /** Riceve lo stato nuovo: il contrario di `aperto`. */
  onCambia: (aperto: boolean) => void;
  /** Id del contenuto che si apre: finisce in aria-controls mentre è aperto. */
  controlla?: string;
  /**
   * Dove sta la freccia: all'inizio punta a destra e da aperta scende, alla fine punta in basso e
   * da aperta sale. false per non mostrarla (per esempio quando la riga ha già un suo segno).
   */
  freccia?: PosizioneFreccia | false;
  /** Classi della freccia (colore, misura). */
  classeFreccia?: string;
  children: ReactNode;
}

function Freccia({ posizione, aperto, className }: { posizione: PosizioneFreccia; aperto: boolean; className?: string }) {
  const inizio = posizione === "inizio";
  return (
    <Lucide
      icon={inizio ? "ChevronRight" : "ChevronDown"}
      aria-hidden="true"
      className={twMerge(
        "h-4 w-4 flex-none text-slate-500 transition-transform duration-150 motion-reduce:transition-none",
        aperto && (inizio ? "rotate-90" : "rotate-180"),
        className
      )}
    />
  );
}

const PulsanteEspandibile = forwardRef<HTMLButtonElement, PropsComuni & { classiBase: string }>(function PulsanteEspandibile(
  { aperto, onCambia, controlla, freccia = "inizio", classeFreccia, classiBase, className, children, ...props },
  ref
) {
  return (
    <button
      {...props}
      ref={ref}
      type="button"
      aria-expanded={aperto}
      aria-controls={aperto ? controlla : undefined}
      onClick={() => onCambia(!aperto)}
      className={twMerge(classiBase, "disabled:cursor-not-allowed disabled:opacity-50", className)}
    >
      {freccia === "inizio" && <Freccia posizione="inizio" aperto={aperto} className={classeFreccia} />}
      {children}
      {freccia === "fine" && <Freccia posizione="fine" aperto={aperto} className={twMerge("ml-auto", classeFreccia)} />}
    </button>
  );
});

/**
 * Intestazione che apre e chiude il contenuto sotto di sé (un anno, un gruppo, un pannello).
 * Larga quanto il testo; dentro un titolo va avvolta nell'h2/h3 (`<h3><IntestazioneEspandibile …/></h3>`).
 */
export const IntestazioneEspandibile = forwardRef<HTMLButtonElement, PropsComuni>(function IntestazioneEspandibile(props, ref) {
  return (
    <PulsanteEspandibile
      {...props}
      ref={ref}
      classiBase={twMerge("inline-flex items-center gap-1.5 rounded-control text-left text-sm font-semibold text-slate-800", ANELLO_FOCUS)}
    />
  );
});

/**
 * Riga di un elenco che si espande per intero: tutta la riga è il comando, il fondo cambia al passaggio
 * e il focus è un anello interno (la riga tocca i bordi dell'elenco). Le colonne si passano come figli.
 */
export const RigaEspandibile = forwardRef<HTMLButtonElement, PropsComuni>(function RigaEspandibile(props, ref) {
  return (
    <PulsanteEspandibile
      {...props}
      ref={ref}
      classiBase="flex w-full items-center gap-2 text-left transition-colors duration-150 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60"
    />
  );
});
