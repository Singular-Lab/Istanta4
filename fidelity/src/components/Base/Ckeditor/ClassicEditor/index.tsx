import { $isListItemNode, $isListNode } from "@lexical/list";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { AutoFocusPlugin } from "@lexical/react/LexicalAutoFocusPlugin";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { HorizontalRulePlugin } from "@lexical/react/LexicalHorizontalRulePlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { TablePlugin } from "@lexical/react/LexicalTablePlugin";
import { $findMatchingParent } from "@lexical/utils";
import {
  $addUpdateTag,
  $createParagraphNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $setSelection,
  CLEAR_HISTORY_COMMAND,
  COMMAND_PRIORITY_EDITOR,
  INDENT_CONTENT_COMMAND,
  IS_BOLD,
  IS_ITALIC,
  KEY_TAB_COMMAND,
  OUTDENT_CONTENT_COMMAND,
} from "lexical";
import { useEffect, useMemo, useRef } from "react";
import { twMerge } from "@/utils/twMerge";
import Alert from "../../Alert";
import { eFormattato } from "../../../../../lib/testo/testoFormattato";
import Barra from "./barra";
import { configurazioneCompatta, configurazioneEditor } from "./configurazione";
import { ExtendedTextNode } from "./ExtendedTextNode";
import { $htmlDaNodi, $nodiDaHtml, $nodiDaTesto, $testoDaNodi, haElementiNonGestiti } from "./html";
import { indirizzoCompleto } from "./indirizzo";

/** Segna gli aggiornamenti che caricano un valore: non sono modifiche dell'operatore. */
const CARICAMENTO = "caricamento";

interface EditorProps {
  value?: string | null;
  /** Riceve l'HTML quando il testo cambia davvero: mai all'apertura o spostando il cursore. */
  onChange?: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  /** Id dell'area di scrittura. */
  id?: string;
  /** Nome dell'area di scrittura per i lettori di schermo. */
  etichetta?: string;
  /**
   * completa: tutti i comandi, con il testo su fondo chiaro come lo vedono i lettori.
   * compatta: grassetto, corsivo, elenchi e collegamenti, per note e istruzioni. Legge anche il testo
   * semplice e lo restituisce tale finché non c'è formattazione.
   */
  versione?: "completa" | "compatta";
  /** Porta il cursore in fondo al testo all'apertura. */
  autoFocus?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

/** Tiene allineati il testo dell'editor e il valore di chi lo usa. */
function Sincronizzazione({ value, onChange, compatta }: { value: string; onChange?: (value: string) => void; compatta: boolean }) {
  const [editor] = useLexicalComposerContext();
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  /** Ultimo valore caricato o comunicato: se `value` è diverso, è cambiato da fuori. */
  const noto = useRef<string | null>(null);
  /** Il valore caricato e lo stesso testo come lo riscrive l'editor: tornare lì non è una modifica. */
  const caricato = useRef({ valore: "", riscritto: "" });

  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState, dirtyElements, dirtyLeaves, tags }) => {
        const caricamento = tags.has(CARICAMENTO);
        // Senza nodi toccati è cambiata solo la selezione
        if (!caricamento && dirtyElements.size === 0 && dirtyLeaves.size === 0) return;
        const html = editorState.read(() => (compatta ? $testoDaNodi(editor) : $htmlDaNodi(editor)));
        if (caricamento) {
          caricato.current.riscritto = html;
          return;
        }
        if (noto.current === null) return;
        const valore = html === caricato.current.riscritto ? caricato.current.valore : html;
        if (valore === noto.current) return;
        noto.current = valore;
        onChangeRef.current?.(valore);
      }),
    [editor, compatta]
  );

  useEffect(() => {
    if (value === noto.current) return;
    noto.current = value;
    caricato.current = { valore: value, riscritto: value };
    editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
    editor.update(
      () => {
        $addUpdateTag(CARICAMENTO);
        const nodi = compatta ? $nodiDaTesto(editor, value) : $nodiDaHtml(editor, value);
        $getRoot()
          .clear()
          .append(...(nodi.length > 0 ? nodi : [$createParagraphNode()]));
        // Senza selezione l'editor non prende il focus né fa scorrere la pagina
        $setSelection(null);
      },
      { tag: "history-merge" }
    );
  }, [editor, value, compatta]);

  return null;
}

function Modificabile({ disabled }: { disabled: boolean }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => editor.setEditable(!disabled), [editor, disabled]);
  return null;
}

/** Toglie dal testo, anche incollato, i formati che la versione compatta non ha. */
function SoloFormatiEssenziali() {
  const [editor] = useLexicalComposerContext();
  useEffect(
    () =>
      editor.registerNodeTransform(ExtendedTextNode, (testo) => {
        const formato = testo.getFormat() & (IS_BOLD | IS_ITALIC);
        if (formato !== testo.getFormat()) testo.setFormat(formato);
        if (testo.getStyle()) testo.setStyle("");
      }),
    [editor]
  );
  return null;
}

/**
 * Tab cambia il rientro solo all'inizio di una voce di elenco. Altrove passa al comando seguente,
 * così chi usa la tastiera può uscire dall'editor (nelle tabelle Tab passa di cella in cella).
 */
function RientroConTab() {
  const [editor] = useLexicalComposerContext();
  useEffect(
    () =>
      editor.registerCommand(
        KEY_TAB_COMMAND,
        (evento) => {
          const selezione = $getSelection();
          if (!$isRangeSelection(selezione) || !selezione.isCollapsed() || selezione.anchor.offset !== 0) return false;
          const nodo = selezione.anchor.getNode();
          const voce = $findMatchingParent(nodo, $isListItemNode);
          if (!$isListItemNode(voce) || !$isListNode(voce.getParent())) return false;
          if (nodo !== voce && voce.getFirstDescendant() !== nodo) return false;
          if (evento.shiftKey && voce.getIndent() === 0) return false;
          evento.preventDefault();
          return editor.dispatchCommand(evento.shiftKey ? OUTDENT_CONTENT_COMMAND : INDENT_CONTENT_COMMAND, undefined);
        },
        COMMAND_PRIORITY_EDITOR
      ),
    [editor]
  );
  return null;
}

/** Editor di testo formattato: legge e restituisce HTML. */
export default function ClassicEditor({
  value,
  onChange,
  disabled = false,
  placeholder = "Inserisci il testo...",
  className,
  id,
  etichetta = "Testo formattato",
  versione = "completa",
  autoFocus = false,
  "aria-invalid": nonValido,
  "aria-describedby": descrizione,
}: EditorProps) {
  const testo = value ?? "";
  const completa = versione === "completa";
  const nonGestiti = useMemo(() => (completa || eFormattato(testo)) && haElementiNonGestiti(testo), [testo, completa]);

  return (
    <LexicalComposer initialConfig={{ ...(completa ? configurazioneEditor : configurazioneCompatta), editable: !disabled }}>
      <div
        className={twMerge(
          "w-full overflow-hidden rounded-control border border-slate-300 bg-white focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15",
          nonValido && "border-danger",
          className
        )}
      >
        <Barra versione={versione} />
        {nonGestiti && (
          <Alert variant="soft-warning" icona="TriangleAlert" className="rounded-none border-0 text-xs">
            Il testo contiene immagini o altri elementi che l&apos;editor non gestisce: modificandolo andrebbero persi.
          </Alert>
        )}
        <div className={twMerge("relative bg-white", completa && "sempre-chiaro", disabled && "opacity-70")}>
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                id={id}
                ariaLabel={etichetta}
                ariaInvalid={nonValido}
                ariaDescribedBy={descrizione}
                className={twMerge(
                  "testo-formattato overflow-x-auto p-3 text-slate-800 outline-none",
                  completa ? "min-h-[200px]" : "min-h-[80px] text-sm"
                )}
                aria-placeholder={placeholder}
                placeholder={
                  <div
                    aria-hidden="true"
                    className={twMerge("pointer-events-none absolute left-3 top-3 select-none text-slate-500", !completa && "text-sm")}
                  >
                    {placeholder}
                  </div>
                }
              />
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
        </div>
      </div>
      <HistoryPlugin />
      <ListPlugin />
      <LinkPlugin validateUrl={indirizzoCompleto} attributes={{ target: "_blank", rel: "noopener noreferrer" }} />
      {completa ? (
        <>
          <TablePlugin />
          <HorizontalRulePlugin />
        </>
      ) : (
        <SoloFormatiEssenziali />
      )}
      <RientroConTab />
      <Modificabile disabled={disabled} />
      <Sincronizzazione value={testo} onChange={onChange} compatta={!completa} />
      {autoFocus && <AutoFocusPlugin />}
    </LexicalComposer>
  );
}
