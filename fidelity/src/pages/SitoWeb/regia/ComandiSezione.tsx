import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";

interface ComandiSezioneProps {
  indice: number;
  quante: number;
  onSposta: (indice: number) => void;
  /** Null per le sezioni del volantino, che si nascondono. */
  onElimina: (() => void) | null;
}

/** In fondo a una sezione aperta: per spostarla senza trascinarla, e per eliminarla. */
export function ComandiSezione({ indice, quante, onSposta, onElimina }: ComandiSezioneProps) {
  return (
    <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
      <Button type="button" variant="outline-secondary" size="sm" disabled={indice === 0} onClick={() => onSposta(indice - 1)}>
        <Lucide icon="ArrowUp" aria-hidden="true" className="mr-1.5 h-4 w-4" />
        Sposta su
      </Button>
      <Button type="button" variant="outline-secondary" size="sm" disabled={indice === quante - 1} onClick={() => onSposta(indice + 1)}>
        <Lucide icon="ArrowDown" aria-hidden="true" className="mr-1.5 h-4 w-4" />
        Sposta giù
      </Button>
      {onElimina && (
        <Button type="button" variant="outline-secondary" size="sm" className="ml-auto" onClick={onElimina}>
          <Lucide icon="Trash2" aria-hidden="true" className="mr-1.5 h-4 w-4" />
          Elimina
        </Button>
      )}
    </div>
  );
}
