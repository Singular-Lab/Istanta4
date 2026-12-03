import { forwardRef, useMemo } from "react";
import Button from "../Button";
import Calendario from "./Calendario";
import CampoConPannello, { useTestoCampo, type ProprietaInput, type RegoleTesto } from "./CampoConPannello";
import { formattaGiorno, fuoriLimiti, giornoValido, leggiGiorno, neiLimiti, oggi } from "./date";

export interface CampoDataProps extends ProprietaInput {
  /** Il giorno, AAAA-MM-GG; "" (o null) se vuoto. Con `espressioni` anche un'espressione come oggi+7g. */
  value: string | null | undefined;
  onChange: (giorno: string) => void;
  /** Primo e ultimo giorno ammessi (AAAA-MM-GG). */
  min?: string;
  max?: string;
  formInputSize?: "sm" | "lg";
  /** Classi del contenitore: larghezza e margini. */
  className?: string;
  /** Classi dell'input. */
  classNameCampo?: string;
  /**
   * Espressioni ammesse oltre ai giorni (per esempio quelle delle API: oggi, fine_mese+1m): si scrivono
   * nel campo o si scelgono sotto il calendario, e arrivano così come sono.
   */
  espressioni?: readonly string[];
  /** Riconosce un'espressione scritta a mano; senza, valgono solo quelle elencate. */
  eEspressione?: (testo: string) => boolean;
}

const GIORNO_COMPLETO = /^(\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{4}-\d{2}-\d{2})$/;

/**
 * Campo di una data, fatto per Fidelity: si scrive (gg/mm/aaaa, anche 3/12/26 o 2026-12-03) oppure si
 * sceglie dal calendario. Prende il posto di input type="date" e dei datepicker esterni.
 */
const CampoData = forwardRef<HTMLInputElement, CampoDataProps>(function CampoData(
  { value, onChange, min, max, espressioni, eEspressione, placeholder, required, ...props },
  ref
) {
  const valore = value ?? "";
  const regole = useMemo<RegoleTesto<string>>(() => {
    const ammessa = (testo: string) => {
      const t = testo.trim().toLowerCase();
      return Boolean(espressioni?.includes(t) || eEspressione?.(t));
    };
    return {
      formatta: (v) => (giornoValido(v) ? formattaGiorno(v) : v),
      leggi: (testo) => {
        const giorno = leggiGiorno(testo);
        if (giorno) return fuoriLimiti(giorno, min, max) ? null : giorno;
        return ammessa(testo) ? testo.trim().toLowerCase() : null;
      },
      completo: (testo) => GIORNO_COMPLETO.test(testo.trim()),
      vuoto: "",
      uguali: (a, b) => a === b,
    };
  }, [min, max, espressioni, eEspressione]);
  const campo = useTestoCampo(valore, onChange, regole);
  const limiti = [min && `dal ${formattaGiorno(min)}`, max && `al ${formattaGiorno(max)}`].filter(Boolean).join(" ");
  const giornoDiOggi = oggi();

  return (
    <CampoConPannello
      {...props}
      ref={ref}
      required={required}
      placeholder={placeholder ?? (espressioni ? "gg/mm/aaaa o oggi+7g" : "gg/mm/aaaa")}
      testo={campo.testo}
      errato={campo.errato}
      messaggioErrore={`Data non valida: scrivi gg/mm/aaaa${limiti ? `, ${limiti}` : ""}${espressioni ? " o un'espressione" : ""}.`}
      scrivi={campo.scrivi}
      conferma={campo.conferma}
      icona="Calendar"
      etichettaPulsante="Scegli la data"
      pannello={({ chiudi, focusDentro }) => (
        <div className="space-y-3">
          <Calendario
            autoFocus={focusDentro}
            scelto={giornoValido(valore) ? valore : undefined}
            min={min}
            max={max}
            etichetta="Scegli la data"
            onScegli={(giorno) => {
              campo.scegli(giorno);
              chiudi();
            }}
          />
          {espressioni && espressioni.length > 0 && (
            <div className="border-t border-slate-200 pt-2 dark:border-darkmode-400">
              <p className="mb-1.5 text-xs text-slate-500 dark:text-slate-400">Calcolate a ogni chiamata</p>
              <div className="flex w-72 flex-wrap gap-1">
                {espressioni.map((e) => (
                  <Button
                    key={e}
                    size="xs"
                    variant={valore === e ? "primary" : "outline-secondary"}
                    aria-pressed={valore === e}
                    className="font-mono"
                    onClick={() => {
                      campo.scegli(e);
                      chiudi();
                    }}
                  >
                    {e}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-slate-200 pt-2 dark:border-darkmode-400">
            <Button
              size="sm"
              variant="outline-secondary"
              disabled={fuoriLimiti(giornoDiOggi, min, max)}
              onClick={() => {
                campo.scegli(neiLimiti(giornoDiOggi, min, max));
                chiudi();
              }}
            >
              Oggi
            </Button>
            {!required && (
              <Button
                size="sm"
                variant="link"
                disabled={!valore}
                onClick={() => {
                  campo.scegli("");
                  chiudi();
                }}
              >
                Cancella
              </Button>
            )}
          </div>
        </div>
      )}
    />
  );
});

export default CampoData;
