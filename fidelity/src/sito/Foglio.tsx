import { useCallback, useState, type ImgHTMLAttributes } from "react";
import { CIFRE } from "./stile";

/**
 * Un'immagine presa dal volantino stampato, che puo' mancare: se non arriva resta trasparente, e si vede quello
 * che ha sotto invece dell'icona rotta del browser.
 */
export function ImmagineStampata({ className = "", ...altro }: ImgHTMLAttributes<HTMLImageElement>) {
  const [persa, setPersa] = useState(false);
  // Puo' essere gia' fallita quando React si aggancia alla pagina del server: l'evento non arriva piu'
  const guarda = useCallback((immagine: HTMLImageElement | null) => {
    if (immagine?.complete && immagine.getAttribute("src") && immagine.naturalWidth === 0) setPersa(true);
  }, []);
  return <img ref={guarda} onError={() => setPersa(true)} className={`${className} ${persa ? "opacity-0" : ""}`} {...altro} />;
}

/** Il foglio bianco sotto l'immagine di una pagina: finche' non arriva, o se non arriva, si legge che pagina e'. */
export function Foglio({ numero }: { numero: number }) {
  return (
    <span aria-hidden="true" className={`absolute inset-0 flex items-center justify-center bg-white text-6xl font-bold text-stone-500 ring-1 ring-inset ring-stone-200 ${CIFRE}`}>
      {numero}
    </span>
  );
}
