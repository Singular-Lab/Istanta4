import { ANELLO_FOCUS } from "@/components/Base/focus";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { GeometriaPagina } from "../../../../lib/insightVolantino/tipi";
import type { ElementiCopertina } from "../../../../lib/sitoWeb/regia/tipi";
import { fraDuePunti, isAbbastanzaGrande, pezzoIn, ridimensionato, spostato, type Punto } from "./riquadro";

const PASSO = 0.01;
const FRECCE: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-PASSO, 0],
  ArrowRight: [PASSO, 0],
  ArrowUp: [0, -PASSO],
  ArrowDown: [0, PASSO],
};

const puntoDi = ({ clientX, clientY, currentTarget }: PointerEvent<HTMLElement>): Punto => {
  const { left, top, width, height } = currentTarget.getBoundingClientRect();
  return { x: (clientX - left) / width, y: (clientY - top) / height };
};

const posizione = ({ x, y, w, h }: GeometriaPagina) => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });

/** La prima pagina, alta quanto serve per vederla tutta. */
function Copertina({ src, proporzione, children, ...eventi }: { src: string; proporzione: number; children: ReactNode } & React.ComponentPropsWithoutRef<"div">) {
  return (
    <div
      {...eventi}
      className="relative mx-auto w-full cursor-crosshair touch-none select-none overflow-hidden rounded-control border border-slate-200"
      style={{ aspectRatio: proporzione, maxWidth: `calc(60vh * ${proporzione})` }}
    >
      <img src={src} alt="La prima pagina del volantino" draggable={false} className="h-full w-full" />
      {children}
    </div>
  );
}

/** Il riquadro si disegna trascinando, e con la tastiera si sposta e si allarga. */
export function RiquadroSullaCopertina({
  src,
  proporzione,
  riquadro,
  onCambia,
  idIstruzioni,
}: {
  src: string;
  proporzione: number;
  riquadro: GeometriaPagina;
  onCambia: (riquadro: GeometriaPagina) => void;
  idIstruzioni: string;
}) {
  const inizio = useRef<Punto | null>(null);
  const [disegnato, setDisegnato] = useState<GeometriaPagina | null>(null);

  const finisci = () => {
    // Un tocco senza trascinare lascia il riquadro di prima
    if (disegnato && isAbbastanzaGrande(disegnato)) onCambia(disegnato);
    inizio.current = null;
    setDisegnato(null);
  };

  const daTastiera = (evento: KeyboardEvent) => {
    const freccia = FRECCE[evento.key];
    if (!freccia) return;
    evento.preventDefault();
    onCambia((evento.shiftKey ? ridimensionato : spostato)(riquadro, ...freccia));
  };

  return (
    <Copertina
      src={src}
      proporzione={proporzione}
      onPointerDown={evento => {
        if (evento.button !== 0) return;
        evento.currentTarget.setPointerCapture?.(evento.pointerId);
        inizio.current = puntoDi(evento);
      }}
      onPointerMove={evento => inizio.current && setDisegnato(fraDuePunti(inizio.current, puntoDi(evento)))}
      onPointerUp={finisci}
      onPointerCancel={() => {
        inizio.current = null;
        setDisegnato(null);
      }}
    >
      <div
        role="application"
        tabIndex={0}
        aria-label="Riquadro del titolo"
        aria-describedby={idIstruzioni}
        onKeyDown={daTastiera}
        // L'ombra larghissima scurisce tutto quello che sta fuori
        className={`absolute border-2 border-amber-400 shadow-[0_0_0_9999px_rgb(0_0_0/0.45)] ${ANELLO_FOCUS}`}
        style={posizione(disegnato ?? riquadro)}
      />
    </Copertina>
  );
}

/** I pezzi disegnati della copertina: toccandone uno si aggiunge al titolo, toccandolo di nuovo si toglie. */
export function PezziDellaCopertina({
  src,
  proporzione,
  pezzi,
  scelti,
  onTocca,
}: {
  src: string;
  proporzione: number;
  pezzi: ElementiCopertina["elementi"];
  scelti: readonly number[];
  onTocca: (n: number) => void;
}) {
  const [sotto, setSotto] = useState<number | null>(null);
  return (
    <Copertina
      src={src}
      proporzione={proporzione}
      onPointerMove={evento => setSotto(pezzoIn(pezzi, puntoDi(evento))?.n ?? null)}
      onPointerLeave={() => setSotto(null)}
      onPointerUp={evento => {
        const pezzo = pezzoIn(pezzi, puntoDi(evento));
        if (pezzo) onTocca(pezzo.n);
      }}
    >
      {pezzi
        .filter(({ n }) => n === sotto || scelti.includes(n))
        .map(({ n, riquadro }) => (
          <span
            key={n}
            aria-hidden="true"
            className={scelti.includes(n) ? "pointer-events-none absolute border-2 border-amber-400 bg-amber-300/40" : "pointer-events-none absolute border border-dashed border-amber-400"}
            style={posizione(riquadro)}
          />
        ))}
    </Copertina>
  );
}
