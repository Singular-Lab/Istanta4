import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import { etichettaScorciatoiaRicerca, SCORCIATOIE_RICERCA_VELOCE } from "./scorciatoia";

/**
 * La casella della ricerca veloce nella barra in alto. Un pulsante vero: si raggiunge con Tab e si apre
 * con Invio o spazio, come con Ctrl K (Cmd K sul Mac) o con / fuori dai campi di testo.
 */
export default function PulsanteRicercaVeloce({ onApri }: { onApri: () => void }) {
  return (
    <Button
      type="button"
      aria-keyshortcuts={SCORCIATOIE_RICERCA_VELOCE}
      onClick={onApri}
      className="bg-bianco/10 border-transparent w-[300px] 2xl:w-[350px] justify-start py-2 px-3.5 font-normal text-white/60 hover:bg-bianco/15 transition-colors duration-300 hover:duration-100"
    >
      <Lucide icon="Search" aria-hidden="true" className="h-5 w-5" />
      <span className="ml-2.5 mr-auto">Ricerca veloce...</span>
      <span aria-hidden="true">{etichettaScorciatoiaRicerca()}</span>
    </Button>
  );
}
