import AvvisoDatiNuovi from "@/components/AvvisoDatiNuovi";
import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import StatusBadge from "@/components/Base/StatusBadge";
import { TestoVuoto } from "@/components/EmptyState";
import { testoPermessoMancante } from "@/components/PermissionGate";
import type { TonoStato } from "@/constants/stati";
import { usePermission } from "@/context/PermissionContext";
import { useStatoSitoKit } from "@/query/kitWeb";
import { formatDataOraEstesa } from "@/utils/format";
import { useState } from "react";
import { PERMESSI } from "../../../lib/accessi/catalogo";
import { paginaAnteprimaKit, testoGiorno } from "../../../lib/sitoWeb/percorsi";
import { ETICHETTA_STATO_SITO, type StatoSito } from "../../../lib/sitoWeb/tipi";
import ConfrontoEdizione, { ControlliDelKit } from "./ConfrontoEdizione";

const TONO: Record<StatoSito, TonoStato> = { "non-sul-sito": "neutral", online: "success", "dati-nuovi": "warning", ritirato: "neutral" };

const SPIEGAZIONE: Record<StatoSito, string> = {
  "non-sul-sito": "Chi visita il sito non vede questo volantino.",
  online: "Sul sito ci sono i dati di adesso.",
  "dati-nuovi": "Sul sito c'è la versione di prima.",
  ritirato: "Chi visita il sito non lo vede. Si rimette dalla pagina Sito web.",
};

/**
 * Il volantino sul sito delle offerte. Senza un sito configurato non si vede niente, nemmeno mentre lo stato
 * arriva: un segnaposto comparirebbe e sparirebbe a chi il sito non ce l'ha.
 */
function SezioneSitoWeb({ idKit }: { idKit: string }) {
  const { data, error, refetch } = useStatoSitoKit(idKit);
  const puoPubblicare = usePermission(PERMESSI.KIT_RUNTIME.PUBBLICA);
  const [aperto, setAperto] = useState(false);

  if (!data) {
    // 404: il kit non è della GDO del sito
    if (!error || (error as { httpStatus?: number }).httpStatus === 404) return null;
    return (
      <Sezione icona="Globe" titolo="Sito web" className="mb-6">
        <PageError compatta titolo="Stato sul sito non caricato" motivo={error.message} onRiprova={() => void refetch()} />
      </Sezione>
    );
  }
  if (data.stato === "non-configurato") return null;

  const { stato, apreIl, nonAmmesso, semaforo, edizione, href } = data;
  const impedito = semaforo.colore === "rosso";
  const daMettere = stato === "non-sul-sito" && !nonAmmesso && !impedito;

  return (
    <Sezione
      icona="Globe"
      titolo="Sito web"
      descrizione="Come si vede questo volantino nel sito delle offerte."
      className="mb-6"
      azioni={
        <>
          {(stato === "online" || stato === "dati-nuovi") && href && !apreIl && (
            <Button as="a" href={href} target="_blank" rel="noopener noreferrer" variant="outline-secondary" size="sm">
              <Lucide icon="ExternalLink" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              Apri sul sito
            </Button>
          )}
          {!impedito && (
            <Button as="a" href={paginaAnteprimaKit(idKit)} target="_blank" rel="noopener noreferrer" variant="outline-secondary" size="sm">
              <Lucide icon="Eye" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              Guarda l'anteprima
            </Button>
          )}
          {daMettere && puoPubblicare && (
            <Button type="button" variant="primary" size="sm" onClick={() => setAperto(true)}>
              Metti online
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        {(stato !== "dati-nuovi" || nonAmmesso) && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
            <StatusBadge tono={TONO[stato]} etichetta={ETICHETTA_STATO_SITO[stato]} />
            {SPIEGAZIONE[stato]}
            {edizione && ` Ultimo aggiornamento: ${formatDataOraEstesa(edizione.creataIl)}.`}
          </p>
        )}
        {apreIl && <p className="text-sm text-slate-600">Il sito apre {testoGiorno("il", apreIl)}: fino ad allora i clienti non vedono niente.</p>}
        <AvvisoDatiNuovi idKit={idKit} />
        {nonAmmesso && <p className="text-sm text-slate-600">{nonAmmesso}</p>}
        <ControlliDelKit semaforo={semaforo} />
        {!puoPubblicare && (daMettere || (stato === "dati-nuovi" && !nonAmmesso)) && (
          <TestoVuoto>{testoPermessoMancante(PERMESSI.KIT_RUNTIME.PUBBLICA)} per aggiornare il sito.</TestoVuoto>
        )}
      </div>
      <ConfrontoEdizione idKit={idKit} aperto={aperto} onChiudi={() => setAperto(false)} />
    </Sezione>
  );
}

export default SezioneSitoWeb;
