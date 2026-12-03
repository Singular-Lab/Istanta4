import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Portal } from "@headlessui/react";
import FormInput from "../Form/FormInput";
import IconButton from "../IconButton";
import { twMerge } from "@/utils/twMerge";
import type { NomeIcona } from "../IconButton";

/** Le proprietà dell'input che i campi di data e ora passano così come sono. */
export type ProprietaInput = Omit<
  ComponentPropsWithoutRef<"input">,
  "value" | "defaultValue" | "onChange" | "type" | "min" | "max" | "step" | "size" | "className" | "list"
>;

export interface RegoleTesto<V> {
  /** Il testo da mostrare per un valore. */
  formatta: (valore: V) => string;
  /** Il valore di un testo scritto, o null se non si capisce o non è ammesso. */
  leggi: (testo: string) => V | null;
  /** Il testo è finito di scrivere? Allora si conferma subito, senza aspettare Invio o l'uscita dal campo. */
  completo: (testo: string) => boolean;
  vuoto: V;
  uguali: (a: V, b: V) => boolean;
}

/**
 * Il testo di un campo mentre si scrive. Il valore cambia quando il testo è completo, con Invio o
 * all'uscita dal campo; un testo che non si capisce resta com'è, segnato come errato, e il valore è vuoto.
 */
export function useTestoCampo<V>(valore: V, onChange: (valore: V) => void, regole: RegoleTesto<V>) {
  const [testo, setTesto] = useState(() => regole.formatta(valore));
  const [errato, setErrato] = useState(false);
  const ultimo = useRef(valore);

  // Un valore cambiato da fuori (azzera filtri, dati caricati) riscrive il testo
  const [valoreVisto, setValoreVisto] = useState(valore);
  if (!regole.uguali(valore, valoreVisto)) {
    setValoreVisto(valore);
    if (!regole.uguali(valore, ultimo.current)) {
      ultimo.current = valore;
      setTesto(regole.formatta(valore));
      setErrato(false);
    }
  }

  const manda = (nuovo: V) => {
    if (regole.uguali(nuovo, ultimo.current)) return;
    ultimo.current = nuovo;
    onChange(nuovo);
  };

  /** Valore scelto dal pannello: testo riscritto e valore mandato. */
  const scegli = (nuovo: V) => {
    setTesto(regole.formatta(nuovo));
    setErrato(false);
    manda(nuovo);
  };

  const conferma = () => {
    if (!testo.trim()) {
      setErrato(false);
      manda(regole.vuoto);
      return;
    }
    const letto = regole.leggi(testo);
    if (letto === null) {
      setErrato(true);
      manda(regole.vuoto);
      return;
    }
    scegli(letto);
  };

  const scrivi = (nuovo: string) => {
    setTesto(nuovo);
    setErrato(false);
    if (!nuovo.trim()) manda(regole.vuoto);
    else if (regole.completo(nuovo)) {
      const letto = regole.leggi(nuovo);
      if (letto !== null) manda(letto);
    }
  };

  return { testo, errato, scrivi, conferma, scegli };
}

/** Cosa riceve il contenuto del pannello. */
export interface StatoPannello {
  /** Chiude il pannello e riporta il focus nel campo. */
  chiudi: () => void;
  /** Il focus deve entrare nel pannello (aperto dal pulsante o con freccia giù), non restare nel campo. */
  focusDentro: boolean;
}

interface CampoConPannelloProps extends ProprietaInput {
  testo: string;
  errato: boolean;
  /** Spiegazione dell'errore, letta dagli screen reader e mostrata al passaggio del puntatore. */
  messaggioErrore: string;
  scrivi: (testo: string) => void;
  conferma: () => void;
  icona: NomeIcona;
  /** Nome del pulsante e del pannello, per esempio "Scegli la data". */
  etichettaPulsante: string;
  formInputSize?: "sm" | "lg";
  /** Classi del contenitore: larghezza e margini. */
  className?: string;
  /** Classi dell'input. */
  classNameCampo?: string;
  pannello: (stato: StatoPannello) => ReactNode;
  onApri?: () => void;
}

const MARGINE = 8;
const DISTANZA = 4;
const FOCALIZZABILI = 'button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Campo di testo con un pannello (calendario o orari) sotto il campo, o sopra se sotto non c'è posto:
 * si apre entrando nel campo, con il clic o con Tab, e il focus resta nel campo per scrivere; il
 * pulsante o freccia giù portano il focus nel pannello. Il pannello sta in un portale di Headless UI:
 * non lo tagliano tabelle e dialoghi, e un dialogo lo considera suo (niente chiusura del dialogo
 * cliccandoci). Si chiude con Esc, con un clic o il focus fuori, o dopo una scelta.
 */
const CampoConPannello = forwardRef<HTMLInputElement, CampoConPannelloProps>(function CampoConPannello(
  {
    testo,
    errato,
    messaggioErrore,
    scrivi,
    conferma,
    icona,
    etichettaPulsante,
    formInputSize,
    className,
    classNameCampo,
    pannello,
    onApri,
    disabled,
    readOnly,
    onBlur,
    onFocus,
    onClick,
    onKeyDown,
    ...input
  },
  ref
) {
  const bloccato = Boolean(disabled || readOnly);
  const [aperto, setAperto] = useState(false);
  const [focusDentro, setFocusDentro] = useState(false);
  const [posizione, setPosizione] = useState<{ top: number; left: number } | null>(null);
  const contenitore = useRef<HTMLDivElement>(null);
  const riquadro = useRef<HTMLDivElement | null>(null);
  const campo = useRef<HTMLInputElement | null>(null);
  const saltaApertura = useRef(false);
  const idPannello = useId();

  const apri = (conFocusDentro: boolean) => {
    if (bloccato) return;
    if (!aperto) onApri?.();
    setAperto(true);
    setFocusDentro(conFocusDentro);
  };

  const chiudi = useCallback((tornaAlCampo: boolean) => {
    setAperto(false);
    setFocusDentro(false);
    setPosizione(null);
    if (tornaAlCampo) {
      // Il focus torna nel campo senza riaprire il pannello
      saltaApertura.current = true;
      campo.current?.focus();
      saltaApertura.current = false;
    }
  }, []);

  // Sotto il campo, allineato a sinistra; sopra se sotto non c'è posto; sempre dentro la finestra
  const posiziona = useCallback(() => {
    const r = contenitore.current?.getBoundingClientRect();
    const p = riquadro.current;
    if (!r || !p) return;
    const larghezza = p.offsetWidth;
    const altezza = p.offsetHeight;
    const left = Math.max(MARGINE, Math.min(r.left, window.innerWidth - larghezza - MARGINE));
    const sotto = r.bottom + DISTANZA;
    const sopra = r.top - DISTANZA - altezza;
    const top = sotto + altezza > window.innerHeight - MARGINE && sopra >= MARGINE ? sopra : sotto;
    setPosizione((prima) => (prima && prima.top === top && prima.left === left ? prima : { top, left }));
  }, []);

  // Il portale può comparire un attimo dopo l'apertura: si posiziona appena c'è
  const riquadroRef = useCallback(
    (nodo: HTMLDivElement | null) => {
      riquadro.current = nodo;
      if (nodo) posiziona();
    },
    [posiziona]
  );

  useLayoutEffect(() => {
    if (aperto) posiziona();
  }, [aperto, posiziona]);

  useEffect(() => {
    if (!aperto) return;
    const fuori = (nodo: EventTarget | null) =>
      nodo instanceof Node && !contenitore.current?.contains(nodo) && !riquadro.current?.contains(nodo);
    const clic = (e: PointerEvent) => {
      if (fuori(e.target)) chiudi(false);
    };
    const focus = (e: FocusEvent) => {
      if (fuori(e.target)) chiudi(false);
    };
    document.addEventListener("pointerdown", clic, true);
    document.addEventListener("focusin", focus);
    window.addEventListener("resize", posiziona);
    window.addEventListener("scroll", posiziona, true);
    return () => {
      document.removeEventListener("pointerdown", clic, true);
      document.removeEventListener("focusin", focus);
      window.removeEventListener("resize", posiziona);
      window.removeEventListener("scroll", posiziona, true);
    };
  }, [aperto, chiudi, posiziona]);

  const esc = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !aperto) return false;
    // Esc chiude il pannello, non il dialogo che lo contiene
    e.preventDefault();
    e.stopPropagation();
    chiudi(true);
    return true;
  };

  const tastoPannello = (e: KeyboardEvent<HTMLDivElement>) => {
    if (esc(e) || e.key !== "Tab") return;
    // Uscendo dal pannello con Tab si torna nel campo: il pannello sta in fondo alla pagina
    const elementi = Array.from(riquadro.current?.querySelectorAll<HTMLElement>(FOCALIZZABILI) ?? []);
    const primo = elementi[0];
    const ultimo = elementi[elementi.length - 1];
    if ((e.shiftKey && document.activeElement === primo) || (!e.shiftKey && document.activeElement === ultimo)) {
      e.preventDefault();
      chiudi(true);
    }
  };

  return (
    <div ref={contenitore} className={twMerge("relative w-full", className)}>
      <FormInput
        autoComplete="off"
        inputMode="numeric"
        {...input}
        ref={(nodo) => {
          campo.current = nodo;
          if (typeof ref === "function") ref(nodo);
          else if (ref) ref.current = nodo;
        }}
        type="text"
        value={testo}
        disabled={disabled}
        readOnly={readOnly}
        formInputSize={formInputSize}
        aria-invalid={errato || input["aria-invalid"] || undefined}
        aria-haspopup="dialog"
        aria-expanded={aperto}
        aria-controls={aperto ? idPannello : undefined}
        title={errato ? messaggioErrore : input.title}
        onChange={(e) => scrivi(e.target.value)}
        // Entrando nel campo (clic o Tab) il pannello si apre e il focus resta nel campo per scrivere
        onFocus={(e) => {
          if (!saltaApertura.current) apri(false);
          onFocus?.(e);
        }}
        onClick={(e) => {
          if (!aperto) apri(false);
          onClick?.(e);
        }}
        onBlur={(e) => {
          conferma();
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (esc(e)) return;
          if (e.key === "ArrowDown" && !bloccato) {
            // Freccia giù entra nel calendario (e lo apre)
            e.preventDefault();
            apri(true);
            return;
          }
          if (e.key === "Enter") {
            conferma();
            // Con il pannello aperto Invio conferma la data, non manda il modulo
            if (aperto) {
              e.preventDefault();
              chiudi(false);
            }
          }
          onKeyDown?.(e);
        }}
        className={twMerge("pr-10 tabular-nums", classNameCampo)}
      />
      <IconButton
        icona={icona}
        etichetta={etichettaPulsante}
        misura="sm"
        suggerimento={false}
        disabled={bloccato}
        premuto={aperto}
        aria-haspopup="dialog"
        aria-expanded={aperto}
        aria-controls={aperto ? idPannello : undefined}
        onClick={() => (aperto && !focusDentro ? apri(true) : aperto ? chiudi(true) : apri(true))}
        className="absolute inset-y-0 right-1.5 my-auto"
      />
      {aperto && (
        <Portal>
          <div
            ref={riquadroRef}
            id={idPannello}
            role="dialog"
            aria-label={etichettaPulsante}
            onKeyDown={tastoPannello}
            style={{ top: posizione?.top ?? 0, left: posizione?.left ?? 0, visibility: posizione ? "visible" : "hidden" }}
            className="fixed z-[70] rounded-card border border-slate-200 bg-white p-3 shadow-overlay dark:border-darkmode-400 dark:bg-darkmode-600"
          >
            {pannello({ chiudi: () => chiudi(true), focusDentro: focusDentro && posizione !== null })}
          </div>
        </Portal>
      )}
      {errato && (
        <span className="sr-only" role="status">
          {messaggioErrore}
        </span>
      )}
    </div>
  );
});

export default CampoConPannello;
