import { useConferma } from "@/components/Base/ConfirmDialog";
import { useEffect, useRef } from "react";
import { useBlocker, type Location } from "react-router-dom";

/**
 * Chiede conferma prima di perdere le modifiche: cambiando pagina, chiudendo la finestra del browser, e quando
 * `lascia` dice che nella stessa pagina si passa ad altro. Restituisce la finestra di conferma da mettere nella pagina.
 */
export function useUscitaConModifiche(attive: boolean, lascia: (da: Location, a: Location) => boolean) {
  const blocco = useBlocker(
    ({ currentLocation, nextLocation }) =>
      attive && (currentLocation.pathname !== nextLocation.pathname || lascia(currentLocation, nextLocation))
  );
  const { conferma, dialogoConferma } = useConferma();
  // Una sola domanda per uscita, anche se la pagina si ridisegna mentre la finestra è aperta
  const inDomanda = useRef(false);

  useEffect(() => {
    if (blocco.state !== "blocked" || inDomanda.current) return;
    inDomanda.current = true;
    void conferma({
      title: "Uscire senza salvare?",
      description: "Le modifiche non salvate andranno perse.",
      confirmLabel: "Esci senza salvare",
    }).then(esci => {
      inDomanda.current = false;
      if (esci) blocco.proceed();
      else blocco.reset();
    });
  }, [blocco, conferma]);

  useEffect(() => {
    if (!attive) return;
    const prima = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = "";
    };
    window.addEventListener("beforeunload", prima);
    return () => window.removeEventListener("beforeunload", prima);
  }, [attive]);

  return dialogoConferma;
}
