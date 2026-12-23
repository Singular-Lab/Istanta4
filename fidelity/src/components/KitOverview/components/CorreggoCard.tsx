import Alert from "@/components/Base/Alert";
import ElencoDati from "@/components/Base/ElencoDati";
import Lucide from "@/components/Base/Lucide";
import Sezione from "@/components/Base/Sezione";
import StatusBadge from "@/components/Base/StatusBadge";
import type { TonoStato } from "@/constants/stati";
import { formatDataOra } from "@/utils/format";
import { FC, useMemo } from "react";
import { eExportCorreggo, STATO_LOG_FILE } from "../../../../lib/enums";
import { FileItemKit, OggettoTipiDiExport } from "../../../../lib/types";

interface CorreggoCardProps {
  correggoFile?: FileItemKit;
  filesData: FileItemKit[];
  tipiDiExportInKit?: OggettoTipiDiExport[];
}

const STATO_CONFIG: Record<string, { label: string; tono: TonoStato; icon: string }> = {
  [STATO_LOG_FILE.IN_ATTESA_DI_CORREGGO]: { label: "In attesa", tono: "warning", icon: "Clock" },
  [STATO_LOG_FILE.CORREGGO_PUBBLICATO]: { label: "Pubblicato", tono: "success", icon: "CheckCircle2" },
  [STATO_LOG_FILE.CORREGGO_ERRORE]: { label: "Errore", tono: "danger", icon: "XCircle" },
};

const CorreggoCard: FC<CorreggoCardProps> = ({ correggoFile: correggoFileProp, filesData, tipiDiExportInKit = [] }) => {
  const correggoFile = useMemo(() => {
    // Use pre-identified file if provided (preferred path)
    if (correggoFileProp) return correggoFileProp;
    // Fallback: il tipo di export del file, per id o per codice salvato; e' Correggo se lo dice il nome (TASK-7761b5e1)
    return filesData.find(f => {
      const exportType = tipiDiExportInKit.find(t => t.tipoDiExportGuidID === f.tipo_export)
        ?? (f.tipo_export_codice ? tipiDiExportInKit.find(t => t.codice === f.tipo_export_codice) : undefined);
      return eExportCorreggo(exportType?.nome);
    });
  }, [correggoFileProp, filesData, tipiDiExportInKit]);

  // Move hooks above any early return
  const log = correggoFile?.log;
  const stato = log?.stato;
  const versione = log?.versione ?? 1;

  // Get the latest CORREGGO-specific version from log entries
  const versioneCorreggo = useMemo(() => {
    if (!log?.logs?.length) return null;
    const lastEntry = [...log.logs].reverse().find(
      l => l.dettagli_aggiuntivi?.versione_pubblicata_correggo != null
    );
    return lastEntry?.dettagli_aggiuntivi?.versione_pubblicata_correggo ?? null;
  }, [log?.logs]);


  const lastLogEntry = log?.logs?.length ? log.logs[log.logs.length - 1] : null;
  const config = stato ? STATO_CONFIG[stato] : null;

  if (!correggoFile) return null;
  return (
    <Sezione icona="FileCheck" titolo="Correggo" descrizione="Stato pubblicazione PDF">
      <div className="space-y-3">
        <div className="flex items-center gap-2 rounded-control border border-slate-100 bg-slate-50 p-3">
          <Lucide icon="FileText" aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-400" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-700" title={correggoFile.nome_originale || correggoFile.nome}>
              {correggoFile.nome}
            </p>
            {correggoFile.pages && (
              <p className="text-xs text-slate-500">{correggoFile.pages} {correggoFile.pages === 1 ? "pagina" : "pagine"}</p>
            )}
          </div>
        </div>

        <ElencoDati
          disposizione="righe"
          voci={[
            { etichetta: "Versione", valore: <span className="font-semibold">v{versioneCorreggo ?? versione}</span> },
            ...(config
              ? [{ etichetta: "Stato", valore: <StatusBadge tono={config.tono} etichetta={config.label} icon={config.icon} /> }]
              : []),
            ...(lastLogEntry ? [{ etichetta: "Ultimo aggiornamento", valore: formatDataOra(lastLogEntry.data_notifica) }] : []),
          ]}
        />

        {stato === STATO_LOG_FILE.CORREGGO_ERRORE && lastLogEntry?.messaggio && (
          <Alert variant="soft-danger" className="text-xs">
            {lastLogEntry.messaggio}
          </Alert>
        )}
      </div>
    </Sezione>
  );
};

export default CorreggoCard;
