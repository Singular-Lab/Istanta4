import { $createLinkNode, $isLinkNode, $toggleLink, LinkNode } from "@lexical/link";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $getNearestNodeOfType } from "@lexical/utils";
import { $createTextNode, $getSelection, $isRangeSelection, $isTextNode, type RangeSelection } from "lexical";
import { useId, useState, type KeyboardEvent } from "react";
import Button from "../../../Button";
import { FormErrore, FormInput, FormLabel } from "../../../Form";
import { normalizzaIndirizzo } from "../indirizzo";
import PannelloBarra from "./PannelloBarra";
import type { StatoBarra } from "./useStatoBarra";

/** Il collegamento che contiene tutta la selezione, o il cursore. */
function $collegamentoDi(selezione: RangeSelection): LinkNode | null {
  const inizio = $getNearestNodeOfType(selezione.anchor.getNode(), LinkNode);
  const fine = $getNearestNodeOfType(selezione.focus.getNode(), LinkNode);
  return $isLinkNode(inizio) && inizio.is(fine) ? inizio : null;
}

/** Testo che diventerà il collegamento; null se è su più righe e non si può cambiare in un campo. */
function $testoAttuale(): string | null {
  const selezione = $getSelection();
  if (!$isRangeSelection(selezione)) return "";
  const testo = ($collegamentoDi(selezione) ?? selezione).getTextContent();
  return testo.includes("\n") ? null : testo;
}

/** Cambia il testo visibile di un collegamento, con la formattazione del suo inizio. */
function $cambiaTesto(collegamento: LinkNode, testo: string) {
  const vecchi = collegamento.getChildren();
  const primo = collegamento.getFirstDescendant();
  const nuovo = $createTextNode(testo);
  if ($isTextNode(primo)) nuovo.setFormat(primo.getFormat()).setStyle(primo.getStyle());
  // Prima il testo nuovo e il cursore: un collegamento rimasto vuoto verrebbe eliminato
  collegamento.append(nuovo);
  nuovo.selectEnd();
  vecchi.forEach((nodo) => nodo.remove());
}

function Contenuto({ stato, chiudi }: { stato: StatoBarra; chiudi: () => void }) {
  const [editor] = useLexicalComposerContext();
  const id = useId();
  const [indirizzo, setIndirizzo] = useState(stato.collegamento ?? "");
  const [iniziale] = useState(() => editor.getEditorState().read($testoAttuale));
  const [testo, setTesto] = useState(iniziale ?? "");
  const [errore, setErrore] = useState("");

  const applica = () => {
    const url = normalizzaIndirizzo(indirizzo);
    if (!url) {
      setErrore("Indirizzo non valido: scrivi una pagina web, un'email o un telefono (tel:).");
      return;
    }
    const attributi = { target: "_blank", rel: "noopener noreferrer" };
    const visibile = testo.trim() || indirizzo.trim();
    const cambiato = iniziale !== null && testo !== iniziale;
    chiudi();
    editor.update(() => {
      const selezione = $getSelection();
      if (!$isRangeSelection(selezione)) return;
      const attuale = $collegamentoDi(selezione);
      if (attuale) {
        attuale.setURL(url);
        if (cambiato) $cambiaTesto(attuale, visibile);
      } else if (selezione.isCollapsed()) {
        const nodo = $createTextNode(visibile).setFormat(selezione.format).setStyle(selezione.style);
        selezione.insertNodes([$createLinkNode(url, attributi).append(nodo)]);
      } else {
        // Un testo nuovo sostituisce tutta la selezione: prima si sciolgono i collegamenti che tocca
        if (cambiato) $toggleLink(null);
        $toggleLink(url, attributi);
        const primo = selezione.getNodes().find($isTextNode);
        const nuovo = primo && $getNearestNodeOfType(primo, LinkNode);
        if (cambiato && $isLinkNode(nuovo)) $cambiaTesto(nuovo, visibile);
      }
    });
  };

  const togli = () => {
    chiudi();
    editor.update(() => {
      const selezione = $getSelection();
      if (!$isRangeSelection(selezione)) return;
      const attuale = $getNearestNodeOfType(selezione.anchor.getNode(), LinkNode);
      if (!selezione.isCollapsed() || !$isLinkNode(attuale)) {
        $toggleLink(null);
        return;
      }
      attuale.getChildren().forEach((figlio) => attuale.insertBefore(figlio));
      attuale.remove();
    });
  };

  // L'editor può stare dentro un form: Invio applica il collegamento senza inviarlo
  const conInvio = (evento: KeyboardEvent) => {
    if (evento.key !== "Enter") return;
    evento.preventDefault();
    applica();
  };

  return (
    <div className="space-y-3">
      <div>
        <FormLabel htmlFor={`${id}-indirizzo`}>Indirizzo</FormLabel>
        <FormInput
          id={`${id}-indirizzo`}
          type="text"
          inputMode="url"
          formInputSize="sm"
          placeholder="www.esempio.it"
          value={indirizzo}
          aria-invalid={errore !== ""}
          aria-describedby={errore ? `${id}-errore` : undefined}
          onChange={(evento) => {
            setIndirizzo(evento.target.value);
            setErrore("");
          }}
          onKeyDown={conInvio}
        />
        <FormErrore id={`${id}-errore`} role="alert">
          {errore}
        </FormErrore>
      </div>
      {iniziale !== null && (
        <div>
          <FormLabel htmlFor={`${id}-testo`}>Testo da mostrare</FormLabel>
          <FormInput
            id={`${id}-testo`}
            type="text"
            formInputSize="sm"
            placeholder="Se vuoto si vede l'indirizzo"
            value={testo}
            onChange={(evento) => setTesto(evento.target.value)}
            onKeyDown={conInvio}
          />
        </div>
      )}
      <div className="flex justify-end gap-2">
        {stato.collegamento !== null && (
          <Button size="sm" variant="outline-secondary" onClick={togli}>
            Togli collegamento
          </Button>
        )}
        <Button size="sm" variant="primary" onClick={applica}>
          Applica
        </Button>
      </div>
    </div>
  );
}

/** Riquadro per inserire, modificare o togliere un collegamento. */
export default function PannelloCollegamento({ stato, disabled }: { stato: StatoBarra; disabled?: boolean }) {
  const presente = stato.collegamento !== null;
  return (
    <PannelloBarra
      icona="Link"
      etichetta={presente ? "Modifica collegamento" : "Inserisci collegamento"}
      premuto={presente}
      disabled={disabled}
    >
      {(chiudi) => <Contenuto stato={stato} chiudi={chiudi} />}
    </PannelloBarra>
  );
}
