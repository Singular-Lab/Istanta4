import { RigaEspandibile } from "@/components/Base/Espandibile";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import StatusBadge from "@/components/Base/StatusBadge";
import { twMerge } from "@/utils/twMerge";
import type { DragEvent, KeyboardEvent, ReactNode } from "react";
import { ICONA_BLOCCO, PERCHE_NON_SI_VEDE } from "./etichette";
import { fondoCapitolo, testoTrattenute, type SezioneRegia } from "./sezioni";

/** Il tassello di una sezione: la sua scritta sul suo colore, o l'icona di un blocco. */
function Tassello({ sezione, scritta, spento }: { sezione: SezioneRegia; scritta: string | null; /** Solo lui: il nome deve restare leggibile. */ spento: boolean }) {
  const { capitolo, trovato } = sezione;
  return (
    <span
      aria-hidden="true"
      className={twMerge("flex h-11 w-20 flex-none items-center justify-center overflow-hidden rounded-md bg-slate-100 p-1.5 text-slate-500", spento && "opacity-50")}
      style={{ backgroundColor: capitolo && fondoCapitolo(capitolo) }}
    >
      {trovato && <Lucide icon={ICONA_BLOCCO[trovato.blocco.tipo]} className="h-5 w-5" />}
      {scritta && <img src={scritta} alt="" draggable={false} className="max-h-full max-w-full object-contain" />}
    </span>
  );
}

const perche = ({ problema, nonSiVede, trovato, trattenute }: SezioneRegia): string | null => {
  if (problema) return `Da completare: ${problema}`;
  if (!nonSiVede) return trattenute.length > 0 ? `${testoTrattenute(trattenute)}: ${trattenute.length === 1 ? "era" : "erano"} in una sezione nascosta o riservata` : null;
  return nonSiVede === "vuoto" && trovato ? "Nessuna offerta così in questo giorno" : PERCHE_NON_SI_VEDE[nonSiVede];
};

interface RigaSezioneProps {
  sezione: SezioneRegia;
  /** L'immagine della scritta del volantino; null se si scrive il nome. */
  scritta: string | null;
  aperta: boolean;
  onApri: (apri: boolean) => void;
  /** Solo per le sezioni del volantino: un blocco si elimina. */
  onNascondi: (() => void) | null;
  /** La posizione, per la tastiera. */
  posizione: string;
  onTasto: (evento: KeyboardEvent) => void;
  onAfferra: (evento: DragEvent<HTMLElement>) => void;
  onLascia: () => void;
  children: ReactNode;
}

/** Una sezione nell'elenco: si trascina o si sposta con le frecce, si nasconde, si apre per cambiarla. */
export function RigaSezione({ sezione, scritta, aperta, onApri, onNascondi, posizione, onTasto, onAfferra, onLascia, children }: RigaSezioneProps) {
  const { id, nome, dettaglio, nonSiVede, problema, trattenute, scritta: testoScritta } = sezione;
  const idImpostazioni = `sezione-${id}`;
  const motivo = perche(sezione);
  const daGuardare = problema !== null || nonSiVede === "da-decidere" || (nonSiVede === null && trattenute.length > 0);
  const nascosta = nonSiVede === "nascosto";

  return (
    <>
      <div draggable onDragStart={onAfferra} onDragEnd={onLascia} className="flex items-center gap-1 pr-2">
        <IconButton
          icona="GripVertical"
          etichetta={`Sposta ${nome}: trascina, o usa le frecce su e giù. ${posizione}`}
          suggerimento={false}
          misura="sm"
          data-maniglia={id}
          onKeyDown={onTasto}
          className="ml-1 cursor-grab active:cursor-grabbing"
        />
        <RigaEspandibile aperto={aperta} onCambia={onApri} controlla={idImpostazioni} freccia="fine" className="min-w-0 flex-1 rounded-control py-2.5 pr-2">
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <Tassello sezione={sezione} scritta={scritta} spento={nascosta} />
            <span className="min-w-0 flex-1">
              <span className={twMerge("block truncate text-sm font-medium", nascosta ? "text-slate-500" : "text-slate-800")}>{nome}</span>
              {dettaglio && <span className="block truncate text-xs text-slate-500">{dettaglio}</span>}
              {testoScritta && (
                <StatusBadge
                  className="mt-1"
                  {...(testoScritta === "da-confermare" ? { tono: "warning", etichetta: "Scritta da confermare" } : { tono: "success", etichetta: "Scritta confermata" })}
                />
              )}
            </span>
          </span>
        </RigaEspandibile>
        {onNascondi ? (
          <IconButton icona={nascosta ? "EyeOff" : "Eye"} etichetta={nascosta ? `Rimetti ${nome}` : `Nascondi ${nome}`} suggerimento="left" onClick={onNascondi} />
        ) : (
          <span className="w-8 flex-none" />
        )}
      </div>
      {motivo && !nascosta && (
        <p className={twMerge("flex items-start gap-1.5 pb-2.5 pl-10 pr-3 text-xs", daGuardare ? "text-amber-700 dark:text-amber-300" : "text-slate-500")}>
          <Lucide icon={daGuardare ? "TriangleAlert" : "EyeOff"} aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 flex-none" />
          <span>{motivo}</span>
        </p>
      )}
      {aperta && (
        <div id={idImpostazioni} className="flex flex-col gap-5 border-t border-slate-100 bg-slate-50 px-4 py-4">
          {children}
        </div>
      )}
    </>
  );
}
