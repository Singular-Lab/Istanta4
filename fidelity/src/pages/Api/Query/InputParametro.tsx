import Button from "@/components/Base/Button";
import { FormCheck, FormInput, FormSelect } from "@/components/Base/Form";
import Lucide from "@/components/Base/Lucide";
import type { OpzioniSorgenti, ParametroDato } from "./types";

export interface FiltroUi {
  field: string;
  operator: string;
  value: string;
}

const OPERATORI = [
  { value: "equals", label: "Uguale a" },
  { value: "not_equals", label: "Diverso da" },
  { value: "greater_than", label: "Maggiore di" },
  { value: "less_than", label: "Minore di" },
  { value: "contains", label: "Contiene" },
  { value: "not_contains", label: "Non contiene" },
  { value: "in", label: "In lista" },
  { value: "not_in", label: "Non in lista" },
];

/** Espressioni suggerite per le date: il server le calcola a ogni chiamata, nel fuso di Roma. */
const ESPRESSIONI_DATA = ["oggi", "oggi-7g", "oggi+7g", "oggi+30g", "inizio_settimana", "fine_settimana", "inizio_mese", "fine_mese", "inizio_mese+1m", "fine_mese+1m", "inizio_anno", "fine_anno"];

/** Valore di un parametro come lo tiene l'interfaccia: testo, elenco o gruppi di filtri. */
export type ValoreUi = string | string[] | FiltroUi[][] | undefined;

/** Il valore da mandare al server, o undefined se è vuoto. */
export function valorePerServer(parametro: ParametroDato, valore: ValoreUi): unknown {
  if (valore === undefined || valore === "") return undefined;
  if (parametro.tipo === "filtri") {
    const gruppi = (valore as FiltroUi[][]).map((g) => g.filter((f) => f.field.trim() && f.value !== "")).filter((g) => g.length > 0);
    return gruppi.length > 0 ? gruppi : undefined;
  }
  if (parametro.tipo === "elenco") return (valore as string[]).length > 0 ? valore : undefined;
  return valore;
}

/** Il valore salvato dal server, come lo vuole l'interfaccia. */
export function valoreDaServer(parametro: ParametroDato, valore: unknown): ValoreUi {
  if (valore === undefined || valore === null) return undefined;
  if (parametro.tipo === "filtri") return valore as FiltroUi[][];
  if (parametro.tipo === "elenco") return valore as string[];
  return String(valore);
}

function EditorFiltri({ valore, onChange, suggerimenti }: { valore: FiltroUi[][]; onChange: (v: FiltroUi[][]) => void; suggerimenti: string }) {
  const cambia = (g: number, f: number, parziale: Partial<FiltroUi>) =>
    onChange(valore.map((gruppo, i) => (i === g ? gruppo.map((filtro, j) => (j === f ? { ...filtro, ...parziale } : filtro)) : gruppo)));
  const nuovo: FiltroUi = { field: "", operator: "equals", value: "" };
  return (
    <div className="space-y-2">
      {valore.map((gruppo, g) => (
        <div key={g} className="space-y-2 rounded-card border border-slate-200 p-3">
          {gruppo.map((f, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,2fr)_auto] items-center gap-2">
              <FormInput aria-label="Campo del filtro" list={suggerimenti} value={f.field} placeholder="Campo" className="font-mono text-sm" onChange={(e) => cambia(g, i, { field: e.target.value })} />
              <FormSelect aria-label="Operatore" value={f.operator} onChange={(e) => cambia(g, i, { operator: e.target.value })}>
                {OPERATORI.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </FormSelect>
              <FormInput aria-label="Valore del filtro" value={f.value} placeholder="Valore" onChange={(e) => cambia(g, i, { value: e.target.value })} />
              <Button
                variant="outline-secondary"
                size="sm"
                aria-label="Togli la condizione"
                onClick={() => onChange(valore.map((gr, k) => (k === g ? gr.filter((_, j) => j !== i) : gr)).filter((gr) => gr.length > 0))}
              >
                <Lucide icon="X" aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button variant="outline-secondary" size="sm" onClick={() => onChange(valore.map((gr, k) => (k === g ? [...gr, nuovo] : gr)))}>
            <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
            Condizione
          </Button>
        </div>
      ))}
      <Button variant="outline-secondary" size="sm" onClick={() => onChange([...valore, [nuovo]])}>
        <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
        Gruppo di condizioni
      </Button>
    </div>
  );
}

interface InputParametroProps {
  parametro: ParametroDato;
  valore: ValoreUi;
  onChange: (valore: ValoreUi) => void;
  opzioni?: OpzioniSorgenti;
  /** id del datalist con i campi suggeriti, per i filtri. */
  suggerimenti?: string;
}

/** Il campo giusto per il tipo del parametro: testo, scelta, numero, elenco di valori o filtri. */
export default function InputParametro({ parametro, valore, onChange, opzioni, suggerimenti = "campi-suggeriti" }: InputParametroProps) {
  const id = `parametro-${parametro.nome}`;
  switch (parametro.tipo) {
    case "filtri":
      return <EditorFiltri valore={(valore as FiltroUi[][] | undefined) ?? []} onChange={onChange} suggerimenti={suggerimenti} />;
    case "booleano":
      return (
        <FormSelect id={id} aria-label={parametro.titolo} value={(valore as string) ?? ""} onChange={(e) => onChange(e.target.value)}>
          <option value="">Non indicato</option>
          <option value="true">Sì</option>
          <option value="false">No</option>
        </FormSelect>
      );
    case "elenco": {
      const scelte = (valore as string[] | undefined) ?? [];
      const elenco =
        parametro.nome === "template" ? (opzioni?.templates ?? []).map((t) => ({ valore: t.guidId, etichetta: t.titolo }))
        : parametro.nome === "tipo_export" ? (opzioni?.tipiExport ?? []).map((t) => ({ valore: t.codice, etichetta: `${t.nome} (${t.codice})` }))
        : null;
      if (!elenco) {
        return <FormInput id={id} aria-label={parametro.titolo} value={scelte.join(", ")} placeholder="Valori separati da virgola" onChange={(e) => onChange(e.target.value.split(",").map((v) => v.trim()).filter(Boolean))} />;
      }
      return (
        <div className="grid max-h-52 grid-cols-1 gap-2 overflow-y-auto md:grid-cols-2">
          {elenco.map((voce) => (
            <FormCheck key={voce.valore} className="rounded-control border border-slate-200 p-2 hover:bg-slate-50">
              <FormCheck.Input
                id={`${id}-${voce.valore}`}
                type="checkbox"
                checked={scelte.includes(voce.valore)}
                onChange={() => onChange(scelte.includes(voce.valore) ? scelte.filter((v) => v !== voce.valore) : [...scelte, voce.valore])}
                className="mr-2"
              />
              <FormCheck.Label htmlFor={`${id}-${voce.valore}`}>{voce.etichetta}</FormCheck.Label>
            </FormCheck>
          ))}
        </div>
      );
    }
    case "data": {
      const lista = `${id}-espressioni`;
      return (
        <>
          <FormInput
            id={id}
            aria-label={parametro.titolo}
            list={lista}
            value={(valore as string) ?? ""}
            placeholder="2026-12-01 oppure oggi+7g"
            className="font-mono text-sm"
            onChange={(e) => onChange(e.target.value)}
          />
          <datalist id={lista}>
            {ESPRESSIONI_DATA.map((e) => <option key={e} value={e} />)}
          </datalist>
        </>
      );
    }
    case "intero":
      return <FormInput id={id} aria-label={parametro.titolo} type="number" value={(valore as string) ?? ""} className="tabular-nums" onChange={(e) => onChange(e.target.value)} />;
    default:
      if (parametro.valori) {
        return (
          <FormSelect id={id} aria-label={parametro.titolo} value={(valore as string) ?? ""} onChange={(e) => onChange(e.target.value)}>
            <option value="">{parametro.predefinito ? `Predefinito: ${String(parametro.predefinito)}` : "Non indicato"}</option>
            {parametro.valori.map((v) => <option key={v} value={v}>{v}</option>)}
          </FormSelect>
        );
      }
      return <FormInput id={id} aria-label={parametro.titolo} value={(valore as string) ?? ""} onChange={(e) => onChange(e.target.value)} />;
  }
}
