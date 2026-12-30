import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ancoraOfferta } from "@/sito/vista";
import { twMerge } from "@/utils/twMerge";
// Il riquadro copia i fogli di stile di questa pagina: dentro ci devono essere tutti i caratteri del sito
import "@/pages/WebpliantLayout/fontJost.css";

export type Larghezza = "telefono" | "schermo";
const PIXEL: Readonly<Record<Larghezza, number>> = { telefono: 390, schermo: 1280 };

const OFFERTA = `#${ancoraOfferta("")}`;

/**
 * I collegamenti porterebbero il riquadro fuori dall'anteprima: qui si resta nella pagina. Un'offerta la
 * apre il sito, un punto della pagina (un reparto) si raggiunge da qui, nel documento del riquadro.
 */
const fermaCollegamenti = (evento: MouseEvent<HTMLElement>) => {
  const collegamento = (evento.target as Element).closest("a[href]");
  if (!collegamento) return;
  evento.preventDefault();
  const href = collegamento.getAttribute("href") ?? "";
  if (href.startsWith("#") && !href.startsWith(OFFERTA)) collegamento.ownerDocument.getElementById(href.slice(1))?.scrollIntoView();
};

interface RiquadroAnteprimaProps {
  larghezza: Larghezza;
  /** La sezione da portare in vista: un oggetto nuovo ogni volta che la si chiede, anche se è la stessa. */
  sezione?: { id: string } | null;
  /** L'altezza. */
  className?: string;
  children: ReactNode;
}

/**
 * La pagina del sito in un documento a parte: colonne, altezze e finestre seguono la larghezza del
 * riquadro, come sul telefono di un cliente, e non quella della finestra di chi lavora. Quando lo
 * spazio non basta la pagina si rimpicciolisce.
 */
export function RiquadroAnteprima({ larghezza, sezione, className, children }: RiquadroAnteprimaProps) {
  const spazio = useRef<HTMLDivElement>(null);
  const riquadro = useRef<HTMLIFrameElement>(null);
  /** L'id della sezione chiesta, finché non si raggiunge. */
  const daRaggiungere = useRef<string | null>(null);
  const [corpo, setCorpo] = useState<HTMLElement | null>(null);
  const [disponibile, setDisponibile] = useState<number | null>(null);

  const prepara = useCallback(() => {
    const documento = riquadro.current?.contentDocument;
    if (!documento?.body) return;
    documento.documentElement.lang = "it";
    const stili = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'));
    documento.head.replaceChildren(...stili.map(stile => stile.cloneNode(true)));
    setCorpo(documento.body);
  }, []);

  // Il documento vuoto c'è subito; Firefox ne mette un altro al suo posto, e allora arriva onLoad
  useEffect(prepara, [prepara]);

  useEffect(() => {
    const nodo = spazio.current;
    if (!nodo || typeof ResizeObserver === "undefined") return;
    const osservatore = new ResizeObserver(() => setDisponibile(nodo.clientWidth));
    osservatore.observe(nodo);
    return () => osservatore.disconnect();
  }, []);

  useEffect(() => {
    daRaggiungere.current = sezione?.id ?? null;
  }, [sezione]);

  // Senza dipendenze: una sezione nuova, o che stava dentro un'altra, arriva con una pagina successiva
  useEffect(() => {
    if (!corpo || daRaggiungere.current === null) return;
    const trovata = Array.from(corpo.querySelectorAll<HTMLElement>("[data-sezione]")).find(nodo => nodo.dataset.sezione === daRaggiungere.current);
    if (!trovata) return;
    daRaggiungere.current = null;
    trovata.scrollIntoView?.({ block: "start", behavior: "smooth" });
  });

  const scala = disponibile ? Math.min(1, disponibile / PIXEL[larghezza]) : 1;

  return (
    <div ref={spazio} className={twMerge("h-[32rem] overflow-hidden rounded-control border border-slate-200 bg-slate-100", className)}>
      <iframe
        ref={riquadro}
        title="Anteprima del sito"
        onLoad={prepara}
        className={twMerge("block origin-top-left border-0 bg-bianco", scala === 1 && "mx-auto")}
        style={{ width: PIXEL[larghezza], height: `${100 / scala}%`, transform: `scale(${scala})` }}
      />
      {corpo &&
        createPortal(
          <div className="sempre-chiaro min-h-screen bg-white" onClickCapture={fermaCollegamenti}>
            {children}
          </div>,
          corpo
        )}
    </div>
  );
}
