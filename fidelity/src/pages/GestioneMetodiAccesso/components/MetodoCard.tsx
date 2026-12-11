import Badge from "@/components/Base/Badge";
import Button from "@/components/Base/Button";
import { FormSwitch } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import StatusBadge from "@/components/Base/StatusBadge";
import { TestoVuoto } from "@/components/EmptyState";
import type { TonoStato } from "@/constants/stati";
import clsx from "clsx";
import { useId } from "react";
import type { AuthProviderAdminDTO, StatoSegretoProvider } from "../../../../lib/types";
import { ETICHETTE_SEGRETI, etichettaTipo, TIPI_METODO } from "../utils";

interface MetodoCardProps {
  provider: AuthProviderAdminDTO;
  /** Posizione nella pagina di login, da 1. */
  posizione: number;
  primo: boolean;
  ultimo: boolean;
  occupato: boolean;
  riordinabile: boolean;
  onSposta: (direzione: -1 | 1) => void;
  onCambiaStato: () => void;
  onProva: () => void;
  onModifica: () => void;
  onElimina: () => void;
}

/** Stato di un segreto: tono e icona della sua pastiglia. */
export const CLASSI_SEGRETO: Record<StatoSegretoProvider, { tono: TonoStato; icona: string; testo: string }> = {
  cifrato: { tono: "neutral", icona: "Lock", testo: "cifrato" },
  in_chiaro: { tono: "warning", icona: "LockOpen", testo: "in chiaro" },
  assente: { tono: "neutral", icona: "CircleDashed", testo: "non impostato" },
};

const isImmagine = (icona: string) => icona.startsWith("data:image/") || /^https?:\/\//.test(icona);

const MetodoCard = ({
  provider,
  posizione,
  primo,
  ultimo,
  occupato,
  riordinabile,
  onSposta,
  onCambiaStato,
  onProva,
  onModifica,
  onElimina,
}: MetodoCardProps) => {
  const domini = Array.isArray(provider.config_server.domini_ammessi) ? (provider.config_server.domini_ammessi as string[]) : [];
  const iconaTipo = TIPI_METODO.find((t) => t.value === provider.tipo)?.icona ?? "Key";
  const idInterruttore = useId();

  return (
    <div className="overflow-hidden rounded-card border border-slate-200 bg-white">
      <div className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            {riordinabile && (
              <div className="flex flex-col items-center gap-0.5">
                <span
                  className="font-mono text-xs tabular-nums text-slate-400"
                  title={`Posizione ${posizione} nella pagina di login`}
                >
                  {posizione}
                </span>
                <IconButton
                  icona="ChevronUp"
                  etichetta={`Sposta ${provider.nome} su`}
                  misura="sm"
                  disabled={primo || occupato}
                  onClick={() => onSposta(-1)}
                />
                <IconButton
                  icona="ChevronDown"
                  etichetta={`Sposta ${provider.nome} giù`}
                  misura="sm"
                  disabled={ultimo || occupato}
                  onClick={() => onSposta(1)}
                />
              </div>
            )}
            <div
              className={clsx(
                "w-12 h-12 rounded-card flex items-center justify-center shrink-0 overflow-hidden",
                provider.attivo ? "bg-primary/10 text-primary" : "bg-slate-100 text-slate-400"
              )}
            >
              {isImmagine(provider.icona)
                ? <img src={provider.icona} alt="" className="w-6 h-6 object-contain" />
                : <Lucide icon={provider.icona || "Key"} className="w-6 h-6" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="title-card">{provider.nome}</h3>
                <Badge variant="secondary" size="sm" border className="font-mono">
                  {provider.codice}
                </Badge>
              </div>
              {provider.descrizione ? (
                <p className="mt-1 text-sm text-slate-500 line-clamp-2">{provider.descrizione}</p>
              ) : (
                <TestoVuoto className="mt-1">Nessuna descrizione</TestoVuoto>
              )}
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <Lucide icon={iconaTipo} aria-hidden="true" className="h-3.5 w-3.5" />
                  {etichettaTipo(provider.tipo)}
                </span>
                {Object.entries(provider.segreti ?? {}).map(([nome, stato]) => (
                  <StatusBadge
                    key={nome}
                    tono={CLASSI_SEGRETO[stato].tono}
                    icon={CLASSI_SEGRETO[stato].icona}
                    etichetta={`${ETICHETTE_SEGRETI[nome] ?? nome}: ${CLASSI_SEGRETO[stato].testo}`}
                  />
                ))}
                {domini.length > 0 && (
                  <StatusBadge tono="neutral" icon="AtSign" etichetta={domini.join(", ")} />
                )}
                {provider.ruoli_ammessi && provider.ruoli_ammessi.length > 0 && (
                  <StatusBadge tono="neutral" icon="Users" etichetta={provider.ruoli_ammessi.join(", ")} />
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <FormSwitch className="mr-1">
              <FormSwitch.Input
                id={idInterruttore}
                type="checkbox"
                checked={provider.attivo}
                disabled={occupato}
                aria-label={provider.attivo ? `Disattiva ${provider.nome}` : `Attiva ${provider.nome}`}
                onChange={onCambiaStato}
              />
              <FormSwitch.Label htmlFor={idInterruttore} className={clsx("ml-1.5 text-xs", provider.attivo ? "text-slate-700" : "text-slate-500")}>
                {provider.attivo ? "Attivo" : "Disattivo"}
              </FormSwitch.Label>
            </FormSwitch>
            <Button variant="outline-secondary" size="sm" onClick={onProva}>
              <Lucide icon="Stethoscope" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              Prova
            </Button>
            <Button variant="outline-secondary" size="sm" onClick={onModifica}>
              <Lucide icon="PencilLine" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              Modifica
            </Button>
            {provider.tipo !== "internal" && (
              <IconButton
                icona="Trash2"
                etichetta={`Elimina ${provider.nome}`}
                variante="danger"
                disabled={occupato}
                onClick={onElimina}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MetodoCard;
