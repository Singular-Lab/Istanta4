import { twMerge } from "@/utils/twMerge";

/**
 * Il segno di una correzione non ancora salvata: un pallino ambra, lo stesso sui campi cambiati,
 * sulla posizione spostata, sui box dell'elenco e nella barra di salvataggio. Sulla pagina del
 * volantino lo stesso colore fa il contorno tratteggiato del box spostato.
 */
export function PuntoDaSalvare({ etichetta = "da salvare", className }: { etichetta?: string; className?: string }) {
  return (
    <span className={twMerge("inline-flex flex-none items-center", className)}>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      <span className="sr-only">{etichetta}</span>
    </span>
  );
}
