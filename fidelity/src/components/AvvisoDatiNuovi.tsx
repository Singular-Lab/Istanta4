import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { usePermission } from "@/context/PermissionContext";
import ConfrontoEdizione from "@/pages/DettaglioKit/ConfrontoEdizione";
import { useStatoSitoKit } from "@/query/kitWeb";
import { formatDataOraEstesa } from "@/utils/format";
import { useState } from "react";
import { PERMESSI } from "../../lib/accessi/catalogo";
import { ETICHETTA_STATO_SITO } from "../../lib/sitoWeb/tipi";

/**
 * Il volantino è cambiato (corretto o esportato di nuovo) dopo essere andato sul sito delle offerte. Non
 * compare se non c'è niente da fare: sito non configurato, dati uguali, volantino che non può stare sul sito.
 */
function AvvisoDatiNuovi({ idKit }: { idKit: string }) {
  const { data } = useStatoSitoKit(idKit);
  const puoAggiornare = usePermission(PERMESSI.KIT_RUNTIME.PUBBLICA);
  const [aperto, setAperto] = useState(false);
  const daAggiornare = data?.stato === "dati-nuovi" && !data.nonAmmesso ? data : null;

  return (
    <>
      {daAggiornare && (
        <Alert variant="soft-warning" icona="RefreshCw" titolo={ETICHETTA_STATO_SITO["dati-nuovi"]} className="px-4 py-3 text-sm">
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p>
              Il volantino è cambiato{daAggiornare.edizione && ` dopo l'ultimo aggiornamento del ${formatDataOraEstesa(daAggiornare.edizione.creataIl)}`}: chi visita il
              sito vede ancora la versione di prima.
            </p>
            {puoAggiornare && (
              <Button type="button" variant="primary" size="sm" className="flex-none" onClick={() => setAperto(true)}>
                Aggiorna il sito
              </Button>
            )}
          </div>
        </Alert>
      )}
      {/* Fuori dall'avviso, che sparisce appena il sito è aggiornato: la finestra dice ancora com'è andata */}
      <ConfrontoEdizione idKit={idKit} aperto={aperto} onChiudi={() => setAperto(false)} />
    </>
  );
}

export default AvvisoDatiNuovi;
