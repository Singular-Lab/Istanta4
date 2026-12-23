import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import SchermataStato from "@/components/SchermataStato";
import { MEDIA_SOTTO_COMPUTER, useMedia } from "@/hooks/useMedia";
import type { ComponentType, ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export interface SoloDaComputerProps {
  /** Perché la pagina vuole un computer, in una frase: "Il menabò si compone trascinando le referenze…". */
  descrizione: string;
  /** Pagina fuori dal layout (menabò, editor del WebPliant): l'avviso copre tutta la finestra. */
  aSchermoIntero?: boolean;
  /** Dove porta "Torna indietro" quando prima non c'è una pagina di Fidelity (nuova scheda, segnalibro). */
  ritorno?: string;
  children: ReactNode;
}

/**
 * Pagine di lavoro fatte per il computer (spec interfaccia-operatore, "Fidelity utilizzabile da
 * telefono"): sotto i 1024 px mostrano un avviso al posto dei loro strumenti, che si usano trascinando
 * col mouse e su uno schermo largo. La pagina sotto non viene montata, quindi non carica niente.
 * Su un computer, o girando un tablet in orizzontale oltre i 1024 px, la pagina compare com'è.
 */
export default function SoloDaComputer({ children, ...avviso }: SoloDaComputerProps) {
  const schermoStretto = useMedia(MEDIA_SOTTO_COMPUTER);
  // Sul computer niente router: la pagina sotto può anche stare fuori da un Router (per esempio nei test)
  return schermoStretto ? <Avviso {...avviso} /> : <>{children}</>;
}

function Avviso({ descrizione, aSchermoIntero = false, ritorno = "/" }: Omit<SoloDaComputerProps, "children">) {
  const navigate = useNavigate();
  const { key } = useLocation();
  // La prima voce del router ha la chiave "default": prima non c'è una pagina di Fidelity a cui tornare
  const tornaIndietro = () => (key === "default" ? navigate(ritorno) : navigate(-1));

  return (
    <SchermataStato
      icona="Monitor"
      titolo="Da usare su un computer"
      descrizione={descrizione}
      aSchermoIntero={aSchermoIntero}
      azioni={
        <Button variant="primary" onClick={tornaIndietro}>
          <Lucide icon="ArrowLeft" aria-hidden="true" className="mr-2 h-4 w-4" />
          Torna indietro
        </Button>
      }
    />
  );
}

/** La pagina avvolta nell'avviso: per l'export di default delle pagine, dentro withSessionCheck. */
export function soloDaComputer<P extends object>(
  Pagina: ComponentType<P>,
  opzioni: Omit<SoloDaComputerProps, "children">
): ComponentType<P> {
  function PaginaSoloDaComputer(props: P) {
    return (
      <SoloDaComputer {...opzioni}>
        <Pagina {...props} />
      </SoloDaComputer>
    );
  }
  PaginaSoloDaComputer.displayName = `SoloDaComputer(${Pagina.displayName ?? Pagina.name ?? "Pagina"})`;
  return PaginaSoloDaComputer;
}
