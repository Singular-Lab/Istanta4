import Button from "@/components/Base/Button";
import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useFetchRettificheVolantini, useSalvaRettificaVolantino } from "@/query/query";
import type { RettificaVolantinoPuntoVendita } from "../../../lib/puntiVendita/storia";
import { periodoValidita } from "./analisi";

export function RettificheVolantini({ idPv, onAnnulla }: {
  idPv: string;
  onAnnulla: (volantino: RettificaVolantinoPuntoVendita) => void;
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
              <p className="text-xs text-slate-500">{periodoValidita(volantino.dal, volantino.al)}</p>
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

export function DialogRettificaVolantino({ idPv, nomePv, volantino, assente, onClose }: {
  idPv: string;
  nomePv: string;
  volantino: RettificaVolantinoPuntoVendita;
  assente: boolean;
  onClose: () => void;
}) {
  const salva = useSalvaRettificaVolantino(idPv);
  const titolo = assente ? "Segna come non presente" : "Annulla rettifica";

  return (
    <ConfirmDialog
      open
      title={titolo}
      subtitle="Volantino del punto vendita"
      description={
        <>
          <span className="block"><strong>{volantino.nomePromo}</strong> · {periodoValidita(volantino.dal, volantino.al)}</span>
          <span className="mt-2 block">
            {assente ? <>Il volantino risulterà assente per <strong>{nomePv}</strong>.</>
              : <>Per <strong>{nomePv}</strong> torneranno a valere le regole ordinarie di presenza.</>}
          </span>
          {salva.isError && <span role="alert" className="mt-2 block text-danger">{salva.error.message}</span>}
        </>
      }
      confirmLabel={assente ? "Conferma assenza" : "Conferma annullamento"}
      confirmVariant="primary"
      loading={salva.isPending}
      onClose={() => { if (!salva.isPending) onClose(); }}
      onConfirm={() => salva.mutate({ idKit: volantino.idKit, assente }, { onSuccess: onClose })}
    />
  );
}
