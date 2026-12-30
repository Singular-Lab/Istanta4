import Button from "@/components/Base/Button";
import type { PromoInRegia, Regia, VesteScelta } from "../../../../lib/sitoWeb/regia/tipi";
import { elenca } from "./frasi";
import { areeConEccezione } from "./contenuto";

/** Dice quali aree hanno una scelta tutta loro; quella guardata può tornare come le altre. */
export function Eccezioni({
  voce,
  aree,
  regia,
  idArea,
  onComeLeAltre,
}: {
  voce: keyof VesteScelta;
  aree: PromoInRegia["aree"];
  regia: Regia;
  /** L'area guardata. */
  idArea: string;
  onComeLeAltre: () => void;
}) {
  const diverse = areeConEccezione(regia, voce, aree.map(({ area }) => area.id));
  if (diverse.length === 0) return null;
  const nomi = aree.filter(({ area }) => diverse.includes(area.id)).map(({ area }) => area.nome);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
      <span>
        {nomi.length > 1 ? "Hanno una scelta diversa" : "Ha una scelta diversa"}: {elenca(nomi)}.
      </span>
      {diverse.includes(idArea) && (
        <Button type="button" variant="link" size="sm" className="px-0" onClick={onComeLeAltre}>
          Rimetti come le altre aree
        </Button>
      )}
    </div>
  );
}
