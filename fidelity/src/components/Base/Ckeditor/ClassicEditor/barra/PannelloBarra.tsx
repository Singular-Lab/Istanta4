import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { Popover, PopoverButton, PopoverPanel } from "@headlessui/react";
import type { ReactElement } from "react";
import IconButton, { type NomeIcona } from "../../../IconButton";

/**
 * Comando della barra che apre un riquadro. Il riquadro sta in un portale: i pannelli stretti e le
 * finestre di dialogo che contengono l'editor non lo tagliano.
 */
export default function PannelloBarra({
  icona,
  etichetta,
  premuto,
  disabled,
  segno,
  children,
}: {
  icona: NomeIcona;
  etichetta: string;
  premuto?: boolean;
  disabled?: boolean;
  /** Colore della riga sotto l'icona. */
  segno?: string;
  children: (chiudi: () => void) => ReactElement;
}) {
  const [editor] = useLexicalComposerContext();
  return (
    <Popover className="relative">
      <PopoverButton as={IconButton} icona={icona} etichetta={etichetta} misura="sm" premuto={premuto} disabled={disabled} />
      {segno && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1.5 bottom-0.5 h-1 rounded-sm border border-slate-300"
          style={{ backgroundColor: segno }}
        />
      )}
      <PopoverPanel
        focus
        anchor={{ to: "bottom start", gap: 4, padding: 8 }}
        className="z-[10000] w-64 rounded-card border border-slate-200 bg-white p-3 text-sm text-slate-700 shadow-overlay focus:outline-none"
      >
        {({ close }) => children(() => close(editor.getRootElement() ?? undefined))}
      </PopoverPanel>
    </Popover>
  );
}
