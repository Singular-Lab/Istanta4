import { useCallback, useRef, useState, type ReactNode } from "react";
import type { NomeIcona } from "../IconButton";
import ConfirmDialog from "./ConfirmDialog";

export interface OpzioniConferma {
  title: string;
  description: ReactNode;
  subtitle?: string | null;
  confirmLabel?: string;
  confirmVariant?: "danger" | "primary";
  icona?: NomeIcona;
  /**
   * Operazione da fare alla conferma. Se restituisce una promessa la finestra resta aperta, con il
   * comando in attesa, finché non finisce; se fallisce resta aperta (l'errore lo mostra chi chiama).
   */
  azione?: () => unknown;
}

type Richiesta = OpzioniConferma & { risolvi: (confermato: boolean) => void };

/**
 * Conferma senza tenere a mano lo stato della finestra e del bersaglio:
 *
 *   const { conferma, dialogoConferma } = useConferma();
 *   if (await conferma({ title: "Eliminare il webhook?", description: nome, confirmLabel: "Elimina" })) elimina(id);
 *   return <>…{dialogoConferma}</>;
 *
 * `conferma` risolve true alla conferma (dopo `azione`, se c'è) e false ad Annulla, Esc o chiusura.
 */
export function useConferma() {
  const [richiesta, setRichiesta] = useState<Richiesta | null>(null);
  const [aperta, setAperta] = useState(false);
  const [inCorso, setInCorso] = useState(false);
  // La richiesta resta nello stato dopo la chiusura, perché la finestra esce con il suo testo
  const corrente = useRef<Richiesta | null>(null);

  const conferma = useCallback(
    (opzioni: OpzioniConferma) =>
      new Promise<boolean>((risolvi) => {
        corrente.current?.risolvi(false);
        const nuova = { ...opzioni, risolvi };
        corrente.current = nuova;
        setRichiesta(nuova);
        setInCorso(false);
        setAperta(true);
      }),
    []
  );

  const chiudi = useCallback(() => {
    if (inCorso) return;
    corrente.current?.risolvi(false);
    corrente.current = null;
    setAperta(false);
  }, [inCorso]);

  const confermaScelta = useCallback(async () => {
    const attuale = corrente.current;
    if (!attuale || inCorso) return;
    if (attuale.azione) {
      setInCorso(true);
      try {
        await attuale.azione();
      } catch {
        setInCorso(false);
        return;
      }
      setInCorso(false);
    }
    attuale.risolvi(true);
    corrente.current = null;
    setAperta(false);
  }, [inCorso]);

  const dialogoConferma = (
    <ConfirmDialog
      open={aperta}
      title={richiesta?.title ?? ""}
      description={richiesta?.description ?? ""}
      subtitle={richiesta?.subtitle}
      confirmLabel={richiesta?.confirmLabel}
      confirmVariant={richiesta?.confirmVariant}
      icona={richiesta?.icona}
      loading={inCorso}
      onClose={chiudi}
      onConfirm={confermaScelta}
    />
  );

  return { conferma, dialogoConferma };
}
