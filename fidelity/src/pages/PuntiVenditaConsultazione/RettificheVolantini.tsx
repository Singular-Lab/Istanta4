import Badge from "@/components/Base/Badge";
import Button from "@/components/Base/Button";
import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useFetchRettificheVolantini, useSalvaRettificaVolantino } from "@/query/query";
import type { RettificaVolantinoPuntoVendita, TipoRettificaVolantino } from "../../../lib/puntiVendita/storia";
import { periodoValidita } from "./analisi";

/** Il volantino su cui il Superadmin chiede una rettifica: quello che serve alla conferma. */
export type VolantinoDaRettificare = Omit<RettificaVolantinoPuntoVendita, "tipo">;

/** Il Superadmin chiede di segnare il punto vendita assente o presente in un volantino. */
export type RichiestaRettifica = (volantino: VolantinoDaRettificare, rettifica: TipoRettificaVolantino) => void;

const ETICHETTA_TIPO: Readonly<Record<TipoRettificaVolantino, string>> = {
  assente: "Segnato non presente",
  presente: "Segnato presente",
};

export function RettificheVolantini({ idPv, onAnnulla }: {
  idPv: string;
  onAnnulla: (volantino: VolantinoDaRettificare) => void;
}) {
  const { data: rettifiche = [], isError, error, refetch } = useFetchRettificheVolantini(idPv);
  if (isError) return (
    <PageError compatta titolo="Rettifiche dei volantini non caricate" motivo={error.message} onRiprova={() => refetch()} />
  );
  if (rettifiche.length === 0) return null;

  return (
    <Sezione titolo="Rettifiche dei volantini" compatta>
      <ul className="space-y-2">
        {rettifiche.map(volantino => (
          <li key={volantino.idKit} className="flex flex-wrap items-center justify-between gap-2 rounded-control border px-3 py-2">
            <div className="min-w-0">
              <p className="text-sm font-medium [overflow-wrap:anywhere]">{volantino.nomePromo}</p>
              <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span>{periodoValidita(volantino.dal, volantino.al)}</span>
                <Badge variant={volantino.tipo === "presente" ? "primary" : "secondary"} size="sm">{ETICHETTA_TIPO[volantino.tipo]}</Badge>
              </p>
            </div>
            <Button type="button" size="sm" variant="outline-secondary" onClick={() => onAnnulla(volantino)}>
              Annulla rettifica
            </Button>
          </li>
        ))}
      </ul>
    </Sezione>
  );
}

const TESTI_DIALOGO: Readonly<Record<TipoRettificaVolantino | "annulla", { titolo: string; conferma: string }>> = {
  assente: { titolo: "Segna come non presente", conferma: "Conferma assenza" },
  presente: { titolo: "Segna come presente", conferma: "Conferma presenza" },
  annulla: { titolo: "Annulla rettifica", conferma: "Conferma annullamento" },
};

/** Conferma della rettifica: assente, presente, o null per annullarla. */
export function DialogRettificaVolantino({ idPv, nomePv, volantino, rettifica, onClose }: {
  idPv: string;
  nomePv: string;
  volantino: VolantinoDaRettificare;
  rettifica: TipoRettificaVolantino | null;
  onClose: () => void;
}) {
  const salva = useSalvaRettificaVolantino(idPv);
  const testi = TESTI_DIALOGO[rettifica ?? "annulla"];

  return (
    <ConfirmDialog
      open
      title={testi.titolo}
      subtitle="Volantino del punto vendita"
      description={
        <>
          <span className="block"><strong>{volantino.nomePromo}</strong> · {periodoValidita(volantino.dal, volantino.al)}</span>
          <span className="mt-2 block">
            {rettifica === "assente" && <>Il volantino risulterà assente per <strong>{nomePv}</strong>.</>}
            {rettifica === "presente" && (
              <>Il volantino risulterà presente per <strong>{nomePv}</strong>, anche se non è nella lista dei punti vendita stampata.</>
            )}
            {rettifica === null && <>Per <strong>{nomePv}</strong> torneranno a valere le regole ordinarie di presenza.</>}
          </span>
          {salva.isError && <span role="alert" className="mt-2 block text-danger">{salva.error.message}</span>}
        </>
      }
      confirmLabel={testi.conferma}
      confirmVariant="primary"
      loading={salva.isPending}
      onClose={() => { if (!salva.isPending) onClose(); }}
      onConfirm={() => salva.mutate({ idKit: volantino.idKit, rettifica }, { onSuccess: onClose })}
    />
  );
}
