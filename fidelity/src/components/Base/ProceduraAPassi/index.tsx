import { AnimatePresence, motion } from "framer-motion";
import { twMerge } from "@/utils/twMerge";
import Button from "../Button";
import Lucide from "../Lucide";

export interface Passo {
  titolo: string;
}

interface IndicatorePassiProps {
  passi: readonly Passo[];
  /** Indice, da 0, del passo che si sta compilando. */
  passoCorrente: number;
  className?: string;
}

/** I passi della procedura in fila: fatti con la spunta, corrente pieno, successivi vuoti. */
export function IndicatorePassi({ passi, passoCorrente, className }: IndicatorePassiProps) {
  return (
    <nav aria-label="Passi della procedura" className={twMerge("box p-5", className)}>
      <ol className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-0">
        {passi.map((passo, indice) => {
          const attivo = passoCorrente === indice;
          const completato = indice < passoCorrente;
          return (
            <li key={passo.titolo} className="flex flex-1 items-center gap-3 lg:last:flex-none">
              <span aria-current={attivo ? "step" : undefined} className="flex items-center gap-3">
                <span
                  className={twMerge(
                    "flex h-9 w-9 flex-none items-center justify-center rounded-full border text-sm font-medium tabular-nums",
                    attivo && "border-primary bg-primary text-white",
                    completato && "border-primary/30 bg-primary/10 text-primary",
                    !attivo && !completato && "border-slate-300 bg-white text-slate-500"
                  )}
                >
                  {completato ? <Lucide icon="Check" aria-hidden="true" className="h-4 w-4" /> : indice + 1}
                </span>
                <span className={twMerge("whitespace-nowrap font-medium", attivo ? "text-slate-800" : "text-slate-500")}>
                  {passo.titolo}
                  {completato && <span className="sr-only"> (completato)</span>}
                </span>
              </span>
              {indice < passi.length - 1 && <span aria-hidden="true" className="mx-4 hidden h-px flex-1 bg-slate-300/60 lg:block" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

interface ProceduraAPassiProps extends IndicatorePassiProps {
  onSuccessivo: (evento: React.MouseEvent) => void;
  onPrecedente: (evento: React.MouseEvent) => void;
  /** L'invio dell'ultimo passo è in corso. */
  inInvio?: boolean;
  /** Testo del comando dell'ultimo passo; il comando è di tipo submit e invia il form che contiene la procedura. */
  etichettaInvio?: string;
  successivoDisattivato?: boolean;
  invioDisattivato?: boolean;
  /** Contenuto del passo corrente: una o più Sezione, la cornice non aggiunge un box. */
  children: React.ReactNode;
}

const VARIANTI = {
  enter: { opacity: 0 },
  center: { opacity: 1, transition: { opacity: { duration: 0.3, ease: "easeInOut" } } },
  exit: { opacity: 0 },
};
const TRANSIZIONE = { duration: 0.15, ease: "easeInOut" };

/**
 * Procedura a passi dentro un form: indicatore dei passi, contenuto del passo corrente e comandi
 * Precedente / Successivo / invio in fondo a destra.
 */
function ProceduraAPassi({
  passi,
  passoCorrente,
  onSuccessivo,
  onPrecedente,
  inInvio = false,
  etichettaInvio = "Crea",
  successivoDisattivato = false,
  invioDisattivato = false,
  className,
  children,
}: ProceduraAPassiProps) {
  const ultimo = passoCorrente === passi.length - 1;

  return (
    <div className={twMerge("flex flex-col gap-6", className)}>
      <IndicatorePassi passi={passi} passoCorrente={passoCorrente} />

      <AnimatePresence mode="wait">
        <motion.div key={passoCorrente} variants={VARIANTI} initial="enter" animate="center" exit="exit" transition={TRANSIZIONE} layout>
          {children}
        </motion.div>
      </AnimatePresence>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {passoCorrente > 0 && (
          <Button type="button" variant="outline-secondary" onClick={onPrecedente} className="sm:mr-auto">
            <Lucide icon="ArrowLeft" aria-hidden="true" className="mr-2 h-4 w-4" />
            Precedente
          </Button>
        )}
        {!ultimo && (
          <Button type="button" variant="primary" onClick={onSuccessivo} disabled={successivoDisattivato}>
            Successivo
            <Lucide icon="ArrowRight" aria-hidden="true" className="ml-2 h-4 w-4" />
          </Button>
        )}
        {ultimo && (
          <Button variant="primary" type="submit" disabled={invioDisattivato} loading={inInvio}>
            {inInvio ? "Operazione in corso..." : etichettaInvio}
          </Button>
        )}
      </div>
    </div>
  );
}

export default ProceduraAPassi;
