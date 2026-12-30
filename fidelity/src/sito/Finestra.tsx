import { useLayoutEffect, useRef, type ReactNode } from "react";

interface FinestraProps {
  /** Il nome della finestra per chi non la vede. */
  etichetta: string;
  onChiudi: () => void;
  className: string;
  children: ReactNode;
}

/**
 * Una finestra sopra la pagina, aperta finche' il componente c'e'. E' il <dialog> del browser: tiene lui il
 * fuoco dentro, lo riporta dov'era alla chiusura e sta sopra a tutto. Un browser che non lo conosce la
 * mostra sopra la pagina, senza il resto.
 */
export function Finestra({ etichetta, onChiudi, className, children }: FinestraProps) {
  const dialogo = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const nodo = dialogo.current;
    if (!nodo) return;
    if (typeof nodo.showModal === "function") nodo.showModal();
    else nodo.setAttribute("open", "");
    // Prima che il nodo esca dalla pagina: tolto e basta, il fuoco andrebbe perso
    return () => nodo.close?.();
  }, []);

  return (
    <dialog
      ref={dialogo}
      aria-label={etichetta}
      // Esc: chiude chi ha aperto, passando dalla cronologia
      onCancel={evento => {
        if (evento.target !== evento.currentTarget) return;
        evento.preventDefault();
        onChiudi();
      }}
      // Il browser puo' chiuderla da solo (secondo Esc di fila): si allinea la pagina
      onClose={evento => {
        if (evento.target === evento.currentTarget && !evento.currentTarget.open) onChiudi();
      }}
      // Lo sfondo scuro fa parte del dialogo: un clic li' non ha un altro bersaglio
      onClick={evento => {
        if (evento.target === evento.currentTarget) onChiudi();
      }}
      className={`fixed z-50 m-0 max-w-none overflow-y-auto overscroll-contain border-0 bg-white p-0 text-stone-900 backdrop:bg-stone-900/60 motion-safe:animate-enter-fast ${className}`}
    >
      {children}
    </dialog>
  );
}
