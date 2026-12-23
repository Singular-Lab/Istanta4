import {
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
} from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { INSERT_HORIZONTAL_RULE_COMMAND } from "@lexical/react/LexicalHorizontalRuleNode";
import { useLexicalEditable } from "@lexical/react/useLexicalEditable";
import { $createHeadingNode, $createQuoteNode } from "@lexical/rich-text";
import { $patchStyleText, $setBlocksType } from "@lexical/selection";
import {
  $createParagraphNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  type ElementFormatType,
  type LexicalCommand,
} from "lexical";
import type { ComponentProps } from "react";
import { FormSelect } from "../../../Form";
import { Menu } from "../../../Headless";
import IconButton, { type NomeIcona } from "../../../IconButton";
import Lucide from "../../../Lucide";
import ComandiTabella from "./ComandiTabella";
import PannelloCollegamento from "./PannelloCollegamento";
import SceltaColore from "./SceltaColore";
import { haFormato, useStatoBarra, type FormatoTesto, type TipoTesto } from "./useStatoBarra";

const TIPI: Record<TipoTesto, string> = {
  paragrafo: "Paragrafo",
  h1: "Titolo 1",
  h2: "Titolo 2",
  h3: "Titolo 3",
  h4: "Titolo 4",
  h5: "Titolo 5",
  h6: "Titolo 6",
  citazione: "Citazione",
  puntato: "Elenco puntato",
  numerato: "Elenco numerato",
};

const ALLINEAMENTI: { valore: ElementFormatType; etichetta: string; icona: NomeIcona }[] = [
  { valore: "left", etichetta: "Allinea a sinistra", icona: "TextAlignStart" },
  { valore: "center", etichetta: "Centra", icona: "TextAlignCenter" },
  { valore: "right", etichetta: "Allinea a destra", icona: "TextAlignEnd" },
  { valore: "justify", etichetta: "Giustifica", icona: "TextAlignJustify" },
];

const DIMENSIONI = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 96].map((numero) => `${numero}px`);

/** Il focus resta nel testo quando si preme un comando con il mouse. */
const Comando = (props: Omit<ComponentProps<typeof IconButton>, "misura">) => (
  <IconButton misura="sm" onMouseDown={(evento) => evento.preventDefault()} {...props} />
);

const Gruppo = ({ children }: { children: React.ReactNode }) => (
  <div className="flex items-center gap-0.5 border-r border-slate-200 pr-1 last:border-r-0 last:pr-0">{children}</div>
);

function $togliFormattazione() {
  const selezione = $getSelection();
  if (!selezione) return;
  if ($isRangeSelection(selezione) && selezione.isCollapsed()) {
    selezione.format = 0;
    selezione.setStyle("");
    return;
  }
  selezione.extract().filter($isTextNode).forEach((testo) => testo.setFormat(0).setStyle(""));
}

function $impostaTipo(tipo: Exclude<TipoTesto, "puntato" | "numerato">) {
  $setBlocksType($getSelection(), () => {
    if (tipo === "paragrafo") return $createParagraphNode();
    return tipo === "citazione" ? $createQuoteNode() : $createHeadingNode(tipo);
  });
}

/** Comandi dell'editor: mostrano la formattazione del punto in cui si trova il cursore. */
export default function Barra({ versione }: { versione: "completa" | "compatta" }) {
  const [editor] = useLexicalComposerContext();
  const attiva = useLexicalEditable();
  const { stato, annullabile, ripetibile } = useStatoBarra();
  const completa = versione === "completa";

  /** Esegue un comando; se il cursore non è mai stato nel testo, vale dalla fine. */
  const esegui = (azione: () => void) =>
    editor.update(() => {
      if (!$getSelection()) $getRoot().selectEnd();
      azione();
    });
  const invia = <T,>(comando: LexicalCommand<T>, valore: T) =>
    esegui(() => {
      editor.dispatchCommand(comando, valore);
    });

  const cambiaElenco = (tipo: "puntato" | "numerato") => {
    if (stato.tipo === tipo) invia(REMOVE_LIST_COMMAND, undefined);
    else invia(tipo === "puntato" ? INSERT_UNORDERED_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND, undefined);
  };
  const cambiaTipo = (tipo: TipoTesto) => {
    if (tipo === stato.tipo) return;
    if (tipo === "puntato" || tipo === "numerato") cambiaElenco(tipo);
    else esegui(() => $impostaTipo(tipo));
  };
  const cambiaStile = (nome: string, valore: string | null) =>
    esegui(() => {
      const selezione = $getSelection();
      if (selezione) $patchStyleText(selezione, { [nome]: valore });
    });
  const cambiaRientro = (comando: typeof INDENT_CONTENT_COMMAND) => invia(comando, undefined);

  const formato = (tipo: FormatoTesto, icona: NomeIcona, etichetta: string) => (
    <Comando
      icona={icona}
      etichetta={etichetta}
      premuto={haFormato(stato, tipo)}
      disabled={!attiva}
      onClick={() => invia(FORMAT_TEXT_COMMAND, tipo)}
    />
  );
  const elenco = (tipo: "puntato" | "numerato", icona: NomeIcona) => (
    <Comando icona={icona} etichetta={TIPI[tipo]} premuto={stato.tipo === tipo} disabled={!attiva} onClick={() => cambiaElenco(tipo)} />
  );
  const allineamento = ALLINEAMENTI.find(({ valore }) => valore === stato.allineamento) ?? ALLINEAMENTI[0];
  const altri: { etichetta: string; icona: NomeIcona; formato?: FormatoTesto; azione: () => void }[] = [
    { etichetta: "Barrato", icona: "Strikethrough", formato: "strikethrough", azione: () => invia(FORMAT_TEXT_COMMAND, "strikethrough") },
    { etichetta: "Pedice", icona: "Subscript", formato: "subscript", azione: () => invia(FORMAT_TEXT_COMMAND, "subscript") },
    { etichetta: "Apice", icona: "Superscript", formato: "superscript", azione: () => invia(FORMAT_TEXT_COMMAND, "superscript") },
    { etichetta: "Aumenta rientro", icona: "ListIndentIncrease", azione: () => cambiaRientro(INDENT_CONTENT_COMMAND) },
    { etichetta: "Diminuisci rientro", icona: "ListIndentDecrease", azione: () => cambiaRientro(OUTDENT_CONTENT_COMMAND) },
    { etichetta: "Riga orizzontale", icona: "Minus", azione: () => invia(INSERT_HORIZONTAL_RULE_COMMAND, undefined) },
    { etichetta: "Togli formattazione", icona: "RemoveFormatting", azione: () => esegui($togliFormattazione) },
  ];

  return (
    <div
      role="toolbar"
      aria-label="Formattazione del testo"
      className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 p-1.5"
    >
      <Gruppo>
        <Comando icona="Undo" etichetta="Annulla" disabled={!attiva || !annullabile} onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)} />
        <Comando icona="Redo" etichetta="Ripeti" disabled={!attiva || !ripetibile} onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)} />
      </Gruppo>
      {completa && (
        <Gruppo>
          <FormSelect
            formSelectSize="sm"
            className="w-32"
            aria-label="Tipo di testo"
            disabled={!attiva}
            value={stato.tipo}
            onChange={(evento) => cambiaTipo(evento.target.value as TipoTesto)}
          >
            {Object.entries(TIPI).map(([tipo, nome]) => (
              <option key={tipo} value={tipo}>
                {nome}
              </option>
            ))}
          </FormSelect>
          <FormSelect
            formSelectSize="sm"
            className="w-24"
            aria-label="Dimensione del testo"
            disabled={!attiva}
            value={stato.dimensione}
            onChange={(evento) => cambiaStile("font-size", evento.target.value || null)}
          >
            <option value="">Normale</option>
            {stato.dimensione && !DIMENSIONI.includes(stato.dimensione) && <option value={stato.dimensione}>{stato.dimensione}</option>}
            {DIMENSIONI.map((dimensione) => (
              <option key={dimensione} value={dimensione}>
                {dimensione}
              </option>
            ))}
          </FormSelect>
        </Gruppo>
      )}
      <Gruppo>
        {formato("bold", "Bold", "Grassetto")}
        {formato("italic", "Italic", "Corsivo")}
        {completa && formato("underline", "Underline", "Sottolineato")}
        {completa && (
          <>
            <SceltaColore
              icona="Baseline"
              etichetta="Colore del testo"
              nessuno="Colore predefinito"
              colore={stato.colore}
              disabled={!attiva}
              onScelta={(colore) => cambiaStile("color", colore)}
            />
            <SceltaColore
              icona="Highlighter"
              etichetta="Evidenziatore"
              nessuno="Nessun evidenziatore"
              colore={stato.evidenziatore}
              disabled={!attiva}
              onScelta={(colore) => cambiaStile("background-color", colore)}
            />
          </>
        )}
      </Gruppo>
      <Gruppo>
        {elenco("puntato", "List")}
        {elenco("numerato", "ListOrdered")}
        {completa && (
          <Menu>
            <Menu.Button
              as={IconButton}
              icona={allineamento.icona}
              etichetta={`Allineamento: ${allineamento.etichetta.toLowerCase()}`}
              misura="sm"
              disabled={!attiva}
            />
            <Menu.Items placement="bottom-start" className="w-48 text-sm">
              {ALLINEAMENTI.map(({ valore, etichetta, icona }) => (
                <Menu.Item key={valore} onClick={() => invia(FORMAT_ELEMENT_COMMAND, valore)}>
                  <Lucide icon={icona} aria-hidden="true" className="mr-2 h-4 w-4" />
                  {etichetta}
                </Menu.Item>
              ))}
            </Menu.Items>
          </Menu>
        )}
      </Gruppo>
      <Gruppo>
        <PannelloCollegamento stato={stato} disabled={!attiva} />
        {completa && <ComandiTabella inTabella={stato.inTabella} disabled={!attiva} />}
        {completa && (
          <Menu>
            <Menu.Button as={IconButton} icona="Ellipsis" etichetta="Altri comandi" misura="sm" disabled={!attiva} />
            <Menu.Items placement="bottom-end" className="w-56 text-sm">
              {altri.map(({ etichetta, icona, formato: tipo, azione }) => (
                <Menu.Item
                  key={etichetta}
                  onClick={azione}
                >
                  <Lucide icon={icona} aria-hidden="true" className="mr-2 h-4 w-4" />
                  <span className="flex-1">{etichetta}</span>
                  {tipo && haFormato(stato, tipo) && (
                    <>
                      <span className="sr-only">, attivo</span>
                      <Lucide icon="Check" aria-hidden="true" className="h-4 w-4" />
                    </>
                  )}
                </Menu.Item>
              ))}
            </Menu.Items>
          </Menu>
        )}
      </Gruppo>
    </div>
  );
}
