import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $deleteTableColumn__EXPERIMENTAL,
  $deleteTableRow__EXPERIMENTAL,
  $insertTableColumn__EXPERIMENTAL,
  $insertTableRow__EXPERIMENTAL,
  $isTableRowNode,
  INSERT_TABLE_COMMAND,
  TableNode,
} from "@lexical/table";
import { $getNearestNodeOfType } from "@lexical/utils";
import { $getSelection } from "lexical";
import { useId, useState } from "react";
import Button from "../../../Button";
import { FormInput, FormLabel } from "../../../Form";
import { Menu } from "../../../Headless";
import IconButton from "../../../IconButton";
import PannelloBarra from "./PannelloBarra";

const MASSIMO = 20;
const entroLimiti = (numero: number) => Math.min(MASSIMO, Math.max(1, Math.round(numero) || 1));

function $tabellaAttuale(): TableNode | null {
  const nodo = $getSelection()?.getNodes()[0];
  return nodo ? $getNearestNodeOfType(nodo, TableNode) : null;
}

/** Elimina la riga o la colonna del cursore; con l'ultima se ne va la tabella intera. */
function $elimina(cosa: "riga" | "colonna") {
  const tabella = $tabellaAttuale();
  if (!tabella) return;
  const primaRiga = tabella.getFirstChild();
  const rimaste = cosa === "riga" ? tabella.getChildrenSize() : $isTableRowNode(primaRiga) ? primaRiga.getChildrenSize() : 0;
  if (rimaste <= 1) tabella.remove();
  else if (cosa === "riga") $deleteTableRow__EXPERIMENTAL();
  else $deleteTableColumn__EXPERIMENTAL();
}

const AZIONI: { etichetta: string; esegui: () => void }[] = [
  { etichetta: "Aggiungi riga sopra", esegui: () => $insertTableRow__EXPERIMENTAL(false) },
  { etichetta: "Aggiungi riga sotto", esegui: () => $insertTableRow__EXPERIMENTAL(true) },
  { etichetta: "Aggiungi colonna a sinistra", esegui: () => $insertTableColumn__EXPERIMENTAL(false) },
  { etichetta: "Aggiungi colonna a destra", esegui: () => $insertTableColumn__EXPERIMENTAL(true) },
  { etichetta: "Elimina riga", esegui: () => $elimina("riga") },
  { etichetta: "Elimina colonna", esegui: () => $elimina("colonna") },
  { etichetta: "Elimina tabella", esegui: () => $tabellaAttuale()?.remove() },
];

function NuovaTabella({ chiudi }: { chiudi: () => void }) {
  const [editor] = useLexicalComposerContext();
  const id = useId();
  const [righe, setRighe] = useState("3");
  const [colonne, setColonne] = useState("3");
  const inserisci = () => {
    chiudi();
    editor.dispatchCommand(INSERT_TABLE_COMMAND, {
      rows: String(entroLimiti(Number(righe))),
      columns: String(entroLimiti(Number(colonne))),
      includeHeaders: { rows: true, columns: false },
    });
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <FormLabel htmlFor={`${id}-righe`}>Righe</FormLabel>
          <FormInput id={`${id}-righe`} type="number" min={1} max={MASSIMO} formInputSize="sm" value={righe} onChange={(e) => setRighe(e.target.value)} />
        </div>
        <div>
          <FormLabel htmlFor={`${id}-colonne`}>Colonne</FormLabel>
          <FormInput id={`${id}-colonne`} type="number" min={1} max={MASSIMO} formInputSize="sm" value={colonne} onChange={(e) => setColonne(e.target.value)} />
        </div>
      </div>
      <Button size="sm" variant="primary" className="w-full" onClick={inserisci}>
        Inserisci tabella
      </Button>
    </div>
  );
}

/** Fuori da una tabella la inserisce; dentro, ne cambia righe e colonne. */
export default function ComandiTabella({ inTabella, disabled }: { inTabella: boolean; disabled?: boolean }) {
  const [editor] = useLexicalComposerContext();
  if (!inTabella) {
    return (
      <PannelloBarra icona="Table" etichetta="Inserisci tabella" disabled={disabled}>
        {(chiudi) => <NuovaTabella chiudi={chiudi} />}
      </PannelloBarra>
    );
  }
  return (
    <Menu>
      <Menu.Button as={IconButton} icona="Table" etichetta="Modifica tabella" misura="sm" premuto disabled={disabled} />
      <Menu.Items placement="bottom-start" className="w-56 text-sm">
        {AZIONI.map(({ etichetta, esegui }) => (
          <Menu.Item key={etichetta} onClick={() => editor.update(esegui)}>
            {etichetta}
          </Menu.Item>
        ))}
      </Menu.Items>
    </Menu>
  );
}
