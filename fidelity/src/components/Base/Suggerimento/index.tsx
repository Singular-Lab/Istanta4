import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";

export type PosizioneSuggerimento = "top" | "bottom" | "left" | "right";

interface SuggerimentoProps {
  /** Testo del suggerimento. */
  testo: ReactNode;
  /** L'elemento che riceve il suggerimento: deve accettare un ref (Button, IconButton, elementi HTML). */
  children: ReactElement;
  posizione?: PosizioneSuggerimento;
  disattivato?: boolean;
  /**
   * Collega il suggerimento all'elemento con aria-describedby. Da usare quando il testo aggiunge
   * qualcosa al nome; per i pulsanti solo icona il testo è già il nome e verrebbe letto due volte.
   */
  descrive?: boolean;
}

const RITARDO_MS = 300;
const DISTANZA = 6;
const MARGINE = 8;
// Spazio minimo per non girare il suggerimento dall'altra parte
const SPAZIO_VERTICALE = 40;
const SPAZIO_ORIZZONTALE = 160;

type Coordinate = { top: number; left: number; lato: PosizioneSuggerimento };

const TRASLAZIONI: Record<PosizioneSuggerimento, string> = {
  top: "translate(-50%, -100%)",
  bottom: "translate(-50%, 0)",
  left: "translate(-100%, -50%)",
  right: "translate(0, -50%)",
};

function calcola(elemento: HTMLElement, preferita: PosizioneSuggerimento): Coordinate {
  const r = elemento.getBoundingClientRect();
  let lato = preferita;
  if (lato === "top" && r.top < SPAZIO_VERTICALE) lato = "bottom";
  else if (lato === "bottom" && window.innerHeight - r.bottom < SPAZIO_VERTICALE) lato = "top";
  else if (lato === "left" && r.left < SPAZIO_ORIZZONTALE) lato = "right";
  else if (lato === "right" && window.innerWidth - r.right < SPAZIO_ORIZZONTALE) lato = "left";

  switch (lato) {
    case "top":
      return { lato, top: r.top - DISTANZA, left: r.left + r.width / 2 };
    case "bottom":
      return { lato, top: r.bottom + DISTANZA, left: r.left + r.width / 2 };
    case "left":
      return { lato, top: r.top + r.height / 2, left: r.left - DISTANZA };
    default:
      return { lato, top: r.top + r.height / 2, left: r.right + DISTANZA };
  }
}

function assegnaRef<T>(ref: Ref<T> | undefined, valore: T | null) {
  if (typeof ref === "function") ref(valore);
  else if (ref && typeof ref === "object") (ref as { current: T | null }).current = valore;
}

type PropsFiglio = {
  onMouseEnter?: (e: MouseEvent) => void;
  onMouseLeave?: (e: MouseEvent) => void;
  onFocus?: (e: FocusEvent) => void;
  onBlur?: (e: FocusEvent) => void;
  onPointerDown?: (e: React.PointerEvent) => void;
  "aria-describedby"?: string;
};

/**
 * Suggerimento unico di Fidelity: compare dopo un attimo al passaggio del puntatore e al focus da
 * tastiera, sopra al contenuto (in un portale), si chiude con Esc, uscendo o premendo l'elemento.
 * Senza librerie: sta nel codice comune di ogni pagina perché lo usano i pulsanti della barra in alto.
 */
function Suggerimento({ testo, children, posizione = "top", disattivato = false, descrive = false }: SuggerimentoProps) {
  const id = useId();
  const elemento = useRef<HTMLElement | null>(null);
  const fumetto = useRef<HTMLDivElement | null>(null);
  const attesa = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [coordinate, setCoordinate] = useState<Coordinate | null>(null);
  const [scostamento, setScostamento] = useState(0);

  const chiudi = useCallback(() => {
    if (attesa.current) clearTimeout(attesa.current);
    attesa.current = null;
    setCoordinate(null);
  }, []);

  const apri = useCallback(() => {
    if (disattivato || attesa.current) return;
    attesa.current = setTimeout(() => {
      attesa.current = null;
      if (elemento.current) setCoordinate(calcola(elemento.current, posizione));
    }, RITARDO_MS);
  }, [disattivato, posizione]);

  // Disattivato mentre è aperto (per esempio un testo che non è più tagliato): si chiude
  useEffect(() => {
    if (disattivato) chiudi();
  }, [disattivato, chiudi]);

  useEffect(() => () => {
    if (attesa.current) clearTimeout(attesa.current);
  }, []);

  // Esc chiude il suggerimento (WCAG 1.4.13); lo scorrimento lo chiude perché la posizione non vale più
  useEffect(() => {
    if (!coordinate) return;
    const tasto = (e: KeyboardEvent) => e.key === "Escape" && chiudi();
    window.addEventListener("keydown", tasto);
    window.addEventListener("scroll", chiudi, true);
    return () => {
      window.removeEventListener("keydown", tasto);
      window.removeEventListener("scroll", chiudi, true);
    };
  }, [coordinate, chiudi]);

  // Un suggerimento che uscirebbe dallo schermo si sposta di lato quanto basta
  useLayoutEffect(() => {
    if (!coordinate || !fumetto.current) {
      setScostamento(0);
      return;
    }
    const r = fumetto.current.getBoundingClientRect();
    if (r.left < MARGINE) setScostamento(MARGINE - r.left);
    else if (r.right > window.innerWidth - MARGINE) setScostamento(window.innerWidth - MARGINE - r.right);
    else setScostamento(0);
  }, [coordinate]);

  const figlio = children as ReactElement<PropsFiglio> & { ref?: Ref<HTMLElement> };
  const props = figlio.props;
  const idDescrizione = descrive ? `${id}-descrizione` : undefined;

  // Ref stabile: una funzione nuova a ogni disegno staccherebbe e riattaccherebbe il nodo, e un
  // componente che salva il nodo nel suo stato (Menu.Button di Headless UI) si ridisegnerebbe all'infinito
  const refFiglio = figlio.ref;
  const assegnaNodo = useCallback((nodo: HTMLElement | null) => {
    elemento.current = nodo;
    assegnaRef(refFiglio, nodo);
  }, [refFiglio]);

  const clonato = cloneElement(figlio, {
    ref: assegnaNodo,
    onMouseEnter: (e: MouseEvent) => {
      props.onMouseEnter?.(e);
      apri();
    },
    onMouseLeave: (e: MouseEvent) => {
      props.onMouseLeave?.(e);
      chiudi();
    },
    onFocus: (e: FocusEvent) => {
      props.onFocus?.(e);
      apri();
    },
    onBlur: (e: FocusEvent) => {
      props.onBlur?.(e);
      chiudi();
    },
    onPointerDown: (e: React.PointerEvent) => {
      props.onPointerDown?.(e);
      chiudi();
    },
    "aria-describedby": [props["aria-describedby"], idDescrizione].filter(Boolean).join(" ") || undefined,
  } as Partial<PropsFiglio>);

  return (
    <>
      {clonato}
      {/* La descrizione resta nel DOM anche a suggerimento chiuso, così aria-describedby punta sempre a qualcosa */}
      {descrive && (
        <span id={idDescrizione} hidden>
          {testo}
        </span>
      )}
      {coordinate &&
        createPortal(
          <div
            ref={fumetto}
            role="tooltip"
            id={`${id}-suggerimento`}
            style={{
              position: "fixed",
              top: coordinate.top,
              left: coordinate.left + scostamento,
              transform: TRASLAZIONI[coordinate.lato],
              // Sopra finestre, anteprime e overlay a tutto schermo (LoadingOverlay arriva a 1000000)
              zIndex: 1000010,
            }}
            className="pointer-events-none max-w-xs rounded-control bg-ardesia-800 px-2 py-1 text-xs font-medium text-white shadow-overlay motion-safe:animate-[comparsa-suggerimento_120ms_ease-out]"
          >
            {testo}
          </div>,
          document.body
        )}
    </>
  );
}

export default Suggerimento;
