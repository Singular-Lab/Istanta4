import { RUNTIME_KIT } from '../../../lib/types';

// TASK-2a519749: spostata da KitRuntimeService.ts per usarla anche nei dati dei kit maschera
// (services/kitMaschera.ts) senza import circolari; KitRuntimeService la importa da qui.
/** Maps a raw PG RuntimeKit (snake_case) to the camelCase shape expected by the client */
type RigaGrezza = Record<string, unknown>;

export function normalizeRuntimeKitFromPg(riga: object): RUNTIME_KIT {
  const raw = riga as RigaGrezza;
  const rawTipi = (raw.tipiDiExportInKit ?? raw.tipi_di_export_in_kit ?? []) as RigaGrezza[];
  return {
    ...raw,
    guidId: raw.guidId ?? raw.id,
    guidArea: raw.guidArea ?? raw.id_area,
    guidCanale: raw.guidCanale ?? raw.id_canale,
    guidFormato: raw.guidFormato ?? raw.id_formato,
    guidIdDesign: raw.guidIdDesign ?? raw.id_design,
    guidIdRaccoglitore: raw.guidIdRaccoglitore ?? raw.id_raccoglitore,
    idPromo: raw.idPromo ?? raw.id_promo,
    tipiDiExportInKit: rawTipi.map((t) => ({
      ...t,
      tipoDiExportGuidID: t.tipoDiExportGuidID ?? t.tipo_di_export_guid_id,
      useWebhook: t.useWebhook ?? t.use_webhook,
      webhookEvents: t.webhookEvents ?? t.webhook_events,
    })),
    quantitaCopie: raw.quantitaCopie ?? raw.quantita_copie,
    filtroContesto: raw.filtroContesto ?? raw.filtro_contesto ?? [],
    nomeArea: raw.nomeArea ?? raw.nome_area,
    nomeCanale: raw.nomeCanale ?? raw.nome_canale,
    codiceArea: raw.codiceArea ?? raw.codice_area,
    codiceCanale: raw.codiceCanale ?? raw.codice_canale,
    inizioLavorazione: raw.inizioLavorazione ?? raw.inizio_lavorazione,
    fineLavorazione: raw.fineLavorazione ?? raw.fine_lavorazione,
    files: raw.files ?? raw.files_data ?? [],
  } as unknown as RUNTIME_KIT;
}
