import { useState } from "react";
import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import StatusBadge from "@/components/Base/StatusBadge";
import type { TonoStato } from "@/constants/stati";
import { useNotification } from "@/context/NotificationContext";
import { useRileggiVolantino } from "@/query/regiaWeb";
import type { RegiaAperta } from "../../../../lib/sitoWeb/regia/tipi";
import { ETICHETTA_DUBBIO, ETICHETTA_STATO_VESTE, type StatoVeste } from "../../../../lib/sitoWeb/veste/tipi";
import { inLettura } from "./aspetto";

const TONO: Readonly<Record<StatoVeste, TonoStato>> = {
  "da-leggere": "info",
  "in-lettura": "info",
  certa: "success",
  "da-confermare": "warning",
  "non-letta": "danger",
};

interface StatoLetturaProps {
  idKit: string;
  veste: RegiaAperta["veste"];
  /** Il titolo si vede già per una scelta fatta qui: non c'è più niente da controllare. */
  titoloScelto: boolean;
  onControlla: () => void;
  onCopertina: () => void;
}

interface PrimaPaginaProps {
  copertina: string;
  proporzione: number;
  /** Il titolo trovato, in frazioni della pagina. */
  riquadro: NonNullable<RegiaAperta["veste"]["titolo"]>["riquadro"] | undefined;
}

/** Se Olimpo non ha il PDF non si vede niente: il perché è scritto accanto. */
function PrimaPagina({ copertina, proporzione, riquadro }: PrimaPaginaProps) {
  const [mancante, setMancante] = useState(false);
  if (mancante) return null;
  return (
    <span className="relative w-28 flex-none overflow-hidden rounded-sm shadow-md" style={{ aspectRatio: proporzione }}>
      <img src={copertina} alt="La prima pagina del volantino" className="h-full w-full" onError={() => setMancante(true)} />
      {riquadro && (
        <span
          aria-hidden="true"
          className="absolute rounded-sm border-2 border-amber-400"
          style={{
            left: `${riquadro.x * 100}%`,
            top: `${riquadro.y * 100}%`,
            width: `${riquadro.w * 100}%`,
            height: `${riquadro.h * 100}%`,
          }}
        />
      )}
    </span>
  );
}

/** La prima pagina con il titolo trovato, a che punto è la lettura e che cosa c'è da controllare. */
export function StatoLettura({ idKit, veste, titoloScelto, onControlla, onCopertina }: StatoLetturaProps) {
  const { notifica } = useNotification();
  const rileggi = useRileggiVolantino(idKit);
  const { stato, motivo, titolo, copertina, proporzione } = veste;
  const inCorso = inLettura(stato);
  // Mentre legge, il motivo è quello della volta prima
  const inAttesa = stato === "da-leggere" && motivo;
  const daControllare = stato === "da-confermare" && !titoloScelto;

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-4">
        {copertina && <PrimaPagina key={`${copertina} ${stato}`} copertina={copertina} proporzione={proporzione} riquadro={titolo?.riquadro} />}
        <div className="flex min-w-0 flex-col items-start gap-2">
          {stato === "da-confermare" && titoloScelto ? (
            <StatusBadge tono="success" etichetta="Titolo scelto da te" />
          ) : (
            <StatusBadge tono={TONO[stato]} etichetta={ETICHETTA_STATO_VESTE[stato]} />
          )}
          <p className="text-sm text-slate-600">
            {inAttesa
              ? `${motivo} Riprovo da solo; intanto puoi già lavorare.`
              : inCorso
              ? "La pagina si aggiorna da sola quando la lettura è finita. Intanto puoi già lavorare."
              : "Titolo, colori e sezioni vengono dal volantino. Quello che non va si corregge qui sotto."}
          </p>
          {(!inCorso || inAttesa) && copertina && (
            <Button
              type="button"
              variant="outline-secondary"
              size="sm"
              loading={rileggi.isPending}
              onClick={() =>
                rileggi.mutate(undefined, {
                  onSuccess: () => notifica.info("Rileggo il volantino", "La pagina si aggiorna da sola quando ha finito."),
                  onError: errore => notifica.errore("Adesso il volantino non si può rileggere", errore.message),
                })
              }
            >
              Rileggi il volantino
            </Button>
          )}
        </div>
      </div>
      {!copertina && (
        <Alert variant="soft-info" icona="Info" titolo="Manca il PDF del volantino" className="px-4 py-3 text-sm">
          <p className="text-slate-700">Senza PDF non si leggono titolo e colori: il sito usa quelli dell'insegna.</p>
        </Alert>
      )}
      {copertina && stato === "non-letta" && (
        <Alert variant="soft-warning" icona="TriangleAlert" titolo="Non sono riuscito a leggere il volantino" className="px-4 py-3 text-sm">
          <p className="text-slate-700">
            {motivo && `${motivo} `}Il sito usa i colori dell'insegna e la copertina stampata. Puoi rileggerlo, o indicare il titolo a mano.
          </p>
        </Alert>
      )}
      {daControllare && (
        <Alert variant="soft-warning" icona="TriangleAlert" titolo={titolo ? "Il titolo è questo?" : "Non ho trovato il titolo"} className="px-4 py-3 text-sm">
          {titolo && titolo.dubbi.length > 0 && (
            <ul className="mb-1 list-disc pl-5 text-slate-700">
              {titolo.dubbi.map(dubbio => (
                <li key={dubbio}>{ETICHETTA_DUBBIO[dubbio]}.</li>
              ))}
            </ul>
          )}
          <p className="text-slate-700">Per ora al suo posto si vede la copertina stampata.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="primary" size="sm" onClick={onControlla}>
              {titolo ? "Controlla il titolo" : "Indica il titolo"}
            </Button>
            <Button type="button" variant="outline-secondary" size="sm" onClick={onCopertina}>
              Va bene la copertina
            </Button>
          </div>
        </Alert>
      )}
    </div>
  );
}
