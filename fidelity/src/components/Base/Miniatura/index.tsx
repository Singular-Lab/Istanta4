import { forwardRef, type ReactNode } from "react";
import { twMerge } from "@/utils/twMerge";
import Lucide from "../Lucide";
import type { NomeIcona } from "../IconButton";

interface MiniaturaProps extends Omit<React.ComponentPropsWithoutRef<"button">, "children" | "aria-label" | "type"> {
  /** Nome dell'azione, per esempio "Anteprima di Volantino Toscana": l'immagine dentro è decorativa. */
  etichetta: string;
  /** Indirizzo dell'immagine; senza, compare l'icona `segnaposto`. */
  src?: string | null;
  /** Icona al posto dell'immagine mancante. */
  segnaposto?: NomeIcona;
  /** cover riempie il riquadro tagliando i bordi (copertine); contain mostra tutta l'immagine (file, loghi). */
  adatta?: "cover" | "contain";
  /** Velo con "Anteprima" al passaggio del puntatore, per le miniature che aprono l'anteprima. */
  velo?: boolean;
  /** Elemento corrente di un elenco (la pagina che si sta guardando): imposta aria-current. */
  corrente?: boolean | "page" | "step" | "true";
  /** Miniatura scelta in un gruppo di miniature che fanno da interruttore: imposta aria-pressed. */
  premuto?: boolean;
  /** Classi dell'immagine (padding, object-position). */
  classeImmagine?: string;
  /** Contenuto libero al posto dell'immagine (per esempio una pagina disegnata con i suoi riquadri). */
  children?: ReactNode;
}

/**
 * Immagine cliccabile: una copertina, un file o una pagina che apre l'anteprima o porta a un
 * elemento. La misura si dà con className (h-24 w-20…). Il nome viene da `etichetta`, non dall'alt.
 */
const Miniatura = forwardRef<HTMLButtonElement, MiniaturaProps>(function Miniatura(
  {
    etichetta,
    src,
    segnaposto = "Image",
    adatta = "cover",
    velo = false,
    corrente,
    premuto,
    classeImmagine,
    className,
    children,
    ...props
  },
  ref
) {
  const attuale = corrente === true ? "true" : corrente || undefined;
  return (
    <button
      {...props}
      ref={ref}
      type="button"
      aria-label={etichetta}
      aria-current={attuale}
      aria-pressed={premuto}
      className={twMerge(
        "group/miniatura relative flex flex-none items-center justify-center overflow-hidden rounded-control border border-slate-200 bg-slate-50",
        "transition-[border-color,box-shadow] duration-150 [&:hover:not(:disabled)]:border-primary/50",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-white",
        "disabled:cursor-default",
        (attuale || premuto) && "border-primary ring-1 ring-primary",
        className
      )}
    >
      {children ??
        (src ? (
          <img
            src={src}
            alt=""
            loading="lazy"
            className={twMerge("h-full w-full", adatta === "cover" ? "object-cover" : "object-contain", classeImmagine)}
          />
        ) : (
          <Lucide icon={segnaposto} aria-hidden="true" className="h-6 w-6 text-slate-400" />
        ))}
      {velo && (
        <span
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center bg-ardesia-900/30 text-xs font-medium text-white opacity-0 transition-opacity duration-150 group-hover/miniatura:opacity-100 group-focus-visible/miniatura:opacity-100 group-disabled/miniatura:hidden"
        >
          <Lucide icon="Eye" className="mr-1 h-4 w-4" />
          Anteprima
        </span>
      )}
    </button>
  );
});

export default Miniatura;
