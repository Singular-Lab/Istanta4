import Button from "@/components/Base/Button";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import TestoTroncato from "@/components/Base/TestoTroncato";
import { PermissionGate } from "@/components/PermissionGate";
import { PERMISSIONS } from "@/constants/permissions";
import SelettoreTema from "@/themes/Echo/SelettoreTema";

interface BarraEditorProps {
  nome: string;
  /** Area e canale del workspace, se noti. */
  ambito: string;
  modificato: boolean;
  salvataggioInCorso: boolean;
  annullaPossibile: boolean;
  ripetiPossibile: boolean;
  onAnnulla: () => void;
  onRipeti: () => void;
  onSalva: () => void;
}

/** La barra in alto dell'editor: quale workspace si sta modificando, Annulla, Ripeti e Salva. */
function BarraEditor(props: BarraEditorProps) {
  return (
    <header className="flex h-14 flex-none items-center gap-3 border-b border-slate-200 bg-white px-3">
      {/* Un link vero, non una navigazione interna: con modifiche non salvate il browser chiede conferma */}
      <Button as="a" href="/webliant/workspace" className="border-transparent px-2 text-slate-600 hover:bg-slate-100">
        <Lucide icon="ChevronLeft" aria-hidden="true" className="mr-1 h-4 w-4" />
        Workspace
      </Button>
      <div className="h-6 w-px bg-slate-200" />
      <h1 className="title-section min-w-0">
        <TestoTroncato testo={props.nome} />
      </h1>
      {props.ambito && <span className="flex-none text-sm text-slate-500">{props.ambito}</span>}

      <div className="ml-auto flex flex-none items-center gap-1">
        <span role="status" className="mr-2 text-sm text-slate-500">
          {props.modificato ? "Modifiche non salvate" : ""}
        </span>
        <IconButton icona="Undo2" etichetta="Annulla" misura="lg" suggerimento="bottom" onClick={props.onAnnulla} disabled={!props.annullaPossibile} />
        <IconButton icona="Redo2" etichetta="Ripeti" misura="lg" suggerimento="bottom" onClick={props.onRipeti} disabled={!props.ripetiPossibile} />
        <SelettoreTema variante="ghost" />
        <PermissionGate permission={PERMISSIONS.WEBPLIANT.CONFIGURA} mode="disable">
          <Button type="button" variant="primary" className="ml-2 h-9" onClick={props.onSalva} loading={props.salvataggioInCorso}>
            Salva
          </Button>
        </PermissionGate>
      </div>
    </header>
  );
}

export default BarraEditor;
