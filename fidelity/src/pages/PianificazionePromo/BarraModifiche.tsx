import Button from "@/components/Base/Button";
import { useConferma } from "@/components/Base/ConfirmDialog";
import Lucide from "@/components/Base/Lucide";
import { useNotification } from "@/context/NotificationContext";
import { formatNumero } from "@/utils/format";
import { useEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";
import { avvisiModifica, descriviModifica, TESTO_AVVISO } from "../../../lib/pianificazione/modificheDate";
import type { ModificaDate, useModificheDate } from "./useModificheDate";

const quante = (numero: number) => (numero === 1 ? "1 modifica da salvare" : `${formatNumero(numero)} modifiche da salvare`);

/** Le date cambiate da altri a parole, per chiedere se sovrascriverle. */
const testoAltri = (modifica: ModificaDate) =>
  modifica.cambiateDaAltri ? `Un altro utente ha cambiato le date: ora ${descriviModifica(modifica.base, modifica.cambiateDaAltri).join("; ") || "le stesse"}.` : null;

/**
 * Ctrl+Z (Cmd+Z sul Mac) annulla l'ultimo cambio di date, fuori dai campi di testo (dove annulla la
 * scrittura) e dalle finestre di conferma (che elencano le date da salvare).
 */
export function useIndietroDaTastiera(attivo: boolean, indietro: () => void) {
  useEffect(() => {
    if (!attivo) return;
    const tasto = (evento: KeyboardEvent) => {
      if (evento.key.toLowerCase() !== "z" || !(evento.ctrlKey || evento.metaKey) || evento.shiftKey || evento.altKey) return;
      const bersaglio = evento.target instanceof Element ? evento.target : null;
      if (bersaglio?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      evento.preventDefault();
      indietro();
    };
    window.addEventListener("keydown", tasto);
    return () => window.removeEventListener("keydown", tasto);
  }, [attivo, indietro]);
}

/** Chiede conferma prima di lasciare la pagina con modifiche da salvare, dal menu o chiudendo la scheda. */
function useUscitaConModifiche(attive: boolean) {
  const blocco = useBlocker(({ currentLocation, nextLocation }) => attive && currentLocation.pathname !== nextLocation.pathname);
  const { conferma, dialogoConferma } = useConferma();
  // Una sola domanda per uscita, anche se la pagina si ridisegna mentre la finestra è aperta
  const inDomanda = useRef(false);

  useEffect(() => {
    if (blocco.state !== "blocked" || inDomanda.current) return;
    inDomanda.current = true;
    void conferma({
      title: "Lasciare la pagina?",
      description: "Le date cambiate e non salvate andranno perse.",
      confirmLabel: "Lascia la pagina",
      confirmVariant: "danger",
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

interface BarraModificheProps {
  modifiche: ReturnType<typeof useModificheDate>;
  oggi: string;
}

/**
 * La barra delle date da salvare, in fondo alla linea del tempo: quante sono, cosa cambia, gli avvisi,
 * gli errori e le date cambiate da altri; Annulla le toglie, Salva chiede conferma e salva.
 */
export function BarraModifiche({ modifiche, oggi }: BarraModificheProps) {
  const { elenco, inSalvataggio, salva, annulla, indietro, puoTornareIndietro, accettaCambiDiAltri } = modifiche;
  const { showNotification } = useNotification();
  const { conferma, dialogoConferma } = useConferma();
  const dialogoUscita = useUscitaConModifiche(elenco.length > 0);

  const chiediSalvataggio = async () => {
    const daSalvare = elenco.filter(modifica => !modifica.cambiateDaAltri);
    if (daSalvare.length === 0) return;
    const descrizione = (
      <ul className="m-0 max-h-72 list-none space-y-2 overflow-y-auto p-0 text-left">
        {daSalvare.map(modifica => (
          <li key={modifica.id}>
            <p className="font-semibold text-slate-800">{modifica.nome}</p>
            {descriviModifica(modifica.base, modifica.nuove).map(riga => (
              <p key={riga} className="text-sm text-slate-600">
                {riga}
              </p>
            ))}
            {avvisiModifica(modifica.base, modifica.nuove, { oggi, volantiniPubblicati: modifica.volantiniPubblicati }).map(avviso => (
              <p key={avviso} className="text-sm font-medium text-amber-700 dark:text-amber-300">
                {TESTO_AVVISO[avviso]}
              </p>
            ))}
          </li>
        ))}
      </ul>
    );
    const ok = await conferma({
      title: daSalvare.length === 1 ? "Salvare le nuove date?" : `Salvare le nuove date di ${formatNumero(daSalvare.length)} promozioni?`,
      description: descrizione,
      confirmLabel: "Salva",
      confirmVariant: "primary",
      icona: "CalendarCheck",
    });
    if (!ok) return;
    const esito = await salva();
    if (esito.salvate.length > 0) {
      showNotification(
        { titolo: esito.salvate.length === 1 ? `Date salvate: ${esito.salvate[0]}` : `Date salvate per ${formatNumero(esito.salvate.length)} promozioni` },
        { variant: "success" }
      );
    }
    if (esito.avvisi.length > 0) {
      showNotification({ titolo: "Promozioni aggiornate con avvisi", dettaglio: esito.avvisi.join(" ") }, { variant: "warning", duration: 10000 });
    }
    if (esito.nonSalvate > 0) {
      showNotification(
        { titolo: esito.nonSalvate === 1 ? "Una promozione non è stata salvata" : `${formatNumero(esito.nonSalvate)} promozioni non sono state salvate`, dettaglio: "Il motivo è nella barra delle modifiche." },
        { variant: "error" }
      );
    }
  };

  if (elenco.length === 0) return dialogoUscita;

  return (
    <div role="region" aria-label="Modifiche da salvare" className="sticky bottom-0 z-40 border-t border-slate-200 bg-white px-5 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.08)]">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p aria-live="polite" className="text-sm font-semibold text-slate-800">
            {quante(elenco.length)}
          </p>
          <ul className="m-0 mt-1 max-h-36 list-none space-y-1.5 overflow-y-auto p-0">
            {elenco.map(modifica => (
              <li key={modifica.id} data-modifica={modifica.id} className="text-xs text-slate-600">
                <span className="font-semibold text-slate-700">{modifica.nome}</span>: {descriviModifica(modifica.base, modifica.nuove).join("; ")}
                {modifica.errore && (
                  <span role="alert" className="block font-medium text-danger">
                    Non salvata. {modifica.errore}
                  </span>
                )}
                {modifica.cambiateDaAltri && (
                  <span className="block font-medium text-amber-700 dark:text-amber-300">
                    {testoAltri(modifica)}{" "}
                    <Button type="button" variant="link" size="xs" className="px-1 py-0 align-baseline underline" onClick={() => accettaCambiDiAltri(modifica.id)}>
                      Tieni le mie date
                    </Button>
                  </span>
                )}
                <Button type="button" variant="link" size="xs" className="ml-1 px-1 py-0 align-baseline text-slate-500 underline" onClick={() => annulla(modifica.id)}>
                  Annulla
                </Button>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-none gap-2">
          <Button
            type="button"
            variant="outline-secondary"
            size="sm"
            disabled={inSalvataggio || !puoTornareIndietro}
            onClick={indietro}
            title="Annulla l'ultimo cambio di date (Ctrl+Z)"
            aria-keyshortcuts="Control+Z Meta+Z"
          >
            <Lucide icon="Undo2" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
            Indietro
          </Button>
          <Button type="button" variant="outline-secondary" size="sm" disabled={inSalvataggio} onClick={() => annulla()}>
            Annulla tutte
          </Button>
          <Button type="button" variant="primary" size="sm" disabled={inSalvataggio || elenco.every(modifica => modifica.cambiateDaAltri)} onClick={chiediSalvataggio}>
            {inSalvataggio ? "Salvataggio..." : "Salva"}
          </Button>
        </div>
      </div>
      {dialogoConferma}
      {dialogoUscita}
    </div>
  );
}

export default BarraModifiche;
