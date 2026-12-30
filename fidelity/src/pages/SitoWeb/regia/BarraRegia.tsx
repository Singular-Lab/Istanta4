import Button from "@/components/Base/Button";
import IconButton from "@/components/Base/IconButton";
import StatusBadge from "@/components/Base/StatusBadge";
import type { ReactNode } from "react";
import { periodoBreve } from "../../../../lib/pianificazione/lineaDelTempo";
import type { PromoInRegia } from "../../../../lib/sitoWeb/regia/tipi";
import type { BozzaRegia } from "./useBozzaRegia";

export interface LineaInVista {
  aperta: boolean;
  onCambia: (aperta: boolean) => void;
}

interface BarraRegiaProps {
  promo: PromoInRegia;
  linea: LineaInVista;
  /** Come si guarda la pagina. */
  vista?: ReactNode;
  /** Che cosa farne. */
  children?: ReactNode;
}

/** Quale volantino si sta sistemando. C'è anche mentre la sua pagina si carica o non si apre: da qui si torna alle altre promozioni. */
export const BarraRegia = ({ promo, linea, vista, children }: BarraRegiaProps) => (
  <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-4 py-2">
    <div className="min-w-0 grow basis-40">
      <h2 className="truncate text-base font-semibold leading-tight text-slate-900">{promo.promo}</h2>
      <p className="truncate text-sm leading-tight text-slate-600">
        {[promo.insegna.nome, promo.formato, periodoBreve(promo.dal, promo.al)].filter(Boolean).join(", ")}
      </p>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {vista}
      <IconButton
        icona={linea.aperta ? "PanelBottomClose" : "PanelBottomOpen"}
        etichetta={linea.aperta ? "Nascondi le promozioni nel tempo" : "Mostra le promozioni nel tempo"}
        misura="lg"
        suggerimento="bottom"
        onClick={() => linea.onCambia(!linea.aperta)}
      />
    </div>
    {children}
  </div>
);

interface AzioniRegiaProps {
  bozza: Pick<BozzaRegia, "modificata" | "daPubblicare" | "daScartare" | "conflitto" | "inCorso">;
  onSalva: () => void;
  onPubblica: () => void;
  onRipristina: () => void;
}

function Stato({ modificata, daPubblicare }: AzioniRegiaProps["bozza"]) {
  if (modificata) return <StatusBadge tono="warning" etichetta="Modifiche da salvare" />;
  if (daPubblicare.regia) return <StatusBadge tono="info" etichetta="Bozza da pubblicare" />;
  // Questa promozione è a posto: la bozza può essere di chi sta sistemando un altro volantino
  if (daPubblicare.fissi) return <StatusBadge tono="info" etichetta="Sezioni di tutte le promozioni da pubblicare" />;
  return <StatusBadge tono="success" etichetta="Pubblicata" />;
}

/** A che punto è la pagina, e che cosa farne. */
export function AzioniRegia({ bozza, onSalva, onPubblica, onRipristina }: AzioniRegiaProps) {
  const { modificata, daPubblicare, daScartare, conflitto, inCorso } = bozza;
  // Con un conflitto aperto prima si decide quali modifiche tenere
  const fermo = inCorso !== null || conflitto;

  return (
    <div className="flex grow flex-wrap items-center justify-end gap-2">
      <Stato {...bozza} />
      {(daScartare.regia || daScartare.fissi) && (
        <Button type="button" variant="outline-secondary" loading={inCorso === "ripristina"} disabled={fermo} onClick={onRipristina}>
          Torna alla pubblicata
        </Button>
      )}
      <Button type="button" variant="outline-secondary" loading={inCorso === "salva"} disabled={fermo || !modificata} onClick={onSalva}>
        Salva la bozza
      </Button>
      <Button type="button" variant="primary" loading={inCorso === "pubblica"} disabled={fermo || !(daPubblicare.regia || daPubblicare.fissi)} onClick={onPubblica}>
        Pubblica
      </Button>
    </div>
  );
}
