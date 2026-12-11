import { twMerge } from "@/utils/twMerge";
import Button from "../Button";
import IconButton from "../IconButton";
import Lucide from "../Lucide";
import type { PosizioneSuggerimento } from "../Suggerimento";
import { useCopia, type EsitoCopia } from "./useCopia";

export { copiaNegliAppunti, useCopia, DURATA_RISCONTRO_COPIA } from "./useCopia";

const TESTO_ESITO: Record<Exclude<EsitoCopia, null>, string> = {
  copiato: "Copiato",
  errore: "Copia non riuscita",
};

interface PulsanteCopiaProps {
  /** Il testo da copiare, o una funzione che lo calcola al momento del click. */
  testo: string | (() => string);
  /** Nome dell'azione, per esempio "Copia il codice"; predefinito "Copia". */
  etichetta?: string;
  /** Mostra l'etichetta accanto all'icona (pulsante con testo) invece del solo simbolo. */
  conTesto?: boolean;
  /** sm (predefinita) nelle righe; md accanto ai pulsanti di misura normale (per esempio nel piede di una finestra). */
  misura?: "sm" | "md";
  /** ghost (predefinito) dentro righe e celle; outline accanto agli altri comandi di una pagina. */
  variante?: "ghost" | "outline";
  /** Dove compare il suggerimento del pulsante solo icona. */
  suggerimento?: PosizioneSuggerimento;
  /** Chiamata dopo ogni tentativo, con l'esito. */
  onCopia?: (riuscita: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Comando che copia un testo negli appunti. Dopo il click dice "Copiato" (o "Copia non riuscita")
 * sul comando e lo annuncia ai lettori di schermo, poi torna com'era. Il click non risale agli
 * elementi che lo contengono: dentro una riga cliccabile copia e basta.
 */
function PulsanteCopia({
  testo,
  etichetta = "Copia",
  conTesto = false,
  misura = "sm",
  variante = "ghost",
  suggerimento = "top",
  onCopia,
  disabled,
  className,
}: PulsanteCopiaProps) {
  const { copia, esito } = useCopia();

  const alClick = async (evento: React.MouseEvent) => {
    evento.stopPropagation();
    const riuscita = await copia(typeof testo === "function" ? testo() : testo);
    onCopia?.(riuscita);
  };

  const icona = esito === "copiato" ? "Check" : esito === "errore" ? "X" : "Copy";
  const coloreEsito = esito === "copiato" ? "text-success" : esito === "errore" ? "text-danger" : undefined;
  const annuncio = (
    // Sempre presente: una regione live che compare insieme al testo non viene letta
    <span role="status" className="sr-only">
      {esito ? TESTO_ESITO[esito] : ""}
    </span>
  );

  if (conTesto) {
    return (
      <>
        <Button
          type="button"
          variant="outline-secondary"
          size={misura === "sm" ? "sm" : undefined}
          disabled={disabled}
          onClick={alClick}
          className={className}
        >
          <Lucide icon={icona} aria-hidden="true" className={twMerge(misura === "sm" ? "mr-1.5 h-3.5 w-3.5" : "mr-2 h-4 w-4", coloreEsito)} />
          {esito ? TESTO_ESITO[esito] : etichetta}
        </Button>
        {annuncio}
      </>
    );
  }

  return (
    <>
      <IconButton
        icona={icona}
        etichetta={esito ? TESTO_ESITO[esito] : etichetta}
        misura={misura}
        variante={variante}
        suggerimento={suggerimento}
        disabled={disabled}
        onClick={alClick}
        className={twMerge(coloreEsito, className)}
      />
      {annuncio}
    </>
  );
}

export default PulsanteCopia;
