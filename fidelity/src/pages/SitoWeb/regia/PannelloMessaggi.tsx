import Alert from "@/components/Base/Alert";
import PulsanteCopia from "@/components/Base/PulsanteCopia";
import { usePermission } from "@/context/PermissionContext";
import { Link } from "react-router-dom";
import { PERMESSI } from "../../../../lib/accessi/catalogo";
import { ETICHETTA_MESSAGGIO, type MessaggioPronto, type PromoInRegia } from "../../../../lib/sitoWeb/regia/tipi";
import type { DatiPagina } from "../../../../lib/sitoWeb/tipi";
import { giornoEsteso } from "./etichette";
import { ImmagineMessaggio } from "./ImmagineMessaggio";

const CAMPAGNE = "/whatsapp/campagne-whatsapp";

const quando = (giorno: string, oggi: string): string =>
  giorno === oggi ? "Da mandare oggi" : `${giorno < oggi ? "Era per" : "Per"} ${giornoEsteso(giorno)}`;

interface PannelloMessaggiProps {
  promo: PromoInRegia;
  messaggi: readonly MessaggioPronto[];
  oggi: string;
  pagina: DatiPagina | null;
  /** Ci sono scelte che sul sito non si vedono ancora. */
  daPubblicare: boolean;
}

/** I testi e l'immagine per annunciare la promozione. Il sistema non invia niente: si copiano. */
export function PannelloMessaggi({ promo, messaggi, oggi, pagina, daPubblicare }: PannelloMessaggiProps) {
  const vedeCampagne = usePermission(PERMESSI.WHATSAPP.VISUALIZZA_CAMPAGNE);

  return (
    <div className="flex flex-col gap-5 p-4">
      <p className="text-sm text-slate-600">
        Testi pronti da copiare dove vuoi. <strong className="font-medium text-slate-800">Da qui non parte nessun messaggio</strong>: li mandi tu.
      </p>
      {daPubblicare && (
        <Alert variant="soft-info" icona="Info" className="px-4 py-3 text-sm">
          <p className="text-slate-700">I testi seguono la pagina pubblicata, l'immagine quella che stai modificando. Pubblica prima di mandarli.</p>
        </Alert>
      )}
      {pagina?.tipo === "volantino" && <ImmagineMessaggio promo={promo} veste={pagina.veste} carattere={pagina.cornice.stile.fontTesto} />}
      <ul className="flex flex-col gap-5">
        {messaggi.map(({ tipo, giorno, testo }) => (
          <li key={tipo}>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="title-card">{ETICHETTA_MESSAGGIO[tipo]}</h3>
                <p className="text-xs text-slate-500">{quando(giorno, oggi)}</p>
              </div>
              <PulsanteCopia testo={testo} etichetta="Copia il testo" conTesto variante="outline" />
            </div>
            <p className="mt-2 whitespace-pre-line rounded-control bg-slate-100 px-3 py-2.5 text-sm text-slate-800 [overflow-wrap:anywhere]">{testo}</p>
          </li>
        ))}
      </ul>
      {vedeCampagne && (
        <Link to={CAMPAGNE} className="w-fit text-sm text-primary underline">
          Vai alle campagne WhatsApp
        </Link>
      )}
    </div>
  );
}
