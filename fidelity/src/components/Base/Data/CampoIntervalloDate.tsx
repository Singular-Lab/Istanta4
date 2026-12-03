import { forwardRef, useMemo, useState } from "react";
import Button from "../Button";
import Calendario from "./Calendario";
import CampoConPannello, { useTestoCampo, type ProprietaInput, type RegoleTesto } from "./CampoConPannello";
import { formattaGiorno, formattaIntervallo, fuoriLimiti, leggiIntervallo, type Intervallo } from "./date";

export interface CampoIntervalloDateProps extends ProprietaInput {
  /** Primo e ultimo giorno (AAAA-MM-GG), "" se non indicati. */
  value: Intervallo;
  onChange: (intervallo: Intervallo) => void;
  /** Primo e ultimo giorno ammessi (AAAA-MM-GG). */
  min?: string;
  max?: string;
  formInputSize?: "sm" | "lg";
  /** Classi del contenitore: larghezza e margini. */
  className?: string;
  /** Classi dell'input. */
  classNameCampo?: string;
  /** Mesi affiancati nel calendario; predefinito: due, uno solo sugli schermi stretti. */
  mesi?: 1 | 2;
}

const VUOTO: Intervallo = { dal: "", al: "" };
/** Da questa larghezza della finestra (px) i due mesi affiancati ci stanno. */
const SCHERMO_DUE_MESI = 700;
const DUE_GIORNI_COMPLETI = /^\s*\S+\d{4}\s*([-–—]|al)\s*\S+\d{4}\s*$/i;

/**
 * Campo di un intervallo di date, fatto per Fidelity: si scrive "gg/mm/aaaa – gg/mm/aaaa" oppure si
 * sceglie dal calendario, prima il giorno d'inizio e poi quello di fine.
 */
const CampoIntervalloDate = forwardRef<HTMLInputElement, CampoIntervalloDateProps>(function CampoIntervalloDate(
  { value, onChange, min, max, placeholder, required, mesi, ...props },
  ref
) {
  const valore = value ?? VUOTO;
  const regole = useMemo<RegoleTesto<Intervallo>>(
    () => ({
      formatta: formattaIntervallo,
      leggi: (testo) => {
        const letto = leggiIntervallo(testo);
        if (!letto) return null;
        return (letto.dal && fuoriLimiti(letto.dal, min, max)) || (letto.al && fuoriLimiti(letto.al, min, max)) ? null : letto;
      },
      completo: (testo) => DUE_GIORNI_COMPLETI.test(testo),
      vuoto: VUOTO,
      uguali: (a, b) => a.dal === b.dal && a.al === b.al,
    }),
    [min, max]
  );
  const campo = useTestoCampo(valore, onChange, regole);
  // Primo clic: l'inizio; il secondo chiude l'intervallo. Intanto il puntatore mostra dove arriverebbe.
  const [inizio, setInizio] = useState<string | null>(null);
  const [anteprima, setAnteprima] = useState<string | null>(null);
  const limiti = [min && `dal ${formattaGiorno(min)}`, max && `al ${formattaGiorno(max)}`].filter(Boolean).join(" ");

  return (
    <CampoConPannello
      {...props}
      ref={ref}
      required={required}
      placeholder={placeholder ?? "gg/mm/aaaa - gg/mm/aaaa"}
      testo={campo.testo}
      errato={campo.errato}
      messaggioErrore={`Intervallo non valido: scrivi gg/mm/aaaa - gg/mm/aaaa${limiti ? `, ${limiti}` : ""}.`}
      scrivi={campo.scrivi}
      conferma={campo.conferma}
      icona="CalendarRange"
      etichettaPulsante="Scegli le date"
      onApri={() => {
        setInizio(null);
        setAnteprima(null);
      }}
      pannello={({ chiudi, focusDentro }) => (
        <div className="space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
            {inizio ? `Dal ${formattaGiorno(inizio)}: scegli l'ultimo giorno` : "Scegli il primo giorno"}
          </p>
          <Calendario
            autoFocus={focusDentro}
            mesi={mesi ?? (window.innerWidth >= SCHERMO_DUE_MESI ? 2 : 1)}
            intervallo={inizio ? { dal: inizio } : valore}
            anteprima={inizio ? anteprima ?? undefined : undefined}
            onPassa={setAnteprima}
            min={min}
            max={max}
            etichetta="Scegli le date"
            onScegli={(giorno) => {
              if (!inizio) {
                setInizio(giorno);
                return;
              }
              campo.scegli(giorno < inizio ? { dal: giorno, al: inizio } : { dal: inizio, al: giorno });
              setInizio(null);
              chiudi();
            }}
          />
          {!required && (
            <div className="flex justify-end border-t border-slate-200 pt-2 dark:border-darkmode-400">
              <Button
                size="sm"
                variant="link"
                disabled={!valore.dal && !valore.al && !inizio}
                onClick={() => {
                  setInizio(null);
                  campo.scegli(VUOTO);
                  chiudi();
                }}
              >
                Cancella
              </Button>
            </div>
          )}
        </div>
      )}
    />
  );
});

export default CampoIntervalloDate;
