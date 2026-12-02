import StatusBadge from "@/components/Base/StatusBadge";
import Table from "@/components/Base/Table";
import TestoTroncato from "@/components/Base/TestoTroncato";
import type { TonoStato } from "@/constants/stati";
import EmptyState from "@/components/EmptyState";
import { formatNumero, VALORE_ASSENTE } from "@/utils/format";
import type { ApiStatistics } from "../../types";
import { descriviChiamante } from "../../utils/statistiche";

interface ActivityTableProps {
  activities: ApiStatistics['attivita_recente'];
}

const NUMERO_COLONNE = 6;

// Tono del codice HTTP: 2xx riuscita, 4xx errore del client, 5xx errore del server
const tonoStatus = (code: number): TonoStato => {
  if (code >= 200 && code < 300) return "success";
  if (code >= 400 && code < 500) return "warning";
  if (code >= 500) return "danger";
  return "neutral";
};

function ActivityTable({ activities }: ActivityTableProps) {
  return (
    <div className="overflow-x-auto">
      <Table className="text-sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Data e ora</Table.Th>
            <Table.Th>Metodo</Table.Th>
            <Table.Th>Endpoint</Table.Th>
            <Table.Th>Esito</Table.Th>
            <Table.Th className="text-right">Tempo</Table.Th>
            <Table.Th>Chiamante</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {!activities || activities.length === 0 ? (
            <Table.Tr>
              <Table.Td colSpan={NUMERO_COLONNE} className="p-0">
                <EmptyState
                  compatta
                  icon="Activity"
                  title="Nessuna richiesta recente"
                  description="Le ultime richieste ricevute compaiono qui"
                />
              </Table.Td>
            </Table.Tr>
          ) : (
            activities.map((activity, index) => {
              const chiamante = descriviChiamante(activity.ruolo_utente);
              return (
                <Table.Tr key={index}>
                  <Table.Td className="whitespace-nowrap">
                    {/* Data e ora arrivano già formattate dal servizio */}
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {activity.data} {activity.orario}
                    </span>
                  </Table.Td>
                  <Table.Td className="whitespace-nowrap font-mono text-xs text-slate-500">
                    {activity.metodo.toUpperCase()}
                  </Table.Td>
                  <Table.Td className="max-w-72">
                    <TestoTroncato testo={activity.endpoint} className="font-mono text-xs text-slate-700" />
                  </Table.Td>
                  <Table.Td className="whitespace-nowrap">
                    <StatusBadge tono={tonoStatus(activity.codice_risposta)} etichetta={String(activity.codice_risposta)} />
                  </Table.Td>
                  <Table.Td className="whitespace-nowrap text-right font-mono text-xs tabular-nums text-slate-700">
                    {formatNumero(activity.tempo_risposta_ms)} ms
                  </Table.Td>
                  <Table.Td className="whitespace-nowrap text-xs text-slate-500">
                    {chiamante ? (
                      <span title={chiamante.completo}>
                        {chiamante.tipo}
                        {chiamante.codice && <span className="ml-1.5 font-mono text-slate-400">{chiamante.codice}</span>}
                      </span>
                    ) : (
                      <span className="text-slate-400">{VALORE_ASSENTE}</span>
                    )}
                  </Table.Td>
                </Table.Tr>
              );
            })
          )}
        </Table.Tbody>
      </Table>
    </div>
  );
}

export default ActivityTable;
