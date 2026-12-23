import { $generateHtmlFromNodes, $generateNodesFromDOM } from "@lexical/html";
import {
  $createParagraphNode,
  $createTextNode,
  $isDecoratorNode,
  $isElementNode,
  $isTextNode,
  type ElementNode,
  type LexicalEditor,
  type LexicalNode,
} from "lexical";
import { eFormattato, testoPiano } from "../../../../../lib/testo/testoFormattato";

/** Elementi che l'editor non sa rappresentare: modificando il testo andrebbero persi. */
const ELEMENTI_NON_GESTITI =
  "img, picture, svg, video, audio, iframe, object, embed, canvas, form, input, button, select, textarea";

const leggiDocumento = (html: string) => new DOMParser().parseFromString(html, "text/html");

export function haElementiNonGestiti(html: string): boolean {
  return html.includes("<") && leggiDocumento(html).querySelector(ELEMENTI_NON_GESTITI) !== null;
}

/**
 * Nodi dell'editor da un HTML salvato. La radice accetta solo blocchi: testo ed elementi in linea
 * sciolti finiscono in un paragrafo.
 */
export function $nodiDaHtml(editor: LexicalEditor, html: string): LexicalNode[] {
  const blocchi: LexicalNode[] = [];
  let paragrafo: ElementNode | null = null;
  for (const nodo of $generateNodesFromDOM(editor, leggiDocumento(html))) {
    if (($isElementNode(nodo) || $isDecoratorNode(nodo)) && !nodo.isInline()) {
      paragrafo = null;
      blocchi.push(nodo);
      continue;
    }
    // Spazi e "a capo" fra un blocco e l'altro non sono testo
    if (!paragrafo && $isTextNode(nodo) && nodo.getTextContent().trim() === "") continue;
    if (!paragrafo) {
      paragrafo = $createParagraphNode();
      blocchi.push(paragrafo);
    }
    paragrafo.append(nodo);
  }
  return blocchi;
}

/**
 * HTML del testo, senza le classi che servono solo a disegnarlo nell'editor: chi lo mostra usa la
 * classe testo-formattato. Un testo vuoto è una stringa vuota.
 */
export function $htmlDaNodi(editor: LexicalEditor): string {
  const modello = document.createElement("template");
  modello.innerHTML = $generateHtmlFromNodes(editor, null);
  const contenuto = modello.content;
  if (!contenuto.textContent?.trim() && !contenuto.querySelector("hr, table")) return "";
  contenuto.querySelectorAll("[class]").forEach((elemento) => elemento.removeAttribute("class"));
  return modello.innerHTML;
}

/** Nodi della versione compatta: da un testo semplice nasce un paragrafo per riga. */
export function $nodiDaTesto(editor: LexicalEditor, testo: string): LexicalNode[] {
  if (eFormattato(testo)) return $nodiDaHtml(editor, testo);
  return testo.split(/\r?\n/).map((riga) => {
    const paragrafo = $createParagraphNode();
    return riga ? paragrafo.append($createTextNode(riga)) : paragrafo;
  });
}

const togliInvolucro = (elemento: Element) => elemento.replaceWith(...elemento.childNodes);

function rinomina(elemento: Element, tag: string) {
  const nuovo = document.createElement(tag);
  nuovo.append(...elemento.childNodes);
  elemento.replaceWith(nuovo);
}

const eParagrafoVuoto = (elemento: Element | null): elemento is Element =>
  elemento?.tagName === "P" && !elemento.textContent?.trim();

/**
 * Valore della versione compatta: testo semplice se non c'è formattazione, altrimenti un HTML con i
 * soli paragrafi, grassetti, corsivi, elenchi e collegamenti, senza stili né attributi superflui.
 */
export function $testoDaNodi(editor: LexicalEditor): string {
  const modello = document.createElement("template");
  modello.innerHTML = $htmlDaNodi(editor);
  const contenuto = modello.content;
  contenuto.querySelectorAll("*").forEach((elemento) => {
    Array.from(elemento.attributes).forEach(({ name }) => {
      if (elemento.tagName !== "A" || (name !== "href" && name !== "title")) elemento.removeAttribute(name);
    });
  });
  contenuto.querySelectorAll("span").forEach(togliInvolucro);
  // Lexical scrive <b><strong> e <i><em>: ne basta uno
  for (const [doppio, tag] of [["b", "strong"], ["i", "em"]]) {
    contenuto.querySelectorAll(doppio).forEach((elemento) => {
      if (elemento.querySelector(tag)) togliInvolucro(elemento);
      else rinomina(elemento, tag);
    });
  }
  while (eParagrafoVuoto(contenuto.firstElementChild)) contenuto.firstElementChild.remove();
  while (eParagrafoVuoto(contenuto.lastElementChild)) contenuto.lastElementChild.remove();

  const html = modello.innerHTML;
  if (contenuto.querySelector("strong, em, ul, ol, a")) return html;
  const piano = testoPiano(html);
  // Un testo che comincia come un HTML, per esempio "<p>", va distinto da un HTML vero
  return eFormattato(piano) ? html : piano;
}
