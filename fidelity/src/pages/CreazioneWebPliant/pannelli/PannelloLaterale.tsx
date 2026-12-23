import Button from "@/components/Base/Button";
import IconButton, { type NomeIcona } from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import clsx from "clsx";
import type { ReactNode } from "react";

export type NomePannello = "pagine" | "blocchi" | "sitemap" | "contenuti";

const VOCI: { nome: NomePannello; titolo: string; icona: NomeIcona }[] = [
  { nome: "pagine", titolo: "Pagine", icona: "FileText" },
  { nome: "blocchi", titolo: "Blocchi", icona: "SquarePlus" },
  { nome: "sitemap", titolo: "Sitemap", icona: "Network" },
  { nome: "contenuti", titolo: "Contenuti", icona: "Layers" },
];

const ID_PANNELLO = "pannello-editor-webpliant";

interface PannelloLateraleProps {
  aperto: NomePannello | null;
  onCambia: (pannello: NomePannello | null) => void;
  /** Il contenuto del pannello aperto. */
  children: ReactNode;
}

/** Le voci a sinistra dell'editor e, accanto, il pannello di quella aperta. Un secondo clic lo chiude. */
function PannelloLaterale({ aperto, onCambia, children }: PannelloLateraleProps) {
  const titolo = VOCI.find((voce) => voce.nome === aperto)?.titolo;

  return (
    <>
      <nav aria-label="Strumenti dell'editor" className="flex w-20 flex-none flex-col gap-1 border-r border-slate-200 bg-white p-1.5">
        {VOCI.map((voce) => {
          const attiva = voce.nome === aperto;
          return (
            <Button
              key={voce.nome}
              type="button"
              aria-expanded={attiva}
              aria-controls={attiva ? ID_PANNELLO : undefined}
              onClick={() => onCambia(attiva ? null : voce.nome)}
              className={clsx(
                "h-14 flex-col gap-1 border-transparent px-0 text-xs",
                attiva ? "bg-primary/10 text-primary" : "text-slate-600 hover:bg-slate-100"
              )}
            >
              <Lucide icon={voce.icona} aria-hidden="true" className="h-5 w-5" />
              {voce.titolo}
            </Button>
          );
        })}
      </nav>
      {aperto && (
        <section
          id={ID_PANNELLO}
          aria-label={titolo}
          className="flex w-72 flex-none flex-col border-r border-slate-200 bg-white"
        >
          <div className="flex h-12 flex-none items-center justify-between pl-4 pr-2">
            <h2 className="title-section">{titolo}</h2>
            <IconButton icona="X" etichetta="Chiudi pannello" suggerimento={false} onClick={() => onCambia(null)} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{children}</div>
        </section>
      )}
    </>
  );
}

export default PannelloLaterale;
