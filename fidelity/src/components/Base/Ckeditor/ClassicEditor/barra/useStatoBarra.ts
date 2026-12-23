import { $isLinkNode, LinkNode } from "@lexical/link";
import { $isListNode, ListNode } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $isHeadingNode, $isQuoteNode } from "@lexical/rich-text";
import { $getSelectionStyleValueForProperty } from "@lexical/selection";
import { $isTableSelection, TableCellNode } from "@lexical/table";
import { $findMatchingParent, $getNearestNodeOfType, mergeRegister } from "@lexical/utils";
import {
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isRootNode,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_LOW,
  type ElementFormatType,
  type LexicalNode,
  type TextFormatType,
} from "lexical";
import { useEffect, useState } from "react";
import { aEsadecimale } from "./colori";

export type TipoTesto = "paragrafo" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "citazione" | "puntato" | "numerato";

const FORMATI = ["bold", "italic", "underline", "strikethrough", "subscript", "superscript"] as const satisfies TextFormatType[];
export type FormatoTesto = (typeof FORMATI)[number];

const STATO_INIZIALE = {
  tipo: "paragrafo" as TipoTesto,
  formati: "",
  allineamento: "left" as ElementFormatType,
  /** Vuoti quando il testo non ha uno stile proprio. */
  colore: "",
  evidenziatore: "",
  dimensione: "",
  inTabella: false,
  /** Indirizzo e titolo del collegamento in cui si trova il cursore. */
  collegamento: null as string | null,
};
export type StatoBarra = typeof STATO_INIZIALE;

export const haFormato = (stato: StatoBarra, formato: FormatoTesto) => stato.formati.split(" ").includes(formato);

function $tipoDi(nodo: LexicalNode): TipoTesto {
  const elenco = $getNearestNodeOfType(nodo, ListNode);
  if ($isListNode(elenco)) return elenco.getListType() === "number" ? "numerato" : "puntato";
  const blocco = $findMatchingParent(nodo, (n) => $isElementNode(n) && !n.isInline());
  if ($isHeadingNode(blocco)) return blocco.getTag();
  return $isQuoteNode(blocco) ? "citazione" : "paragrafo";
}

function $leggiStato(): StatoBarra | null {
  const selezione = $getSelection();
  if (!$isRangeSelection(selezione) && !$isTableSelection(selezione)) return null;
  // Selezionando tutto, l'ancora può essere la radice: vale il primo nodo selezionato
  const ancora = selezione.anchor.getNode();
  const nodo = $isRootNode(ancora) ? (ancora.getChildAtIndex(selezione.anchor.offset) ?? ancora) : ancora;
  const blocco = $findMatchingParent(nodo, (n) => $isElementNode(n) && !n.isInline());
  const collegamento = $getNearestNodeOfType(nodo, LinkNode);
  const stile = (nome: string) => $getSelectionStyleValueForProperty(selezione, nome, "");
  return {
    tipo: $tipoDi(nodo),
    formati: FORMATI.filter((formato) => selezione.hasFormat(formato)).join(" "),
    allineamento: ($isElementNode(blocco) && blocco.getFormatType()) || "left",
    colore: aEsadecimale(stile("color")),
    evidenziatore: aEsadecimale(stile("background-color")),
    dimensione: stile("font-size"),
    inTabella: $getNearestNodeOfType(nodo, TableCellNode) !== null,
    collegamento: $isLinkNode(collegamento) ? collegamento.getURL() : null,
  };
}

const uguali = (a: StatoBarra, b: StatoBarra) =>
  (Object.keys(a) as (keyof StatoBarra)[]).every((chiave) => a[chiave] === b[chiave]);

/** Formattazione del punto in cui si trova il cursore, e disponibilità di Annulla e Ripeti. */
export function useStatoBarra() {
  const [editor] = useLexicalComposerContext();
  const [stato, setStato] = useState(STATO_INIZIALE);
  const [annullabile, setAnnullabile] = useState(false);
  const [ripetibile, setRipetibile] = useState(false);

  useEffect(
    () =>
      mergeRegister(
        editor.registerUpdateListener(({ editorState }) => {
          const nuovo = editorState.read($leggiStato);
          if (nuovo) setStato((attuale) => (uguali(attuale, nuovo) ? attuale : nuovo));
        }),
        editor.registerCommand(CAN_UNDO_COMMAND, (valore) => (setAnnullabile(valore), false), COMMAND_PRIORITY_LOW),
        editor.registerCommand(CAN_REDO_COMMAND, (valore) => (setRipetibile(valore), false), COMMAND_PRIORITY_LOW)
      ),
    [editor]
  );

  return { stato, annullabile, ripetibile };
}
