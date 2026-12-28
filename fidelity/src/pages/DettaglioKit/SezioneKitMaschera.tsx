import Badge from "@/components/Base/Badge";
import { FormCheck } from "@/components/Base/Form";
import Button from "@/components/Base/Button";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import { useNotification } from "@/context/NotificationContext";
import { useFetchTipiExport } from "@/query/query";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { ServerCall } from "../../../lib/server_call";

/**
 * TASK-2a519749: la sezione "Kit maschera" della pagina di un kit figlio, solo per gli utenti di
 * produzione. Mostra i figli del kit maschera, permette di cambiare il pilota (prima Istanta, poi FP:
 * se Istanta non conferma il pilota resta quello di prima) e di modificare i tipi di export del kit
 * maschera.
 */

export interface FiglioKitMaschera {
  guidIdRuntime: string;
  guidCanale: string;
  guidArea: string;
  stato?: string | null;
  nomeCanale: string;
  codiceCanale: string;
  nomeArea: string;
  codiceArea: string;
  pilota: boolean;
}

export interface VistaKitMaschera {
  id: string;
  idPromo: string;
  idDesign: string;
  titolo: string | null;
  idPilota: string;
  canaliScelti: string[];
  areeScelte: string[];
  tipiDiExportInKit: Array<{ tipo_di_export_guid_id: string; tipoDiExportGuidID?: string }>;
  figli: FiglioKitMaschera[];
}

type Risposta = { esito: boolean; content: VistaKitMaschera | null; error: string };

export const chiaveKitMaschera = (idRuntime: string) => ["kitMaschera", "diRuntime", idRuntime];

const messaggioErrore = (errore: unknown, ripiego: string) =>
  errore instanceof Error && errore.message ? errore.message : ripiego;

const etichettaFiglio = (f: FiglioKitMaschera) =>
  `${f.nomeCanale || f.codiceCanale || f.guidCanale}, ${f.nomeArea || f.codiceArea || f.guidArea}`;

const SezioneKitMaschera: React.FC<{ idRuntime: string }> = ({ idRuntime }) => {
  const queryClient = useQueryClient();
  const { showNotification } = useNotification();
  const { data, isLoading, isError } = useQuery({
    queryKey: chiaveKitMaschera(idRuntime),
    queryFn: () => ServerCall.get<Risposta>(`/kitMaschera/diRuntime/${idRuntime}`),
  });
  const kit = data?.content ?? null;
  const { data: tipiExport } = useFetchTipiExport();

  const [pilotaScelto, setPilotaScelto] = useState<string | null>(null);
  const [tipiScelti, setTipiScelti] = useState<string[]>([]);
  const [erroreIstanta, setErroreIstanta] = useState<string | null>(null);

  useEffect(() => {
    if (!kit) return;
    setPilotaScelto(kit.idPilota);
    setTipiScelti(kit.tipiDiExportInKit.map(t => t.tipo_di_export_guid_id || t.tipoDiExportGuidID || "").filter(Boolean));
  }, [kit]);

  const aggiorna = (risposta: Risposta) => {
    queryClient.setQueryData(chiaveKitMaschera(idRuntime), risposta);
    // La lista dei kit della promo porta i badge Pilota / Figlio maschera
    queryClient.invalidateQueries({ queryKey: ["getAllKitPerGestioneLavorazione"] });
  };

  const mutationPilota = useMutation({
    mutationFn: (guidIdRuntime: string) =>
      ServerCall.put<Risposta>(`/kitMaschera/${kit?.id}/pilota`, { guidIdRuntime }),
    onSuccess: (risposta) => {
      setErroreIstanta(null);
      aggiorna(risposta);
      showNotification({ titolo: "Pilota del kit maschera cambiato" }, { variant: "success" });
    },
    onError: (errore) => {
      // Il pilota resta quello di prima: anche la scelta torna li'
      setPilotaScelto(kit?.idPilota ?? null);
      setErroreIstanta(messaggioErrore(errore, "Il cambio del pilota non è riuscito: il pilota resta quello di prima."));
    },
  });

  const mutationTipi = useMutation({
    mutationFn: (tipi: string[]) =>
      ServerCall.put<Risposta>(`/kitMaschera/${kit?.id}/tipiDiExport`, {
        tipiDiExportInKit: tipi.map(id => ({ tipoDiExportGuidID: id, filtro: [] })),
      }),
    onSuccess: (risposta) => {
      aggiorna(risposta);
      showNotification({ titolo: "Tipi di export del kit maschera salvati" }, { variant: "success" });
    },
    onError: (errore) => {
      showNotification(messaggioErrore(errore, "Salvataggio dei tipi di export non riuscito"), { variant: "error" });
    },
  });

  const intestazione = {
    icona: "Layers",
    titolo: "Kit maschera",
    descrizione: "Questo kit è uno dei figli di un kit maschera: Istanta lavora sul pilota e il materiale va ai figli.",
  };

  if (isLoading) {
    return (
      <Sezione {...intestazione}>
        <Skeleton height="80px" className="rounded-card" />
      </Sezione>
    );
  }
  if (isError || !kit) {
    return isError ? (
      <Sezione {...intestazione}>
        <p className="text-sm text-slate-500">Il kit maschera non è stato caricato.</p>
      </Sezione>
    ) : null;
  }

  const tipiSalvati = kit.tipiDiExportInKit.map(t => t.tipo_di_export_guid_id || t.tipoDiExportGuidID || "");
  const tipiCambiati = tipiScelti.length !== tipiSalvati.length || tipiScelti.some(t => !tipiSalvati.includes(t));
  const pilotaCambiato = pilotaScelto !== null && pilotaScelto !== kit.idPilota;

  return (
    <Sezione {...intestazione} className="mb-6">
      <div className="space-y-6">
        <fieldset>
          <legend className="mb-2 font-medium text-slate-700">Pilota</legend>
          <ul className="space-y-1">
            {kit.figli.map(f => (
              <li key={f.guidIdRuntime} className="flex items-center gap-2">
                <FormCheck>
                  <FormCheck.Input
                    type="radio"
                    id={`pilota-${f.guidIdRuntime}`}
                    name="pilota-kit-maschera"
                    value={f.guidIdRuntime}
                    checked={pilotaScelto === f.guidIdRuntime}
                    onChange={() => setPilotaScelto(f.guidIdRuntime)}
                    disabled={mutationPilota.isPending}
                  />
                  <FormCheck.Label htmlFor={`pilota-${f.guidIdRuntime}`} className="text-sm text-slate-700">
                    {etichettaFiglio(f)}
                  </FormCheck.Label>
                </FormCheck>
                {f.pilota && <Badge variant="success" size="sm">Pilota</Badge>}
                {f.guidIdRuntime === idRuntime && <Badge variant="secondary" size="sm">Questo kit</Badge>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            Il materiale già esportato resta sul vecchio pilota: dopo il cambio Istanta lavora sul nuovo.
          </p>
          {erroreIstanta && (
            <p role="alert" className="mt-2 text-sm text-red-600">{erroreIstanta}</p>
          )}
          <Button
            variant="primary"
            size="sm"
            className="mt-3"
            disabled={!pilotaCambiato || mutationPilota.isPending}
            onClick={() => pilotaScelto && mutationPilota.mutate(pilotaScelto)}
          >
            Salva pilota
          </Button>
        </fieldset>

        <fieldset>
          <legend className="mb-2 font-medium text-slate-700">Tipi di export del kit maschera</legend>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {(tipiExport ?? []).map(t => (
              <li key={t.id} className="flex items-center gap-2">
                <FormCheck>
                  <FormCheck.Input
                    type="checkbox"
                    id={`tipo-${t.id}`}
                    checked={tipiScelti.includes(t.id)}
                    onChange={(e) => setTipiScelti(prima => (e.target.checked ? [...prima, t.id] : prima.filter(id => id !== t.id)))}
                    disabled={mutationTipi.isPending}
                  />
                  <FormCheck.Label htmlFor={`tipo-${t.id}`} className="text-sm text-slate-700">{t.nome}</FormCheck.Label>
                </FormCheck>
              </li>
            ))}
          </ul>
          <Button
            variant="primary"
            size="sm"
            className="mt-3"
            disabled={!tipiCambiati || tipiScelti.length === 0 || mutationTipi.isPending}
            onClick={() => mutationTipi.mutate(tipiScelti)}
          >
            Salva tipi di export
          </Button>
        </fieldset>
      </div>
    </Sezione>
  );
};

export default SezioneKitMaschera;
