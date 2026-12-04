import Skeleton from "@/components/Base/Skeleton";
import { paginaNellImmagine, stileImmagine, type PaginaNellImmagine } from "@/components/FlyerInsights/volantino/geometria";
import { twMerge } from "@/utils/twMerge";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type SyntheticEvent } from "react";
import type { RiquadroPagina } from "../../../lib/correzioneVolantino/tipi";
import {
  CURSORE_MANIGLIA,
  fuoriPagina,
  MANIGLIE,
  posizioneManiglia,
  puntoNellaPagina,
  riquadroDisegnato,
  spostaConTasto,
  stileRiquadro,
  trascina,
  type Punto,
  type Trascinamento,
} from "./editorRiquadro";

export interface RiquadroDaDisegnare {
  chiave: string;
  nome: string;
  riquadro: RiquadroPagina;
  /** La posizione è cambiata e non è ancora salvata. */
  modificato?: boolean;
}

/** I comandi della pagina modificabile; senza, la pagina si guarda soltanto. */
export interface ModificaPagina {
  onSeleziona: (chiave: string) => void;
  /** Il riquadro del box mentre lo si sposta o ridimensiona (col puntatore o con le frecce). */
  onRiquadro: (chiave: string, riquadro: RiquadroPagina) => void;
  /** Disegno di un box nuovo: trascinando sulla pagina si traccia il riquadro. */
  disegno: boolean;
  onDisegnato: (riquadro: RiquadroPagina) => void;
  /** I box si scelgono ma non si spostano né si ridimensionano (volantino in sola lettura). */
  bloccata?: boolean;
}

interface PaginaVolantinoProps {
  numero: number;
  /** Larghezza/altezza della pagina rifilata. */
  proporzione: number;
  /** Immagine della pagina da Olimpo; null: pagina bianca. */
  immagine: string | null;
  /**
   * Quando l'immagine non ha le proporzioni della pagina (un PDF nuovo di formato diverso) la si
   * mostra intera invece di lasciare la pagina bianca.
   */
  immagineIntera?: boolean;
  box: readonly RiquadroDaDisegnare[];
  selezionato?: string | null;
  modifica?: ModificaPagina;
  /** Larghezza/altezza dell'immagine caricata: in un kit senza misure delle pagine è la proporzione del PDF. */
  onProporzioneImmagine?: (proporzione: number) => void;
  /** Altezza massima della pagina, come valore CSS (per esempio "70vh"). */
  altezzaMassima?: string;
  etichetta?: string;
  className?: string;
}

interface Trascinando {
  chiave: string;
  tipo: Trascinamento;
  inizio: Punto;
  iniziale: RiquadroPagina;
}

type EsitoImmagine = { url: string; pagina: PaginaNellImmagine | null };

const PAGINA_INTERA: PaginaNellImmagine = { x: 0, y: 0, w: 1, h: 1 };

/**
 * Una pagina del volantino con i box disegnati sopra. I riquadri non si tagliano ai bordi: la
 * parte fuori dalla pagina si vede sul fondo grigio intorno e il box è segnato in rosso. Nella
 * pagina modificabile il box scelto ha le maniglie per spostarlo e ridimensionarlo, si sposta con
 * le frecce (Maiusc per un passo più lungo) e in modalità disegno si traccia un box nuovo.
 */
export function PaginaVolantino({
  numero,
  proporzione,
  immagine,
  immagineIntera = false,
  box,
  selezionato = null,
  modifica,
  onProporzioneImmagine,
  altezzaMassima = "75vh",
  etichetta,
  className,
}: PaginaVolantinoProps) {
  const pagina = useRef<HTMLDivElement>(null);
  const trascinando = useRef<Trascinando | null>(null);
  const [esito, setEsito] = useState<EsitoImmagine | null>(null);
  const [disegno, setDisegno] = useState<{ inizio: Punto; fine: Punto } | null>(null);

  const allineamento = esito && esito.url === immagine ? esito.pagina : null;
  const statoImmagine = !immagine ? "assente" : !esito || esito.url !== immagine ? "caricamento" : allineamento ? "pronta" : "bianca";

  const caricata = (evento: SyntheticEvent<HTMLImageElement>) => {
    if (!immagine) return;
    const { naturalWidth, naturalHeight } = evento.currentTarget;
    if (naturalWidth > 0 && naturalHeight > 0) onProporzioneImmagine?.(naturalWidth / naturalHeight);
    const compensata = paginaNellImmagine(naturalWidth, naturalHeight, proporzione);
    setEsito({ url: immagine, pagina: compensata ?? (immagineIntera && naturalWidth > 0 ? PAGINA_INTERA : null) });
  };

  const punto = (evento: PointerEvent): Punto | null => {
    const rettangolo = pagina.current?.getBoundingClientRect();
    return rettangolo ? puntoNellaPagina(rettangolo, evento.clientX, evento.clientY) : null;
  };

  const iniziaTrascinamento = (evento: PointerEvent<HTMLElement>, chiave: string, tipo: Trascinamento, riquadro: RiquadroPagina) => {
    if (!modifica || modifica.disegno || evento.button !== 0) return;
    // Niente preventDefault: il box deve prendere il fuoco, per le frecce
    evento.stopPropagation();
    modifica.onSeleziona(chiave);
    if (modifica.bloccata) return;
    const inizio = punto(evento);
    if (!inizio) return;
    evento.currentTarget.setPointerCapture?.(evento.pointerId);
    trascinando.current = { chiave, tipo, inizio, iniziale: riquadro };
  };

  const muovi = (evento: PointerEvent<HTMLElement>) => {
    const attivo = trascinando.current;
    const adesso = attivo ? punto(evento) : null;
    if (!attivo || !adesso || !modifica) return;
    modifica.onRiquadro(attivo.chiave, trascina(attivo.iniziale, attivo.tipo, { x: adesso.x - attivo.inizio.x, y: adesso.y - attivo.inizio.y }));
  };

  const fineTrascinamento = (evento: PointerEvent<HTMLElement>) => {
    if (!trascinando.current) return;
    trascinando.current = null;
    if (evento.currentTarget.hasPointerCapture?.(evento.pointerId)) evento.currentTarget.releasePointerCapture(evento.pointerId);
  };

  const tasto = (evento: KeyboardEvent<HTMLElement>, voce: RiquadroDaDisegnare) => {
    if (!modifica) return;
    if (evento.key === "Enter" || evento.key === " ") {
      evento.preventDefault();
      modifica.onSeleziona(voce.chiave);
      return;
    }
    if (modifica.bloccata || voce.chiave !== selezionato) return;
    const spostato = spostaConTasto(voce.riquadro, evento.key, evento.shiftKey);
    if (!spostato) return;
    evento.preventDefault();
    modifica.onRiquadro(voce.chiave, spostato);
  };

  // Disegno di un box nuovo: si traccia sulla pagina, anche sopra gli altri box
  const iniziaDisegno = (evento: PointerEvent<HTMLDivElement>) => {
    if (!modifica?.disegno || modifica.bloccata || evento.button !== 0) return;
    const inizio = punto(evento);
    if (!inizio) return;
    evento.preventDefault();
    evento.currentTarget.setPointerCapture?.(evento.pointerId);
    setDisegno({ inizio, fine: inizio });
  };
  const continuaDisegno = (evento: PointerEvent<HTMLDivElement>) => {
    const fine = disegno ? punto(evento) : null;
    if (disegno && fine) setDisegno({ inizio: disegno.inizio, fine });
  };
  const chiudiDisegno = (evento: PointerEvent<HTMLDivElement>) => {
    if (!disegno) return;
    const fine = punto(evento) ?? disegno.fine;
    setDisegno(null);
    if (evento.currentTarget.hasPointerCapture?.(evento.pointerId)) evento.currentTarget.releasePointerCapture(evento.pointerId);
    const riquadro = riquadroDisegnato(disegno.inizio, fine);
    if (riquadro) modifica?.onDisegnato(riquadro);
  };
  const tracciato = disegno ? riquadroDisegnato(disegno.inizio, disegno.fine) : null;

  // Il box scelto si disegna per ultimo, sopra i vicini
  const ordinati = [...box].sort((a, b) => Number(a.chiave === selezionato) - Number(b.chiave === selezionato));

  return (
    <div className={twMerge("overflow-hidden rounded-control bg-slate-100 p-6 dark:bg-darkmode-800", className)}>
      <div
        ref={pagina}
        role="group"
        aria-label={etichetta ?? `Pagina ${numero}`}
        data-testid={`pagina-correzione-${numero}`}
        data-immagine={statoImmagine}
        className={twMerge(
          "relative mx-auto w-full select-none bg-white shadow-card ring-1 ring-slate-300 dark:bg-darkmode-700",
          // Sulla pagina modificabile il dito sposta i box, non la pagina
          modifica && !modifica.bloccata && "touch-none",
          modifica?.disegno && "cursor-crosshair"
        )}
        style={{ aspectRatio: String(proporzione), maxWidth: `calc(${altezzaMassima} * ${proporzione})` }}
        onPointerDown={iniziaDisegno}
        onPointerMove={continuaDisegno}
        onPointerUp={chiudiDisegno}
        onPointerCancel={() => setDisegno(null)}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {statoImmagine === "caricamento" && <Skeleton className="absolute inset-0 h-full rounded-none" />}
          {immagine && (
            <img
              key={immagine}
              src={immagine}
              alt={allineamento ? `Pagina ${numero} del volantino` : ""}
              aria-hidden={allineamento ? undefined : true}
              decoding="async"
              draggable={false}
              onLoad={caricata}
              onError={() => setEsito({ url: immagine, pagina: null })}
              className={twMerge("absolute max-w-none select-none", !allineamento && "invisible")}
              style={allineamento ? stileImmagine(allineamento) : { left: 0, top: 0, width: "100%", height: "100%" }}
            />
          )}
        </div>

        {ordinati.map(voce => {
          const scelto = voce.chiave === selezionato;
          const fuori = fuoriPagina(voce.riquadro);
          return (
            <div
              key={voce.chiave}
              role={modifica ? "button" : undefined}
              tabIndex={modifica ? 0 : undefined}
              aria-pressed={modifica ? scelto : undefined}
              aria-label={modifica ? `Box ${voce.nome}${fuori ? ", fuori pagina" : ""}` : undefined}
              title={`${voce.nome}${fuori ? " (fuori pagina)" : ""}`}
              data-testid={`riquadro-${voce.chiave}`}
              data-fuori-pagina={fuori ? "" : undefined}
              className={twMerge(
                "absolute border border-primary/70 bg-primary/5 outline-none",
                modifica && !modifica.disegno
                  ? twMerge(modifica.bloccata ? "cursor-pointer" : "cursor-move", "focus-visible:ring-2 focus-visible:ring-primary")
                  : "pointer-events-none",
                scelto && "z-10 border-2 border-primary bg-primary/15",
                voce.modificato && "border-dashed border-amber-600",
                fuori && "border-danger bg-danger/10"
              )}
              style={stileRiquadro(voce.riquadro)}
              onPointerDown={evento => iniziaTrascinamento(evento, voce.chiave, "sposta", voce.riquadro)}
              onPointerMove={muovi}
              onPointerUp={fineTrascinamento}
              onPointerCancel={fineTrascinamento}
              onKeyDown={evento => tasto(evento, voce)}
            >
              {scelto &&
                modifica &&
                !modifica.disegno &&
                !modifica.bloccata &&
                MANIGLIE.map(maniglia => (
                  <div
                    key={maniglia}
                    aria-hidden="true"
                    data-maniglia={maniglia}
                    className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-primary bg-white shadow-sm"
                    style={{ ...posizioneManiglia(maniglia), cursor: CURSORE_MANIGLIA[maniglia] }}
                    onPointerDown={evento => iniziaTrascinamento(evento, voce.chiave, maniglia, voce.riquadro)}
                    onPointerMove={muovi}
                    onPointerUp={fineTrascinamento}
                    onPointerCancel={fineTrascinamento}
                  />
                ))}
            </div>
          );
        })}

        {tracciato && (
          <div aria-hidden="true" className="pointer-events-none absolute border-2 border-dashed border-primary bg-primary/10" style={stileRiquadro(tracciato)} />
        )}

        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1 right-1 rounded-control bg-white/90 px-1.5 py-0.5 text-3xs font-semibold tabular-nums text-slate-600 shadow-sm"
        >
          {numero}
        </span>
      </div>
    </div>
  );
}
