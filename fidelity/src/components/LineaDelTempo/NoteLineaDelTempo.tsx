import Button from "@/components/Base/Button";
import { useConferma } from "@/components/Base/ConfirmDialog";
import EditorCompatto from "@/components/Base/EditorCompatto";
import { FormErrore } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import Skeleton from "@/components/Base/Skeleton";
import TestoFormattato from "@/components/Base/TestoFormattato";
import { useScritturaNote } from "@/query/noteLineaDelTempo";
import { formatDataOra } from "@/utils/format";
import { useId, useState, type FormEvent } from "react";
import { problemaTestoNota, testoNota, type NotaLineaDelTempo, type NuovaNota } from "../../../lib/note/note";

const messaggio = (errore: unknown, ripiego: string) => (errore instanceof Error && errore.message ? errore.message : ripiego);

interface VoceProps {
  nota: NotaLineaDelTempo;
}

/** Una nota: testo, autore e data; l'autore la corregge, l'autore o il Superadmin la eliminano. */
function VoceNota({ nota }: VoceProps) {
  const { modifica, elimina } = useScritturaNote();
  const { conferma, dialogoConferma } = useConferma();
  const idErrore = useId();
  const [bozza, setBozza] = useState<string | null>(null);
  const [errore, setErrore] = useState<string | null>(null);

  const salva = async (evento: FormEvent) => {
    evento.preventDefault();
    if (bozza === null) return;
    const problema = problemaTestoNota(bozza);
    if (problema) return setErrore(problema);
    try {
      await modifica.mutateAsync({ id: nota.id, testo: testoNota(bozza) });
      setBozza(null);
      setErrore(null);
    } catch (e) {
      setErrore(messaggio(e, "La nota non è stata salvata."));
    }
  };

  const chiediEliminazione = () =>
    conferma({
      title: "Eliminare la nota?",
      description: <TestoFormattato testo={nota.testo} />,
      confirmLabel: "Elimina",
      confirmVariant: "danger",
      icona: "Trash2",
      azione: async () => {
        try {
          await elimina.mutateAsync(nota.id);
        } catch (e) {
          setErrore(messaggio(e, "La nota non è stata eliminata."));
        }
      },
    });

  return (
    <li data-nota={nota.id} className="rounded-control border border-slate-200 bg-white px-3 py-2">
      {bozza === null ? (
        <TestoFormattato testo={nota.testo} className="text-sm text-slate-800" />
      ) : (
        <form onSubmit={salva} className="space-y-2">
          <EditorCompatto
            etichetta="Testo della nota"
            autoFocus
            value={bozza}
            aria-invalid={errore ? true : undefined}
            aria-describedby={errore ? idErrore : undefined}
            onChange={setBozza}
          />
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={modifica.isPending}>
              Salva
            </Button>
            <Button type="button" variant="outline-secondary" size="sm" onClick={() => {
                setBozza(null);
                setErrore(null);
              }}>
              Annulla
            </Button>
          </div>
        </form>
      )}
      <div className="mt-1.5 flex items-center gap-2 text-2xs text-slate-500">
        <span className="min-w-0 flex-1">
          {nota.autore}, {formatDataOra(nota.creataIl)}
          {nota.modificataIl && ", modificata"}
          {nota.nomeGdo && `, ${nota.nomeGdo}`}
        </span>
        {bozza === null && nota.modificabile && (
          <IconButton icona="Pencil" etichetta="Modifica la nota" misura="sm" variante="ghost" onClick={() => setBozza(nota.testo)} />
        )}
        {bozza === null && nota.eliminabile && <IconButton icona="Trash2" etichetta="Elimina la nota" misura="sm" variante="ghost" onClick={chiediEliminazione} />}
      </div>
      <FormErrore id={idErrore} role="alert">
        {errore}
      </FormErrore>
      {dialogoConferma}
    </li>
  );
}

interface NoteProps {
  titolo: string;
  note: NotaLineaDelTempo[] | undefined;
  caricamento: boolean;
  errore: string | null;
  /** Dove va una nota nuova: un giorno o una promozione. */
  bersaglio: Omit<NuovaNota, "testo">;
  /** Etichetta del campo, per esempio "Nuova nota sul giorno". */
  etichettaNuova: string;
  /** Perché l'utente non può scrivere qui (Superadmin senza GDO su un giorno); null se può. */
  nonScrivibile: string | null;
}

/** Le note di un giorno o di una promozione, dalla più vecchia, e il modulo per aggiungerne una. */
export function NoteLineaDelTempo({ titolo, note, caricamento, errore, bersaglio, etichettaNuova, nonScrivibile }: NoteProps) {
  const { crea } = useScritturaNote();
  const idErrore = useId();
  const [testo, setTesto] = useState("");
  const [problema, setProblema] = useState<string | null>(null);

  const aggiungi = async (evento: FormEvent) => {
    evento.preventDefault();
    const motivo = problemaTestoNota(testo);
    if (motivo) return setProblema(motivo);
    try {
      await crea.mutateAsync({ ...bersaglio, testo: testoNota(testo) });
      setTesto("");
      setProblema(null);
    } catch (e) {
      setProblema(messaggio(e, "La nota non è stata salvata."));
    }
  };

  return (
    <section aria-label={titolo} className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-700">{titolo}</h3>
      {caricamento ? (
        <Skeleton className="h-12" />
      ) : errore ? (
        <p role="alert" className="text-sm text-danger">
          {errore}
        </p>
      ) : note && note.length > 0 ? (
        <ul className="m-0 list-none space-y-2 p-0">
          {note.map(nota => (
            <VoceNota key={nota.id} nota={nota} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">Nessuna nota.</p>
      )}
      {nonScrivibile ? (
        <p className="text-xs text-slate-500">{nonScrivibile}</p>
      ) : (
        <form onSubmit={aggiungi} className="space-y-2">
          <span aria-hidden="true" className="block text-xs font-medium text-slate-600">
            {etichettaNuova}
          </span>
          <EditorCompatto
            etichetta={etichettaNuova}
            placeholder="Scrivi una nota per il team"
            value={testo}
            aria-invalid={problema ? true : undefined}
            aria-describedby={problema ? idErrore : undefined}
            onChange={setTesto}
          />
          <FormErrore id={idErrore} role="alert">
            {problema}
          </FormErrore>
          <Button type="submit" variant="primary" size="sm" disabled={crea.isPending}>
            Aggiungi nota
          </Button>
        </form>
      )}
    </section>
  );
}
