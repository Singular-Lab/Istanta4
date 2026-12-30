import PageError from "@/components/Base/PageError";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import { useNotification } from "@/context/NotificationContext";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ServerCall } from "../../../lib/server_call";
import type { VistaTipiDiExport } from "../../../lib/tipiDiExportKit";
import SceltaTipiDiExport from "./SceltaTipiDiExport";

type Risposta = { esito: boolean; content: VistaTipiDiExport; error: string };

export const chiaveTipiDiExport = (idRuntime: string) => ["kitRuntime", idRuntime, "tipiDiExport"];

/**
 * TASK-4a7463f3: i tipi di export di un kit avviato, per gli utenti di produzione. Il server li cambia prima
 * in Istanta e poi in FP: se Istanta non conferma restano quelli di prima. I figli di un kit maschera non
 * hanno questa sezione: i loro tipi si cambiano dalla sezione Kit maschera.
 */
function SezioneTipiDiExport({ idRuntime, onSalvati }: { idRuntime: string; onSalvati?: () => void }) {
  const queryClient = useQueryClient();
  const { showNotification } = useNotification();
  // Il materiale arriva da Istanta anche a pagina aperta: si rilegge a ogni apertura
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: chiaveTipiDiExport(idRuntime),
    queryFn: () => ServerCall.get<Risposta>(`/kitRuntime/${idRuntime}/tipiDiExport`),
    staleTime: 0,
  });

  const salva = useMutation({
    mutationFn: (tipi: string[]) =>
      ServerCall.put<Risposta>(`/kitRuntime/${idRuntime}/tipiDiExport`, {
        tipiDiExportInKit: tipi.map(id => ({ tipoDiExportGuidID: id })),
      }),
    onSuccess: (risposta) => {
      queryClient.setQueryData(chiaveTipiDiExport(idRuntime), risposta);
      void queryClient.invalidateQueries({ queryKey: ["getAllKitPerGestioneLavorazione"] });
      showNotification({ titolo: "Tipi di export del kit salvati" }, { variant: "success" });
      onSalvati?.();
    },
  });

  return (
    <Sezione icona="FileOutput" titolo="Tipi di export" descrizione="Cosa si può esportare da InDesign per questo kit." className="mb-6">
      {isLoading ? (
        <Skeleton height="80px" className="rounded-card" />
      ) : data?.content ? (
        <SceltaTipiDiExport
          legenda="Tipi di export"
          soloLettori
          vista={data.content}
          inCorso={salva.isPending}
          errore={salva.isError ? salva.error.message || "Salvataggio dei tipi di export non riuscito." : null}
          onSalva={(tipi) => salva.mutate(tipi)}
        />
      ) : (
        <PageError compatta titolo="Tipi di export non caricati" motivo={error?.message || "Il servizio non ha risposto."} onRiprova={() => void refetch()} />
      )}
    </Sezione>
  );
}

export default SezioneTipiDiExport;
