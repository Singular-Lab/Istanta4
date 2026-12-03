import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import { usePermissionContext } from "@/context/PermissionContext";
import { PERMISSIONS } from "@/constants/permissions";
import { useSocket } from "@/hooks/useSocket";
import { useFetchAvvisoManutenzione } from "@/query/query";
import { formatData } from "@/utils/format";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ServerCall } from "../../../lib/server_call";
import { AvvisoManutenzione } from "../../../lib/types";

// Pulsante sulla fascia gialla dell'avviso: icona bianca e fondo chiaro al passaggio

function calcMinutiRimanenti(avviso: AvvisoManutenzione): number {
  if (!avviso.minutiRimanenti || !avviso.creatoIl) return 0;
  const creatoIl = new Date(avviso.creatoIl).getTime();
  const minutiPassati = Math.floor((Date.now() - creatoIl) / 60000);
  return Math.max(0, avviso.minutiRimanenti - minutiPassati);
}

export default function MaintenanceBanner() {
  const { hasPermission } = usePermissionContext();
  const { data: avvisoRemoto } = useFetchAvvisoManutenzione();
  const [avviso, setAvviso] = useState<AvvisoManutenzione | null | undefined>(undefined);
  const [minutiRimanenti, setMinutiRimanenti] = useState<number>(0);
  const socket = useSocket();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (avvisoRemoto !== undefined) {
      setAvviso(avvisoRemoto);
      if (avvisoRemoto?.minutiRimanenti) {
        setMinutiRimanenti(calcMinutiRimanenti(avvisoRemoto));
      }
    }
  }, [avvisoRemoto]);

  useEffect(() => {
    if (!socket) return;
    const handleAvviso = (data: AvvisoManutenzione | null) => {
      setAvviso(data);
      if (data?.minutiRimanenti) setMinutiRimanenti(calcMinutiRimanenti(data));
      queryClient.invalidateQueries({ queryKey: ["avviso-manutenzione"] });
    };
    socket.on("avviso_manutenzione", handleAvviso);
    return () => { socket.off("avviso_manutenzione", handleAvviso); };
  }, [socket, queryClient]);

  useEffect(() => {
    if (!avviso?.minutiRimanenti) return;
    const interval = setInterval(() => setMinutiRimanenti(calcMinutiRimanenti(avviso)), 60000);
    return () => clearInterval(interval);
  }, [avviso]);

  const deleteMutation = useMutation({
    mutationFn: () => ServerCall.delete("/avviso-manutenzione"),
    onSuccess: () => {
      setAvviso(null);
      queryClient.invalidateQueries({ queryKey: ["avviso-manutenzione"] });
    },
  });

  if (!avviso?.attivo) return null;

  const isCountdown = !!avviso.minutiRimanenti;
  const isSuperadmin = hasPermission(PERMISSIONS.SISTEMA.MANUTENZIONE);

  return (
    <div role="status" className="fixed top-0 left-0 right-0 z-[60] bg-warning text-white px-5 py-2.5 flex items-center justify-between gap-3 shadow-sm">
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <Lucide icon="TriangleAlert" aria-hidden="true" className="w-4 h-4 flex-shrink-0" />
        <span className="text-sm font-medium leading-snug">
          {isCountdown ? (
            minutiRimanenti > 0 ? (
              <>
                Il sistema andrà offline per manutenzione tra{" "}
                <strong>{minutiRimanenti} {minutiRimanenti === 1 ? "minuto" : "minuti"}</strong>
              </>
            ) : (
              <>Il sistema potrebbe andare offline per manutenzione a breve</>
            )
          ) : (
            <>
              Il sistema sarà offline per manutenzione il{" "}
              <strong>{formatData(avviso.giorno)}</strong> dalle{" "}
              <strong>{avviso.oraInizio}</strong> alle{" "}
              <strong>{avviso.oraFine}</strong>
            </>
          )}
          {avviso.messaggioExtra && (
            <span className="ml-2 opacity-80">- {avviso.messaggioExtra}</span>
          )}
        </span>
      </div>
      {isSuperadmin && (
        <IconButton
          icona="X"
          etichetta="Rimuovi avviso"
          misura="sm"
          suggerimento="bottom"
          onClick={() => deleteMutation.mutate()}
          loading={deleteMutation.isPending}
          variante="su-scuro" className="flex-shrink-0"
        />
      )}
    </div>
  );
}
