import Badge from "@/components/Base/Badge";
import Button from "@/components/Base/Button";
import { FormCheck } from "@/components/Base/Form";
import { testoPermessoMancante } from "@/components/PermissionGate";
import { usePermission } from "@/context/PermissionContext";
import { useEffect, useId, useState } from "react";
import { PERMESSI } from "../../../lib/accessi/catalogo";
import type { VistaTipiDiExport } from "../../../lib/tipiDiExportKit";

interface SceltaTipiDiExportProps {
  /** Titolo del gruppo; `soloLettori` se la sezione che lo contiene ha già lo stesso titolo. */
  legenda: string;
  soloLettori?: boolean;
  vista: VistaTipiDiExport;
  inCorso: boolean;
  /** Il rifiuto dell'ultimo salvataggio: la scelta fatta resta, per riprovare. */
  errore: string | null;
  onSalva: (tipi: string[]) => void;
}

/**
 * Le caselle dei tipi di export di un kit avviato (TASK-4a7463f3), per i kit normali e per i kit maschera.
 * Un tipo con del materiale resta spuntato. Se i tipi non si possono cambiare mostra quelli del kit e il motivo.
 */
function SceltaTipiDiExport({ legenda, soloLettori = false, vista, inCorso, errore, onSalva }: SceltaTipiDiExportProps) {
  const id = useId();
  const puoCambiare = usePermission(PERMESSI.KIT_RUNTIME.CAMBIA_STATO);
  const [scelti, setScelti] = useState<string[]>(vista.scelti);

  useEffect(() => setScelti(vista.scelti), [vista.scelti]);

  const motivo = vista.blocco ?? (puoCambiare ? null : testoPermessoMancante(PERMESSI.KIT_RUNTIME.CAMBIA_STATO));
  const cambiati = scelti.length !== vista.scelti.length || scelti.some(tipo => !vista.scelti.includes(tipo));
  const titolo = <legend className={soloLettori ? "sr-only" : "mb-2 font-medium text-slate-700"}>{legenda}</legend>;

  if (motivo) {
    return (
      <fieldset>
        {titolo}
        <ul className="flex flex-wrap gap-2">
          {vista.disponibili.filter(tipo => vista.scelti.includes(tipo.id)).map(tipo => (
            <li key={tipo.id}><Badge variant="secondary" size="sm">{tipo.nome}</Badge></li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-slate-500">{motivo}</p>
      </fieldset>
    );
  }

  return (
    <fieldset>
      {titolo}
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {vista.disponibili.map(tipo => {
          const conMateriale = vista.scelti.includes(tipo.id) && vista.conMateriale.includes(tipo.id);
          return (
            <li key={tipo.id} className="flex flex-wrap items-center gap-x-2">
              <FormCheck>
                <FormCheck.Input
                  type="checkbox"
                  id={`${id}-${tipo.id}`}
                  checked={scelti.includes(tipo.id)}
                  onChange={(e) => setScelti(prima => (e.target.checked ? [...prima, tipo.id] : prima.filter(altro => altro !== tipo.id)))}
                  disabled={inCorso || conMateriale}
                  aria-describedby={conMateriale ? `${id}-${tipo.id}-materiale` : undefined}
                />
                <FormCheck.Label htmlFor={`${id}-${tipo.id}`} className="text-sm text-slate-700">{tipo.nome}</FormCheck.Label>
              </FormCheck>
              {conMateriale && (
                <span id={`${id}-${tipo.id}-materiale`} className="text-xs text-slate-500">Ha già del materiale: non si toglie</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-slate-500">
        In InDesign il documento già aperto va riaperto per vedere i tipi nuovi.
      </p>
      {errore && <p role="alert" className="mt-2 text-sm text-red-600">{errore}</p>}
      <Button
        type="button"
        variant="primary"
        size="sm"
        className="mt-3"
        disabled={!cambiati || scelti.length === 0 || inCorso}
        onClick={() => onSalva(scelti)}
      >
        Salva tipi di export
      </Button>
    </fieldset>
  );
}

export default SceltaTipiDiExport;
