import { useState } from "react";
import CardAzione from "@/components/Base/CardAzione";
import Lucide from "@/components/Base/Lucide";
import { twMerge } from "@/utils/twMerge";
import { giorniFra } from "../../../../lib/pianificazione/lineaDelTempo";
import type { PromoInRegia } from "../../../../lib/sitoWeb/regia/tipi";
import { ETICHETTA_STATO_VESTE, type StatoVeste } from "../../../../lib/sitoWeb/veste/tipi";
import { QUASI_NERO, testoSu } from "../../../../lib/sitoWeb/veste/contrasto";
import { periodoCorto } from "./etichette";

/** Il fondo di un volantino senza un colore letto: lo stesso grigio nel tema chiaro e in quello scuro. */
const SENZA_TINTA = "#64748b";

const GIORNI_PER_LA_COPERTINA = 6;

/** Che cosa manca, in ordine d'importanza; null: niente da fare. */
function daFare({ aree, modificata }: PromoInRegia): { icona: string; testo: string } | null {
  const stati = aree.map(({ veste }) => veste);
  const peggiore = (["non-letta", "da-confermare", "in-lettura", "da-leggere"] satisfies StatoVeste[]).find(stato => stati.includes(stato));
  if (peggiore === "non-letta" || peggiore === "da-confermare") return { icona: "TriangleAlert", testo: ETICHETTA_STATO_VESTE[peggiore] };
  if (modificata) return { icona: "PencilLine", testo: "Modifiche da pubblicare" };
  return peggiore ? { icona: "Hourglass", testo: ETICHETTA_STATO_VESTE[peggiore] } : null;
}

export function VolantinoNellaLinea({
  promo,
  grande,
  aperto,
  onApri,
}: {
  promo: PromoInRegia;
  /** La riga dell'insegna aperta: con la copertina e le date. */
  grande: boolean;
  aperto: boolean;
  onApri: () => void;
}) {
  const [senzaPagina, setSenzaPagina] = useState<string | null>(null);
  const tinta = promo.tinta ?? SENZA_TINTA;
  const nome = promo.formato ? `${promo.promo}, ${promo.formato}` : promo.promo;
  const periodo = periodoCorto(promo.dal, promo.al);
  // In pochi giorni di larghezza la copertina toglierebbe il posto al nome
  const ciSta = grande && giorniFra(promo.dal, promo.al) >= GIORNI_PER_LA_COPERTINA;
  const copertina = ciSta && promo.copertina !== senzaPagina ? promo.copertina : null;
  const manca = daFare(promo);
  const spiegazione = [nome, promo.insegna.nome, periodo, manca?.testo].filter(Boolean).join(", ");

  return (
    <CardAzione
      onClick={onApri}
      aria-current={aperto ? "true" : undefined}
      aria-label={spiegazione}
      title={spiegazione}
      style={{ backgroundColor: tinta, color: testoSu(tinta) }}
      className={twMerge(
        "relative flex h-full w-full items-center gap-2 overflow-hidden rounded-control border-0 text-left shadow-none",
        // La testina del primo giorno passa accanto al nome, non sopra
        grande ? "p-1.5" : "px-3.5 py-0",
        // Un volantino bianco non deve perdersi sul fondo bianco
        aperto ? "ring-2 ring-inset ring-slate-900" : "ring-1 ring-inset ring-slate-900/15"
      )}
    >
      {copertina && (
        <img
          src={copertina}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setSenzaPagina(copertina)}
          className="h-full max-h-16 w-auto flex-none rounded-sm object-contain shadow-md"
        />
      )}
      {manca && grande && (
        <span
          aria-hidden="true"
          className={twMerge(
            "flex h-5 w-5 flex-none items-center justify-center rounded-full bg-bianco shadow-md",
            // Sopra la copertina; senza, accanto al nome per non coprirlo
            copertina && "absolute left-1 top-1"
          )}
          style={{ color: QUASI_NERO }}
        >
          <Lucide icon={manca.icona} className="h-3 w-3" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={twMerge("block truncate font-semibold", grande ? "text-sm leading-tight" : "text-xs")}>{nome}</span>
        {grande && <span className="mt-0.5 block truncate text-xs">{periodo}</span>}
      </span>
      {manca && !grande && <Lucide icon={manca.icona} aria-hidden="true" className="h-3.5 w-3.5 flex-none" />}
    </CardAzione>
  );
}
