import { useEffect, useRef, useState } from "react";
import { Icona } from "./Icona";
import { CIFRE, FUOCO } from "./stile";
import { clicSemplice, portaA } from "./vista";

export interface VoceCapitolo {
  ancora: string;
  titolo: string;
}

/** Il capitolo che si sta guardando: quello che attraversa la riga poco sotto la barra. */
export function useCapitoloInVista(voci: readonly VoceCapitolo[], radice: { readonly current: HTMLElement | null }): string | null {
  const [inVista, setInVista] = useState<string | null>(null);
  useEffect(() => {
    // Il documento e' quello della pagina: nella gestione del sito sta in un riquadro a parte
    const documento = radice.current?.ownerDocument;
    if (!documento || typeof IntersectionObserver === "undefined") return;
    const osservatore = new IntersectionObserver(
      osservate => {
        for (const { isIntersecting, target } of osservate) {
          if (isIntersecting) setInVista(target.id);
          // Tornando sopra il primo capitolo non se ne guarda nessuno
          else setInVista(prima => (prima === target.id ? null : prima));
        }
      },
      { rootMargin: "-25% 0px -75% 0px" }
    );
    for (const { ancora } of voci) {
      const sezione = documento.getElementById(ancora);
      if (sezione) osservatore.observe(sezione);
    }
    return () => osservatore.disconnect();
  }, [voci, radice]);
  return inVista;
}

interface BarraCapitoliProps {
  voci: readonly VoceCapitolo[];
  inVista: string | null;
  onCerca: () => void;
  className: string;
}

/** I capitoli del volantino e la ricerca: nella testata sullo schermo grande, in una barra che resta in alto sul telefono. */
export function BarraCapitoli({ voci, inVista, onCerca, className }: BarraCapitoliProps) {
  const strada = useRef<HTMLUListElement>(null);

  // Il nome del capitolo in vista resta visibile anche nella barra
  useEffect(() => {
    const elenco = strada.current;
    const voce = elenco?.querySelector<HTMLElement>("[aria-current]")?.parentElement;
    if (elenco && voce) elenco.scrollLeft = voce.offsetLeft - (elenco.clientWidth - voce.offsetWidth) / 2;
  }, [inVista]);

  return (
    <nav aria-label="Capitoli del volantino" className={`min-w-0 flex-1 items-center ${className}`}>
      <button type="button" aria-label="Cerca fra le offerte" onClick={onCerca} className={`solo-js -ml-2.5 flex h-11 w-11 flex-none items-center justify-center rounded-full hover:bg-stone-100 ${FUOCO}`}>
        <Icona nome="cerca" />
      </button>
      <ul ref={strada} className="relative flex min-w-0 flex-1 gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
        {voci.map(({ titolo, ancora }) => (
          <li key={ancora} className="flex-none">
            <a
              href={`#${ancora}`}
              aria-current={inVista === ancora ? "true" : undefined}
              onClick={evento => {
                if (!clicSemplice(evento)) return;
                evento.preventDefault();
                portaA(evento.currentTarget.ownerDocument.getElementById(ancora));
              }}
              className={`flex h-12 min-w-11 items-center justify-center whitespace-nowrap border-y-[3px] border-transparent px-2.5 text-lg font-bold leading-none focus-visible:outline focus-visible:-outline-offset-4 focus-visible:outline-2 focus-visible:outline-stone-900 ${CIFRE} ${inVista === ancora ? "border-b-[color:var(--sito-veste)]" : "hover:border-b-stone-300"}`}
            >
              {titolo}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
