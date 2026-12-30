import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { testoTrattenute, type SezioneRegia } from "./sezioni";

interface AvvisoCapitoloProps {
  sezione: SezioneRegia;
  /** Rimette nella sezione tutte le offerte tenute fuori; se era da decidere, la mostra. */
  onMostra: () => void;
  onNascondi: () => void;
}

/** Una sezione con le offerte di un'altra, nascosta o riservata: finché non si decide non le vede nessuno. */
export function AvvisoCapitolo({ sezione: { nonSiVede, trattenute }, onMostra, onNascondi }: AvvisoCapitoloProps) {
  if (nonSiVede === "da-decidere") {
    return (
      <Alert variant="soft-warning" icona="TriangleAlert" titolo="Questa sezione va sul sito?" className="px-4 py-3 text-sm">
        <p className="text-slate-700">Sembra una sezione che era nascosta o riservata: ha quasi tutte le sue offerte. Finché non decidi, non la vede nessuno.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="primary" size="sm" onClick={onMostra}>
            Mostrala
          </Button>
          <Button type="button" variant="outline-secondary" size="sm" onClick={onNascondi}>
            Nascondila
          </Button>
        </div>
      </Alert>
    );
  }
  if (nonSiVede !== null || trattenute.length === 0) return null;
  const una = trattenute.length === 1;
  return (
    <Alert variant="soft-warning" icona="TriangleAlert" titolo={testoTrattenute(trattenute)} className="px-4 py-3 text-sm">
      <p className="text-slate-700">
        {una ? "Era" : "Erano"} in una sezione nascosta o riservata, e quella scelta vale ancora. Se {una ? "la" : "le"} rimetti, qui {una ? "la" : "le"} vedono tutti.
      </p>
      <Button type="button" variant="outline-secondary" size="sm" className="mt-3" onClick={onMostra}>
        {una ? "Rimettila" : "Rimettile"}
      </Button>
    </Alert>
  );
}
