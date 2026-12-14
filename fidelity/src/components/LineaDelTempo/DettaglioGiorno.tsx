import CardAzione from "@/components/Base/CardAzione";
import { useUser } from "@/context/UserContext";
import { useNoteDeiGiorni } from "@/query/noteLineaDelTempo";
import { TIPO_UTENTI } from "../../../lib/enums";
import { ricorrenzeDelPeriodo } from "../../../lib/pianificazione/ricorrenze";
import { NoteLineaDelTempo } from "./NoteLineaDelTempo";

export interface EventoDelGiorno {
  id: string;
  nome: string;
  /** Cosa succede quel giorno: "Valida", "Consegna dei materiali", "Visibile in anticipo". */
  cosa: string;
  allarme?: boolean;
}

/** Il Superadmin senza GDO nella sessione vede le note di tutte le GDO ma non scrive sui giorni. */
export function useSenzaGdo(): boolean {
  const { user } = useUser();
  return user?.tipo === TIPO_UTENTI.SUPERADMIN && !user.id_gdo;
}

export const NOTA_GIORNO_SENZA_GDO = "Le note sui giorni appartengono a una GDO: per scriverne una scegli prima la GDO.";

interface DettaglioGiornoProps {
  giorno: string;
  eventi: EventoDelGiorno[];
  onApri: (id: string) => void;
}

/** Il dettaglio a lato di un giorno: la ricorrenza, le promozioni di quel giorno e le sue note. */
export function DettaglioGiorno({ giorno, eventi, onApri }: DettaglioGiornoProps) {
  const senzaGdo = useSenzaGdo();
  const note = useNoteDeiGiorni({ dal: giorno, al: giorno }, true);
  const ricorrenze = ricorrenzeDelPeriodo({ dal: giorno, al: giorno });
  return (
    <>
      {ricorrenze.length > 0 && <p className="text-sm font-medium text-amber-800 dark:text-amber-200">{ricorrenze.map(r => r.nome).join(", ")}</p>}
      <section aria-label="Promozioni del giorno" className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-700">Promozioni del giorno</h3>
        {eventi.length === 0 ? (
          <p className="text-sm text-slate-500">Nessuna promozione in questo giorno.</p>
        ) : (
          <ul className="m-0 list-none space-y-1 p-0">
            {eventi.map(evento => (
              <li key={`${evento.id}-${evento.cosa}`}>
                <CardAzione onClick={() => onApri(evento.id)} className="flex items-baseline gap-2 px-2.5 py-1.5 text-sm shadow-none">
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{evento.nome}</span>
                  <span className={evento.allarme ? "text-xs font-semibold text-danger" : "text-xs text-slate-500"}>{evento.cosa}</span>
                </CardAzione>
              </li>
            ))}
          </ul>
        )}
      </section>
      <NoteLineaDelTempo
        titolo="Note del giorno"
        note={note.data?.note}
        caricamento={note.isPending}
        errore={note.isError ? note.error?.message || "Le note non sono state caricate." : null}
        bersaglio={{ giorno }}
        etichettaNuova="Nuova nota sul giorno"
        nonScrivibile={senzaGdo ? NOTA_GIORNO_SENZA_GDO : null}
      />
    </>
  );
}
