import { LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import type { InitialConfigType } from "@lexical/react/LexicalComposer";
import { HorizontalRuleNode } from "@lexical/react/LexicalHorizontalRuleNode";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { TableCellNode, TableNode, TableRowNode } from "@lexical/table";
import { ParagraphNode, TextNode } from "lexical";
import { ExtendedTextNode } from "./ExtendedTextNode";

const NODI_ESSENZIALI: InitialConfigType["nodes"] = [
  ParagraphNode,
  ExtendedTextNode,
  ListNode,
  ListItemNode,
  LinkNode,
  {
    replace: TextNode,
    with: (node: TextNode) => new ExtendedTextNode(node.__text),
    withKlass: ExtendedTextNode,
  },
];

export const configurazioneEditor: InitialConfigType = {
  namespace: "Editor di testo",
  nodes: [
    ...NODI_ESSENZIALI,
    HeadingNode,
    QuoteNode,
    TableNode,
    TableCellNode,
    TableRowNode,
    HorizontalRuleNode,
  ],
  onError(errore) {
    // Lexical ripristina da sé l'ultimo stato valido: l'errore arriva al gestore globale del browser
    reportError(errore);
  },
  // Solo ciò che nell'editor non ha un tag proprio: il resto lo disegna la classe testo-formattato
  theme: {
    tableCellSelected: "bg-primary/20",
    text: {
      bold: "font-bold",
      italic: "italic",
      strikethrough: "line-through",
      underline: "underline",
      underlineStrikethrough: "[text-decoration:underline_line-through]",
    },
  },
};

/** Senza titoli, tabelle e linee: incollandoli nella versione compatta diventano paragrafi. */
export const configurazioneCompatta: InitialConfigType = {
  ...configurazioneEditor,
  namespace: "Editor di testo compatto",
  nodes: NODI_ESSENZIALI,
};
