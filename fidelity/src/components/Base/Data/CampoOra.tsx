import { forwardRef, useEffect, useMemo, useRef } from "react";
import clsx from "clsx";
import Button from "../Button";
import CampoConPannello, { useTestoCampo, type ProprietaInput, type RegoleTesto } from "./CampoConPannello";
import { leggiOra, oraValida, orariDelGiorno } from "./date";

export interface CampoOraProps extends ProprietaInput {
  /** L'ora, HH:MM; "" (o null) se vuota. */
  value: string | null | undefined;
  onChange: (ora: string) => void;
  /** Minuti fra un orario e il successivo nell'elenco (si può sempre scrivere un'ora qualunque). */
  passo?: number;
  formInputSize?: "sm" | "lg";
  /** Classi del contenitore: larghezza e margini. */
  className?: string;
  /** Classi dell'input. */
  classNameCampo?: string;
}

const REGOLE: RegoleTesto<string> = {
  formatta: (v) => (oraValida(v) ? v : ""),
  leggi: leggiOra,
  completo: (testo) => /^\d{1,2}[:.]\d{2}$/.test(testo.trim()),
  vuoto: "",
  uguali: (a, b) => a === b,
};

function ElencoOrari({ scelta, passo, focus, onScegli }: { scelta: string; passo: number; focus: boolean; onScegli: (ora: string) => void }) {
  const elenco = useRef<HTMLDivElement>(null);
  const orari = useMemo(() => orariDelGiorno(passo), [passo]);
  // Il più vicino a quello scelto (o all'ora di adesso) in vista e col focus
  const vicino = useMemo(() => {
    const adesso = new Date();
    const riferimento = scelta || `${String(adesso.getHours()).padStart(2, "0")}:${String(adesso.getMinutes()).padStart(2, "0")}`;
    return [...orari].reverse().find((o) => o <= riferimento) ?? orari[0];
  }, [orari, scelta]);

  useEffect(() => {
    const pulsante = elenco.current?.querySelector<HTMLButtonElement>(`[data-ora="${vicino}"]`);
    pulsante?.scrollIntoView?.({ block: "center" });
    if (focus) pulsante?.focus();
  }, [vicino, focus]);

  return (
    <div ref={elenco} role="group" aria-label="Scegli l'ora" className="max-h-60 w-28 overflow-y-auto pr-1">
      {orari.map((ora) => (
        <Button
          key={ora}
          data-ora={ora}
          size="sm"
          variant={ora === scelta ? "primary" : "secondary"}
          aria-pressed={ora === scelta}
          className={clsx("mb-0.5 w-full justify-start tabular-nums", ora !== scelta && "border-transparent bg-transparent shadow-none")}
          onClick={() => onScegli(ora)}
        >
          {ora}
        </Button>
      ))}
    </div>
  );
}

/** Campo di un'ora, fatto per Fidelity: si scrive (9, 930, 9.30, 09:30) o si sceglie dall'elenco. */
const CampoOra = forwardRef<HTMLInputElement, CampoOraProps>(function CampoOra({ value, onChange, passo = 30, placeholder, ...props }, ref) {
  const valore = value ?? "";
  const campo = useTestoCampo(valore, onChange, REGOLE);
  return (
    <CampoConPannello
      {...props}
      ref={ref}
      placeholder={placeholder ?? "hh:mm"}
      testo={campo.testo}
      errato={campo.errato}
      messaggioErrore="Ora non valida: scrivi hh:mm, da 00:00 a 23:59."
      scrivi={campo.scrivi}
      conferma={campo.conferma}
      icona="Clock"
      etichettaPulsante="Scegli l'ora"
      pannello={({ chiudi, focusDentro }) => (
        <ElencoOrari
          scelta={oraValida(valore) ? valore : ""}
          passo={passo}
          focus={focusDentro}
          onScegli={(ora) => {
            campo.scegli(ora);
            chiudi();
          }}
        />
      )}
    />
  );
});

export default CampoOra;
