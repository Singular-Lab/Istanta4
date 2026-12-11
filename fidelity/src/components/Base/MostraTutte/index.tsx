import { formatNumero } from "@/utils/format";
import Button from "../Button";
import Lucide from "../Lucide";

interface MostraTutteProps {
  /** Quante voci ha l'elenco intero. */
  totale: number;
  /** true quando l'elenco è mostrato per intero. */
  aperto: boolean;
  onCambia: (aperto: boolean) => void;
  /** Quante voci si vedono da chiuso: con `totale` non oltre questo numero il comando non compare. */
  iniziali: number;
  /** Id dell'elenco che si allunga, per aria-controls. */
  controlla?: string;
  /** Testo da chiuso; predefinito "Mostra tutti (N)". */
  etichettaChiuso?: string;
  /** Testo da aperto; predefinito "Mostra meno". */
  etichettaAperto?: string;
  /** outline (predefinito) sotto un elenco; link dentro una riga di testo. */
  variante?: "outline" | "link";
  className?: string;
}

/**
 * Comando per allungare un elenco tagliato alle prime voci e per riaccorciarlo.
 * Non compare se l'elenco sta tutto nelle voci iniziali.
 */
function MostraTutte({
  totale,
  aperto,
  onCambia,
  iniziali,
  controlla,
  etichettaChiuso,
  etichettaAperto = "Mostra meno",
  variante = "outline",
  className,
}: MostraTutteProps) {
  if (totale <= iniziali) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant={variante === "link" ? "link" : "outline-secondary"}
      aria-expanded={aperto}
      aria-controls={controlla}
      onClick={() => onCambia(!aperto)}
      className={className}
    >
      <Lucide icon={aperto ? "ChevronUp" : "ChevronDown"} aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
      {aperto ? etichettaAperto : (etichettaChiuso ?? `Mostra tutti (${formatNumero(totale)})`)}
    </Button>
  );
}

export default MostraTutte;
