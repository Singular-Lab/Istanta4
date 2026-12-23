import { GRUPPI_BLOCCHI } from "../blocchi";
import DraggableItem from "../DraggableItem";

/** I blocchi da mettere nella pagina, raggruppati per uso. */
function PannelloBlocchi({ onAggiungi }: { onAggiungi: (tipo: string) => void }) {
  return (
    <div className="space-y-5">
      <p className="text-xs text-slate-500">Trascina un blocco nella pagina, oppure fai clic per aggiungerlo in fondo.</p>
      {GRUPPI_BLOCCHI.map((gruppo) => (
        <section key={gruppo.titolo}>
          <h3 className="title-card mb-2">{gruppo.titolo}</h3>
          <div className="grid grid-cols-3 gap-2">
            {gruppo.blocchi.map((blocco) => (
              <DraggableItem key={blocco.tipo} {...blocco} onAggiungi={onAggiungi} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default PannelloBlocchi;
