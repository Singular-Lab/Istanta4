import AvvisoDatiNuovi from "@/components/AvvisoDatiNuovi";
import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Pagina from "@/components/Base/Pagina";
import Segmenti from "@/components/Base/Segmenti";
import Skeleton from "@/components/Base/Skeleton";
import StatusBadge from "@/components/Base/StatusBadge";
import withSessionCheck from "@/components/SessionChecker";
import { soloDaComputer } from "@/components/Base/SoloDaComputer";
import { useVolantinoDaCorreggere } from "@/query/correzioneVolantino";
import { formatData } from "@/utils/format";
import { useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { percorsoDettaglioVolantino } from "../../../lib/materiali/periodi";
import { boxDelVolantino } from "./box";
import { TabBox } from "./TabBox";
import { TabPdf } from "./TabPdf";
import { TabPuntiVendita } from "./TabPuntiVendita";
import { TITOLO_PREDEFINITO, titoloDelVolantino } from "./titolo";

const SCHEDE = ["box", "punti-vendita", "pdf"] as const;
type Scheda = (typeof SCHEDE)[number];

const schedaDa = (valore: string | null): Scheda => (SCHEDE as readonly string[]).includes(valore ?? "") ? (valore as Scheda) : "box";

/**
 * La correzione di un volantino (spec correzione-volantino), solo per il Superadmin: box, lista dei
 * punti vendita e PDF. Ogni salvataggio tocca solo le righe e i campi cambiati ("non cancellare
 * tutto"); una nuova sincronizzazione del volantino riscrive il kit e prevale sulle correzioni.
 * Si correggono solo i volantini pubblicati: gli altri si vedono in sola lettura (il server rifiuta
 * ogni scrittura con 409).
 * Le schede restano montate anche quando non si vedono: le bozze e il caricamento del PDF non si
 * perdono cambiando scheda.
 */
function CorrezioneVolantino() {
  const { idKit = "" } = useParams<{ idKit: string }>();
  const [parametri, setParametri] = useSearchParams();
  const scheda = schedaDa(parametri.get("scheda"));
  const volantino = useVolantinoDaCorreggere(idKit);
  const dati = volantino.data;
  const numeroBox = useMemo(() => (dati ? boxDelVolantino(dati.referenze).length : 0), [dati]);

  const scegliScheda = (nuova: Scheda) =>
    setParametri(
      attuali => {
        const prossimi = new URLSearchParams(attuali);
        if (nuova === "box") prossimi.delete("scheda");
        else prossimi.set("scheda", nuova);
        return prossimi;
      },
      { replace: true }
    );

  const apriInsight = (
    <Button as={Link} to={percorsoDettaglioVolantino(idKit)} variant="outline-secondary">
      <Lucide icon="ExternalLink" aria-hidden="true" className="mr-2 h-4 w-4" />
      Apri gli insight
    </Button>
  );

  if (volantino.isError) {
    const nonTrovato = (volantino.error as { httpStatus?: number } | null)?.httpStatus === 404;
    return (
      <Pagina compatta titolo={TITOLO_PREDEFINITO}>
        <PageError
          compatta
          titolo={nonTrovato ? "Volantino non trovato" : "Volantino non caricato"}
          motivo={volantino.error?.message || "Non è stato possibile caricare il volantino da correggere."}
          onRiprova={nonTrovato ? undefined : () => void volantino.refetch()}
        />
      </Pagina>
    );
  }

  if (!dati) {
    return (
      <Pagina compatta titolo={TITOLO_PREDEFINITO}>
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Caricamento del volantino">
          <Skeleton className="h-10 w-80" />
          <Skeleton className="h-[60vh]" />
        </div>
      </Pagina>
    );
  }

  const { kit } = dati;
  const solaLettura = !kit.pubblicato;
  return (
    <Pagina
      compatta
      titolo={titoloDelVolantino(kit)}
      descrizione={solaLettura ? undefined : "Si cambiano solo i dati toccati. Una nuova sincronizzazione prevale sulle correzioni"}
      meta={
        <>
          <StatusBadge tono="neutral" icon="CalendarDays" etichetta={formatData(kit.data)} />
          {kit.storico && <StatusBadge tono="neutral" etichetta="Storico" />}
          {solaLettura && <StatusBadge tono="warning" etichetta="Non pubblicato" />}
        </>
      }
      azioni={apriInsight}
    >
      {solaLettura && (
        <Alert variant="soft-warning" icona="Info" titolo="Si correggono solo i volantini pubblicati" className="px-4 py-3 text-sm">
          Questo volantino non è pubblicato: box, punti vendita e PDF si vedono, ma non si cambiano.
        </Alert>
      )}
      <AvvisoDatiNuovi idKit={idKit} />
      <Segmenti<Scheda>
        etichetta="Cosa correggere"
        valore={scheda}
        onChange={scegliScheda}
        opzioni={[
          { valore: "box", etichetta: "Box", conteggio: numeroBox },
          { valore: "punti-vendita", etichetta: "Punti vendita", conteggio: dati.righePuntiVendita.length },
          { valore: "pdf", etichetta: "PDF" },
        ]}
      />
      <div hidden={scheda !== "box"}>
        <TabBox idKit={idKit} volantino={dati} solaLettura={solaLettura} />
      </div>
      <div hidden={scheda !== "punti-vendita"}>
        <TabPuntiVendita idKit={idKit} righe={dati.righePuntiVendita} solaLettura={solaLettura} />
      </div>
      <div hidden={scheda !== "pdf"}>
        <TabPdf idKit={idKit} volantino={dati} solaLettura={solaLettura} />
      </div>
    </Pagina>
  );
}

// Sotto i 1024 px un avviso al posto della correzione, che si fa disegnando riquadri sulla pagina
export default withSessionCheck(
  soloDaComputer(CorrezioneVolantino, {
    descrizione: "La correzione si fa disegnando e spostando i riquadri sulle pagine del volantino: serve uno schermo largo.",
  })
);
