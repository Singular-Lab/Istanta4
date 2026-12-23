import type { NomeIcona } from "@/components/Base/IconButton";
import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import clsx from "clsx";
import { memo } from "react";
import { useDrag } from "react-dnd";
import { ItemTypes, type BloccoTrascinato } from "./types";

interface DraggableItemProps {
  tipo: string;
  nome: string;
  icona: NomeIcona;
  /** Aggiunge il blocco in fondo alla pagina: l'alternativa al trascinamento. */
  onAggiungi: (tipo: string) => void;
}

/** Un blocco del pannello "Blocchi": si trascina nella pagina o si aggiunge in fondo con un clic. */
function DraggableItem({ tipo, nome, icona, onAggiungi }: DraggableItemProps) {
  const [{ inTrascinamento }, drag] = useDrag({
    type: ItemTypes.ELEMENT,
    item: (): BloccoTrascinato => ({ isNew: true, type: tipo }),
    collect: (monitor) => ({ inTrascinamento: monitor.isDragging() }),
  });

  return (
    <Button
      ref={(nodo: HTMLButtonElement | null) => {
        drag(nodo);
      }}
      type="button"
      variant="outline-secondary"
      onClick={() => onAggiungi(tipo)}
      className={clsx("h-20 flex-col gap-1.5 px-1 text-xs", inTrascinamento && "opacity-40")}
    >
      <Lucide icon={icona} aria-hidden="true" className="h-5 w-5 text-slate-500" />
      {nome}
    </Button>
  );
}

export default memo(DraggableItem);
