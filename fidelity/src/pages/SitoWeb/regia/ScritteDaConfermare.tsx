import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import type { SezioneRegia } from "./sezioni";

/** Quante scritte disegnate aspettano un testo: finché non c'è, sul sito non si vedono. */
export function ScritteDaConfermare({ sezioni, onApri }: { sezioni: readonly SezioneRegia[]; onApri: (id: string) => void }) {
  if (sezioni.every(({ scritta }) => scritta === null)) return null;
  const daConfermare = sezioni.filter(({ scritta }) => scritta === "da-confermare");
  const quante = daConfermare.length;
  return (
    <div className="bg-slate-50 px-4 py-3 text-sm">
      {/* Alta uguale con e senza pulsante: scrivendo l'ultima, il campo non deve spostarsi */}
      <div className="flex min-h-9 items-center gap-3">
        <Lucide
          icon={quante > 0 ? "TriangleAlert" : "CircleCheck"}
          aria-hidden="true"
          className={quante > 0 ? "h-4 w-4 flex-none text-amber-700 dark:text-amber-300" : "h-4 w-4 flex-none text-success"}
        />
        <p className="min-w-0 flex-1 font-medium text-slate-800">
          {quante === 0 ? "Scritte confermate" : quante === 1 ? "1 scritta da confermare" : `${quante} scritte da confermare`}
        </p>
        {quante > 0 && (
          <Button type="button" variant="outline-secondary" size="sm" onClick={() => onApri(daConfermare[0].id)}>
            Comincia
          </Button>
        )}
      </div>
      <p className="pl-7 text-slate-600">{quante === 0 ? "Sul sito si vedono quando pubblichi." : quante === 1 ? "Intanto sul sito non si vede." : "Intanto sul sito non si vedono."}</p>
    </div>
  );
}
