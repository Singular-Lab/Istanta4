import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import StatusBadge from "@/components/Base/StatusBadge";
import { useAppSelector } from "@/stores/hooks";
import { selectSideMenuStartPage } from "@/stores/sideMenuSlice_istanta";
import SelettoreTema from "@/themes/Echo/SelettoreTema";
import { indirizzoSulServer } from "@/utils/indirizziServer";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { siApreInNuovaScheda } from "../../../../lib/accessi/pagine";
import { RADICE_SITO, testoGiorno } from "../../../../lib/sitoWeb/percorsi";
import type { ImpostazioniSito } from "../../../../lib/sitoWeb/tipi";

interface BarraAmbienteProps {
  /** Mancano finché non arrivano dal server. */
  impostazioni?: ImpostazioniSito;
  /** L'elenco delle schede. */
  children?: ReactNode;
}

/** La barra dell'ambiente: da dove si è arrivati, di chi è il sito e com'è, le sue schede. Dove non c'è posto le schede vanno su una seconda riga. */
export function BarraAmbiente({ impostazioni, children }: BarraAmbienteProps) {
  // "/" porta alla pagina iniziale di chi lavora: se è proprio il sito web, da qui si esce verso i servizi
  const paginaIniziale = useAppSelector(selectSideMenuStartPage);
  const ritorno = paginaIniziale && siApreInNuovaScheda(paginaIniziale) ? "/hub" : "/";

  return (
    <header className="flex flex-none flex-wrap items-center gap-x-3 border-b border-slate-200 bg-white px-2 sm:px-3 lg:h-14 lg:flex-nowrap">
      <div className="flex h-14 min-w-0 flex-1 items-center gap-3 lg:flex-none xl:max-w-[30rem]">
        <Button as={Link} to={ritorno} title="Torna a Istanta Web Platform" className="flex-none border-transparent px-2 text-slate-600 hover:bg-slate-100">
          <Lucide icon="ChevronLeft" aria-hidden="true" className="h-4 w-4 xl:mr-1" />
          <span className="sr-only xl:not-sr-only">Istanta Web Platform</span>
        </Button>
        <div className="hidden h-6 w-px flex-none bg-slate-200 sm:block" />
        <h1 className="title-section flex-none whitespace-nowrap">Sito web</h1>
        {impostazioni && (
          <>
            <span className="hidden min-w-0 truncate text-sm text-slate-500 xl:block">{impostazioni.nomeGdo}</span>
            <Fase impostazioni={impostazioni} />
          </>
        )}
      </div>
      {children}
      <div className="flex flex-none items-center gap-2">
        <SelettoreTema variante="ghost" />
        {impostazioni?.fase === "in-linea" && (
          <Button as="a" href={indirizzoSulServer(RADICE_SITO)} target="_blank" rel="noopener noreferrer" variant="outline-secondary" className="h-9">
            <Lucide icon="ExternalLink" aria-hidden="true" className="h-4 w-4 sm:mr-2" />
            <span className="sr-only sm:not-sr-only">Apri il sito</span>
          </Button>
        )}
      </div>
    </header>
  );
}

function Fase({ impostazioni: { fase, dataAvvio } }: { impostazioni: ImpostazioniSito }) {
  if (fase === "in-linea") return <StatusBadge tono="success" etichetta="Online" />;
  if (fase === "programmato" && dataAvvio) return <StatusBadge tono="info" etichetta={`Online ${testoGiorno("dal", dataAvvio)}`} />;
  return <StatusBadge tono="neutral" etichetta="Non attivo" />;
}
