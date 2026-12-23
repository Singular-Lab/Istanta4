import Lucide from "@/components/Base/Lucide";
import { twMerge } from "@/utils/twMerge";
import { useKeyframeEvents } from "@/context/KeyframeEventContext";
import { memo, useRef } from "react";
import { useDrop, type XYCoord } from "react-dnd";
import type { PageLayoutItem } from "../../../lib/types";
import { useCanvas } from "./contestoCanvas";
import GridItem from "./GridItem";
import { ItemTypes, type BloccoTrascinato } from "./types";

interface DropzoneProps {
  /** pagina: il livello principale; row e col: l'interno di una riga o di una colonna. */
  tipo: "pagina" | "row" | "col";
  /** Id della riga o della colonna; "" per la pagina. */
  idContenitore: string;
  elementi: PageLayoutItem[];
}

/** Posizione in cui finisce un blocco lasciato fra i figli: dopo quelli che il puntatore ha superato. */
function indiceDalPuntatore(contenitore: HTMLElement, puntatore: XYCoord, elementi: PageLayoutItem[], inRiga: boolean) {
  const figli = [...contenitore.querySelectorAll<HTMLElement>(":scope > [data-blocco]")];
  const successivo = figli.find((figlio) => {
    const { left, top, width, height } = figlio.getBoundingClientRect();
    return inRiga ? puntatore.x < left + width / 2 : puntatore.y < top + height / 2;
  });
  const indice = successivo ? elementi.findIndex((elemento) => elemento.id === successivo.dataset.blocco) : -1;
  return indice === -1 ? elementi.length : indice;
}

/** Area in cui si lasciano i blocchi: la pagina intera oppure l'interno di una riga o di una colonna. */
function Dropzone({ tipo, idContenitore, elementi }: DropzoneProps) {
  const { onInserisci, onSpostaNelContenitore } = useCanvas();
  const { isComponentVisible } = useKeyframeEvents();
  const area = useRef<HTMLDivElement>(null);
  const inRiga = tipo === "row";

  const [{ sopra }, drop] = useDrop({
    accept: ItemTypes.ELEMENT,
    // Un blocco lasciato sopra un altro lo gestisce GridItem: qui arriva solo ciò che cade fra i blocchi o nel vuoto
    drop(trascinato: BloccoTrascinato, monitor) {
      const puntatore = monitor.getClientOffset();
      if (monitor.didDrop() || !area.current || !puntatore) return;
      const indice = indiceDalPuntatore(area.current, puntatore, elementi, inRiga);
      if (trascinato.isNew) onInserisci(trascinato.type, idContenitore, indice);
      else onSpostaNelContenitore(trascinato.id, idContenitore, indice);
      return { dropped: true };
    },
    collect: (monitor) => ({ sopra: monitor.isOver({ shallow: true }) && monitor.canDrop() }),
  });
  drop(area);

  // I blocchi ibridi fuori dalla data scelta nella timeline non si vedono
  const vuota = !elementi.some((elemento) => isComponentVisible(elemento.id));

  return (
    <div
      ref={area}
      className={twMerge(
        "transition-colors duration-150",
        tipo === "pagina" && "min-h-[calc(100vh-10rem)] pb-24",
        tipo === "row" && "flex min-h-[6rem] gap-4 border border-dashed border-slate-300 p-3",
        tipo === "col" && "flex min-h-[6rem] flex-col gap-4 border border-dashed border-slate-300 p-3",
        sopra && "bg-primary/5 border-primary"
      )}
    >
      {elementi.map((elemento, indice) => (
        <GridItem
          key={elemento.id}
          elemento={elemento}
          indice={indice}
          idContenitore={idContenitore}
          idPrecedente={elementi[indice - 1]?.id}
          idSuccessivo={elementi[indice + 1]?.id}
          inRiga={inRiga}
        />
      ))}
      {vuota && (
        <div
          className={twMerge(
            "flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-sm text-slate-500",
            tipo === "pagina" ? "min-h-[20rem]" : "min-h-[4rem]"
          )}
        >
          <Lucide icon="SquarePlus" aria-hidden="true" className="h-5 w-5" />
          {tipo === "pagina" ? "Pagina vuota: trascina qui un blocco, oppure sceglilo dal pannello Blocchi" : "Trascina qui un blocco"}
        </div>
      )}
    </div>
  );
}

export default memo(Dropzone);
