import { act } from "@testing-library/react";
import { $createParagraphNode, $createTextNode, $getRoot, type LexicalEditor } from "lexical";

// jsdom non implementa ResizeObserver, usato dai pannelli della barra
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

/** Solo per i test: jsdom non sa scrivere in un'area contenteditable. Sostituisce il testo dell'editor. */
export async function scriviNellEditor(area: HTMLElement, testo: string) {
  const editor = (area as HTMLElement & { __lexicalEditor: LexicalEditor }).__lexicalEditor;
  await act(async () => {
    await new Promise<void>((fatto) =>
      editor.update(() => void $getRoot().clear().append($createParagraphNode().append($createTextNode(testo))), { onUpdate: fatto })
    );
  });
}
