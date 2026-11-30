import Lucide from "@/components/Base/Lucide";
import { useNotification } from "@/context/NotificationContext";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ServerCall } from "../../../../lib/server_call";
import type {
  Catalogo,
  ChiaveGdo,
  ChiaveGenerata,
  OpzioniNuovaChiave,
  UsoChiave,
  OpzioniSorgenti,
} from "./types";

const BASE = "/api-gdo";

interface Esito<T> {
  success: boolean;
  data: T;
}

const dati = async <T,>(promessa: Promise<Esito<T>>): Promise<T> => (await promessa).data;

export const chiaviApiGdo = {
  catalogo: ["api-gdo", "catalogo"] as const,
  chiavi: ["api-gdo", "chiavi"] as const,
  opzioni: ["api-gdo", "opzioni-sorgenti"] as const,
};

export const useCatalogo = () =>
  useQuery({ queryKey: chiaviApiGdo.catalogo, queryFn: () => dati(ServerCall.get<Esito<Catalogo>>(`${BASE}/catalogo`)) });

export const useChiavi = () =>
  useQuery({ queryKey: chiaviApiGdo.chiavi, queryFn: () => dati(ServerCall.get<Esito<ChiaveGdo[]>>(`${BASE}/chiavi`)) });

export const useOpzioniSorgenti = () =>
  useQuery({
    queryKey: chiaviApiGdo.opzioni,
    queryFn: () => dati(ServerCall.get<Esito<OpzioniSorgenti>>(`${BASE}/opzioni-sorgenti`)),
    staleTime: 5 * 60 * 1000,
  });

/** Notifica di esito: stessa forma delle altre pagine di gestione delle API. */
export function useNotificaEsito() {
  const { showNotification } = useNotification();
  return (esito: "ok" | "errore", titolo: string, dettaglio?: ReactNode) =>
    showNotification(
      <div className="flex items-center">
        <Lucide icon={esito === "ok" ? "CircleCheck" : "CircleX"} className={esito === "ok" ? "text-success h-6 w-6" : "text-danger h-6 w-6"} />
        <div className="ml-3">
          <div className="font-semibold">{titolo}</div>
          {dettaglio ? <div className="text-xs text-slate-500">{dettaglio}</div> : null}
        </div>
      </div>
    );
}

function useMutazione<A, R>(
  funzione: (argomenti: A) => Promise<R>,
  invalida: readonly (readonly unknown[])[],
  messaggi: { ok: string; errore: string }
) {
  const queryClient = useQueryClient();
  const notifica = useNotificaEsito();
  return useMutation({
    mutationFn: funzione,
    onSuccess: () => {
      invalida.forEach(chiave => queryClient.invalidateQueries({ queryKey: [...chiave] }));
      notifica("ok", messaggi.ok);
    },
    onError: (errore: { message?: string }) => notifica("errore", messaggi.errore, errore?.message),
  });
}

export const useGeneraChiave = () =>
  useMutazione(
    (opzioni: OpzioniNuovaChiave) => dati(ServerCall.post<Esito<ChiaveGenerata>>(`${BASE}/chiavi`, opzioni)),
    [chiaviApiGdo.chiavi],
    { ok: "Chiave generata", errore: "Chiave non generata" }
  );

export const useUsoChiave = (idChiave: string | null) =>
  useQuery({
    queryKey: ["api-gdo", "chiavi", idChiave, "uso"],
    enabled: !!idChiave,
    queryFn: () => dati(ServerCall.get<Esito<UsoChiave>>(`${BASE}/chiavi/${idChiave}/uso`)),
  });

export const useRevocaChiave = () =>
  useMutazione(
    (idChiave: string) => dati(ServerCall.delete<Esito<unknown>>(`${BASE}/chiavi/${idChiave}`)),
    [chiaviApiGdo.chiavi],
    { ok: "Chiave revocata", errore: "Chiave non revocata" }
  );
