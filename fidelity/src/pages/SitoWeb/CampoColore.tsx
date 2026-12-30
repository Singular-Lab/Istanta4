import { FormInput } from "@/components/Base/Form";
import { isColore } from "../../../lib/sitoWeb/validatori";

interface CampoColoreProps {
  nome: string;
  valore: string;
  onChange: (valore: string) => void;
  // id e attributi aria arrivano da FormField e vanno sul campo di testo
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-required"?: boolean;
}

/** Un colore da scegliere dalla tavolozza o da scrivere come #rrggbb. */
export function CampoColore({ nome, valore, onChange, ...attributi }: CampoColoreProps) {
  return (
    <div className="flex items-center gap-2">
      <FormInput
        type="color"
        aria-label={`Scegli il colore: ${nome}`}
        value={isColore(valore) ? valore : "#000000"}
        onChange={evento => onChange(evento.target.value)}
      />
      <FormInput
        {...attributi}
        type="text"
        maxLength={7}
        autoCapitalize="none"
        spellCheck={false}
        className="font-mono"
        value={valore}
        onChange={evento => onChange(evento.target.value.trim())}
      />
    </div>
  );
}
