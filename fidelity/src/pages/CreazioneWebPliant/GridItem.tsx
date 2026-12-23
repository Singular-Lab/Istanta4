import Button from "@/components/Base/Button";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import Spinner from "@/components/Base/Spinner";
import { useKeyframeEvents } from "@/context/KeyframeEventContext";
import { useUser } from "@/context/UserContext";
import clsx from "clsx";
import { memo, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useDrag, useDrop } from "react-dnd";
import { INERTE } from "@/utils/inerte";
import type { PageLayoutItem } from "../../../lib/types";
import AnteprimaBlocco from "./AnteprimaBlocco";
import { definizioneBlocco, eContenitore } from "./blocchi";
import stili from "./canvas.module.css";
import { useCanvas } from "./contestoCanvas";
import Dropzone from "./Dropzone";
import { ItemTypes, type BloccoTrascinato } from "./types";

interface GridItemProps {
  elemento: PageLayoutItem;
  indice: number;
  idContenitore: string;
  idPrecedente?: string;
  idSuccessivo?: string;
  /** I fratelli stanno affiancati: si confronta la posizione orizzontale del puntatore. */
  inRiga: boolean;
}

type Lato = "prima" | "dopo";

/** Un blocco nel canvas: l'anteprima e, al passaggio, al focus o se selezionato, la barra con nome e comandi. */
function GridItem({ elemento, indice, idContenitore, idPrecedente, idSuccessivo, inRiga }: GridItemProps) {
  const { id, type, content, alias, children } = elemento;
  const canvas = useCanvas();
  const { user } = useUser();
  const { isComponentVisible, recordModification, hasActiveKeyframeFor, getComponentModifications, selectedDate } = useKeyframeEvents();
  const riquadro = useRef<HTMLDivElement>(null);
  const maniglia = useRef<HTMLSpanElement>(null);
  const [lato, setLato] = useState<Lato>("prima");

  const { nome, icona } = definizioneBlocco(type);
  const selezionato = canvas.idBloccoSelezionato === id;
  const bloccato = elemento.user_locked?.locked ?? false;
  const bloccatoDaAltri = bloccato && elemento.user_locked.user_id !== user?.id;
  const autoreBlocco = bloccatoDaAltri ? canvas.nomeUtente(elemento.user_locked.user_id) : undefined;

  // Contenuto della data scelta nella timeline: quello di base con sopra le modifiche del keyframe attivo
  const elementoAllaData = useMemo(() => {
    // Le funzioni del contesto non cambiano con la data: la dipendenza è la data stessa
    if (!selectedDate) return elemento;
    const contenuto = getComponentModifications(id)
      .filter((m) => m.modificationType === "content" && m.content)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
      .reduce((insieme, m) => ({ ...insieme, ...(m.content as object) }), content || {});
    return { ...elemento, content: contenuto } as PageLayoutItem;
  }, [id, content, elemento, getComponentModifications, selectedDate]);

  /** Con un keyframe attivo lo spostamento vale solo per il suo periodo. */
  const sposta = (idBlocco: string, idVicino: string, daIndice: number, aIndice: number) => {
    if (hasActiveKeyframeFor(idBlocco)) recordModification(idBlocco, "position", { oldIndex: daIndice, newIndex: aIndice });
    else canvas.onSposta(idBlocco, idVicino);
  };

  const [{ trascinatoNuovoSopra }, drop] = useDrop({
    accept: ItemTypes.ELEMENT,
    hover(trascinato: BloccoTrascinato, monitor) {
      const puntatore = monitor.getClientOffset();
      if (!riquadro.current || !puntatore || !monitor.isOver({ shallow: true })) return;
      const { left, top, width, height } = riquadro.current.getBoundingClientRect();
      const oltreMeta = inRiga ? puntatore.x > left + width / 2 : puntatore.y > top + height / 2;
      if (trascinato.isNew) {
        setLato(oltreMeta ? "dopo" : "prima");
        return;
      }
      if (trascinato.id === id) return;
      if (trascinato.parentId === idContenitore) {
        if (trascinato.index < indice && !oltreMeta) return;
        if (trascinato.index > indice && oltreMeta) return;
      }
      sposta(trascinato.id, id, trascinato.index, indice);
      trascinato.index = indice;
      trascinato.parentId = idContenitore;
    },
    drop(trascinato: BloccoTrascinato, monitor) {
      if (monitor.didDrop()) return;
      // Un blocco esistente è già stato spostato durante il passaggio
      if (trascinato.isNew) canvas.onInserisci(trascinato.type, idContenitore, lato === "dopo" ? indice + 1 : indice);
      return { dropped: true };
    },
    collect: (monitor) => ({
      trascinatoNuovoSopra: monitor.isOver({ shallow: true }) && monitor.getItem<BloccoTrascinato | null>()?.isNew === true,
    }),
  });

  const [{ inTrascinamento }, drag, anteprimaTrascinamento] = useDrag({
    type: ItemTypes.ELEMENT,
    item: (): BloccoTrascinato => ({ id, index: indice, parentId: idContenitore, isNew: false }),
    canDrag: () => !bloccatoDaAltri,
    // L'elemento trascinato si rimonta quando cambia contenitore: si riconosce dall'id
    isDragging: (monitor) => {
      const trascinato = monitor.getItem();
      return !trascinato.isNew && trascinato.id === id;
    },
    collect: (monitor) => ({ inTrascinamento: monitor.isDragging() }),
  });

  anteprimaTrascinamento(drop(riquadro));
  drag(maniglia);

  if (!isComponentVisible(id)) return null;

  const eliminaDaTastiera = (evento: KeyboardEvent) => {
    if (evento.key !== "Delete") return;
    evento.stopPropagation();
    evento.preventDefault();
    canvas.onElimina(id);
  };

  return (
    <div
      ref={riquadro}
      data-blocco={id}
      onClick={(evento) => {
        evento.stopPropagation();
        canvas.onSeleziona(id);
      }}
      className={clsx(
        stili.blocco,
        selezionato && stili.selezionato,
        "cursor-pointer",
        inRiga && "min-w-0 flex-1",
        inTrascinamento && "opacity-40"
      )}
    >
      {trascinatoNuovoSopra && !inRiga && (
        <div aria-hidden="true" className={stili.inserimento} style={lato === "prima" ? { top: -2 } : { bottom: -2 }} />
      )}

      <div
        role="toolbar"
        aria-label={`Comandi del blocco ${alias || nome}`}
        className={clsx(stili.barra, "flex h-8 items-center gap-0.5 whitespace-nowrap rounded-t-md bg-primary px-1 text-white")}
      >
        <span
          ref={maniglia}
          aria-hidden="true"
          title={bloccatoDaAltri ? undefined : "Trascina per spostare"}
          className={clsx("flex h-7 w-5 items-center justify-center", bloccatoDaAltri ? "opacity-40" : "cursor-grab")}
        >
          <Lucide icon="GripVertical" className="h-4 w-4" />
        </span>
        <Button
          type="button"
          aria-pressed={selezionato}
          onKeyDown={eliminaDaTastiera}
          className="h-7 gap-1.5 border-transparent px-1.5 py-0 text-xs text-white hover:bg-bianco/10 focus-visible:ring-white/80 focus-visible:ring-offset-0"
        >
          <Lucide icon={icona} aria-hidden="true" className="h-3.5 w-3.5" />
          {alias || nome}
          {elemento.is_hybrid && <span className="rounded bg-white/20 px-1">Ibrido</span>}
          {hasActiveKeyframeFor(id) && <span className="rounded bg-white/20 px-1">Keyframe attivo</span>}
        </Button>
        <IconButton
          icona="ArrowUp"
          etichetta="Sposta prima"
          variante="su-scuro"
          misura="sm"
          disabled={!idPrecedente || bloccatoDaAltri}
          onClick={(evento) => {
            evento.stopPropagation();
            if (idPrecedente) sposta(id, idPrecedente, indice, indice - 1);
          }}
        />
        <IconButton
          icona="ArrowDown"
          etichetta="Sposta dopo"
          variante="su-scuro"
          misura="sm"
          disabled={!idSuccessivo || bloccatoDaAltri}
          onClick={(evento) => {
            evento.stopPropagation();
            if (idSuccessivo) sposta(id, idSuccessivo, indice, indice + 1);
          }}
        />
        <IconButton
          icona={elemento.policy?.locked ? "Shield" : "ShieldOff"}
          etichetta={elemento.policy?.locked ? "Disattiva la policy di visualizzazione" : "Attiva la policy di visualizzazione"}
          variante="su-scuro"
          misura="sm"
          onClick={(evento) => {
            evento.stopPropagation();
            canvas.onPolicy(id);
          }}
        />
        <IconButton
          icona={bloccato ? "LockKeyhole" : "LockKeyholeOpen"}
          etichetta={bloccato ? (autoreBlocco ? `Sblocca, bloccato da ${autoreBlocco}` : "Sblocca elemento") : "Blocca elemento"}
          variante="su-scuro"
          misura="sm"
          onClick={(evento) => {
            evento.stopPropagation();
            canvas.onBlocca(id);
          }}
        />
        <IconButton
          icona="Trash2"
          etichetta="Elimina elemento"
          variante="su-scuro"
          misura="sm"
          onClick={(evento) => {
            evento.stopPropagation();
            canvas.onElimina(id);
          }}
        />
      </div>

      {eContenitore(type) ? (
        <Dropzone tipo={type as "row" | "col"} idContenitore={id} elementi={children ?? []} />
      ) : (
        <div {...INERTE} className="overflow-hidden">
          {canvas.config ? (
            <AnteprimaBlocco elemento={elementoAllaData} config={canvas.config} idArea={canvas.idArea} idCanale={canvas.idCanale} />
          ) : (
            <div className="p-6 text-center">
              <Spinner mostraEtichetta etichetta="Caricamento..." />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(GridItem);
