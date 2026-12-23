import { $isTextNode, TextNode, type DOMConversionMap, type NodeKey, type SerializedTextNode } from "lexical";

/** Stili del testo che l'editor conserva. */
const STILI_DEL_TESTO = ["background-color", "color", "font-family", "font-size", "font-weight"] as const;

/** Pesi già tradotti da Lexical nel formato grassetto o nel testo normale. */
const PESI_GIA_TRADOTTI = new Set(["bold", "700", "normal", "400"]);

/** Solo lo sfondo di questi elementi è un evidenziatore: quello di una cella o di un paragrafo no. */
const ELEMENTI_IN_LINEA = new Set([
  "A", "B", "CODE", "EM", "FONT", "I", "MARK", "S", "SPAN", "STRONG", "SUB", "SUP", "U",
]);

/** Stile di un testo dai suoi elementi contenitori: vale il valore più vicino al testo. */
function stileDelTesto(testo: Node): string {
  const stile = new Map<string, string>();
  for (let elemento = testo.parentElement; elemento; elemento = elemento.parentElement) {
    for (const nome of STILI_DEL_TESTO) {
      const valore = elemento.style.getPropertyValue(nome);
      if (!valore || stile.has(nome)) continue;
      if (nome === "background-color" && !ELEMENTI_IN_LINEA.has(elemento.tagName)) continue;
      if (nome === "font-weight" && PESI_GIA_TRADOTTI.has(valore)) continue;
      stile.set(nome, valore);
    }
  }
  return Array.from(stile, ([nome, valore]) => `${nome}: ${valore};`).join(" ");
}

/** Testo che, letto dall'HTML, conserva colore, evidenziatore, carattere e dimensione. */
export class ExtendedTextNode extends TextNode {
  constructor(text: string, key?: NodeKey) {
    super(text, key);
  }

  static getType(): string {
    return "extended-text";
  }

  static clone(node: ExtendedTextNode): ExtendedTextNode {
    return new ExtendedTextNode(node.__text, node.__key);
  }

  static importDOM(): DOMConversionMap | null {
    const originale = TextNode.importDOM()?.["#text"];
    if (!originale) return null;
    return {
      "#text": (nodo) => {
        const conversione = originale(nodo);
        if (!conversione) return null;
        return {
          priority: 1,
          conversion: (testo) => {
            const risultato = conversione.conversion(testo);
            const stile = stileDelTesto(testo);
            if (stile && risultato?.node) {
              const nodi = Array.isArray(risultato.node) ? risultato.node : [risultato.node];
              nodi.filter($isTextNode).forEach((nodoTesto) => nodoTesto.setStyle(stile));
            }
            return risultato;
          },
        };
      },
    };
  }

  static importJSON(serializedNode: SerializedTextNode): TextNode {
    return TextNode.importJSON(serializedNode);
  }

  isSimpleText() {
    return this.__type === "extended-text" && this.__mode === 0;
  }

  exportJSON(): SerializedTextNode {
    return { ...super.exportJSON(), type: "extended-text", version: 1 };
  }
}
