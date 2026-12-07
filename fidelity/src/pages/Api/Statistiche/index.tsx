import androidSVG from "@/assets/images/icons/android.svg";
import appleSVG from "@/assets/images/icons/apple.svg";
import consoleSVG from "@/assets/images/icons/console.svg";
import linuxSVG from "@/assets/images/icons/linux.svg";
import unknownSVG from "@/assets/images/icons/unknown.svg";
import windowsSVG from "@/assets/images/icons/windows.svg";
import Button from "@/components/Base/Button";
import Chart from "@/components/Base/Chart";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Pagina from "@/components/Base/Pagina";
import Sezione from "@/components/Base/Sezione";
import Skeleton from "@/components/Base/Skeleton";
import StatCard, { StatCardGrid } from "@/components/Base/StatCard";
import StatusBadge from "@/components/Base/StatusBadge";
import TestoTroncato from "@/components/Base/TestoTroncato";
import EmptyState from "@/components/EmptyState";
import withSessionCheck from "@/components/SessionChecker";
import { useColoriGrafici } from "@/utils/chartTheme";
import { formatNumero } from "@/utils/format";
import clsx from "clsx";
import { useMemo, type ReactNode } from "react";
import ActivityTable from "../../GestioneApi/components/statistics/ActivityTable";
import ExportButton from "../../GestioneApi/components/statistics/ExportButton";
import { useStatistics } from "../../GestioneApi/hooks/useStatistics";
import type { ApiStatistics } from "../../GestioneApi/types";
import { createDailyChartData, createDailyChartOptions, serieVuota } from "../../GestioneApi/utils/chartHelpers";
import { variazioneSettimanale } from "../../GestioneApi/utils/statistiche";

function formatMs(value: number) {
  return `${formatNumero(Math.round(value))} ms`;
}

function formatPercent(value: number) {
  return `${formatNumero(value, 1)}%`;
}

function safeRate(partial: number, total: number) {
  if (total <= 0) return 0;
  return (partial / total) * 100;
}

const ETICHETTE_KPI = ["Richieste", "Tasso di successo", "Errori", "Tempo medio"];

function StatistichePage() {
  const {
    stats,
    statsLoading,
    statsError,
    refetchStats
  } = useStatistics();

  return (
    <Pagina
      titolo="Statistiche API"
      descrizione="Richieste ricevute dalle API esterne di Fidelity: volumi, esiti e tempi di risposta"
      azioni={
        <>
          {stats && stats.attivita_recente && (
            <ExportButton aggregate={stats} details={stats.attivita_recente} />
          )}
          <Button
            variant="outline-secondary"
            onClick={() => { void refetchStats(); }}
            loading={statsLoading}
          >
            {!statsLoading && <Lucide icon="RefreshCw" aria-hidden="true" className="mr-2 h-4 w-4" />}
            Aggiorna
          </Button>
        </>
      }
    >
      {statsLoading ? (
        <LoadingSkeleton />
      ) : statsError ? (
        <PageError
          titolo="Statistiche non caricate"
          motivo="Il server non ha restituito le statistiche delle API"
          onRiprova={() => { void refetchStats(); }}
        />
      ) : stats ? (
        <StatsContent stats={stats} />
      ) : (
        <Sezione>
          <EmptyState
            compatta
            icon="Database"
            title="Nessuna richiesta registrata"
            description="Le statistiche compaiono dalla prima chiamata alle API esterne"
          />
        </Sezione>
      )}
    </Pagina>
  );
}

function LoadingSkeleton() {
  return (
    <>
      <StatCardGrid>
        {ETICHETTE_KPI.map((etichetta) => (
          <StatCard key={etichetta} etichetta={etichetta} valore={null} densita="compatta" loading />
        ))}
      </StatCardGrid>
      <Sezione as="div">
        <Skeleton className="mb-4 h-4 w-1/4" />
        <Skeleton className="h-72" />
      </Sezione>
      <div className="grid grid-cols-12 gap-6">
        <Sezione as="div" className="col-span-12 xl:col-span-7">
          <Skeleton className="mb-4 h-4 w-1/3" />
          <Skeleton className="h-40" />
        </Sezione>
        <Sezione as="div" className="col-span-12 xl:col-span-5">
          <Skeleton className="mb-4 h-4 w-1/3" />
          <Skeleton className="h-40" />
        </Sezione>
      </div>
    </>
  );
}

function StatsContent({ stats }: { stats: ApiStatistics }) {
  const giorni = useMemo(() => stats.richieste_per_giorno ?? [], [stats.richieste_per_giorno]);
  const colori = useColoriGrafici();
  const datiGrafico = useMemo(() => createDailyChartData(giorni, colori), [giorni, colori]);
  const opzioniGrafico = useMemo(() => createDailyChartOptions(colori), [colori]);
  const successRate = safeRate(stats.richieste_riuscite, stats.totale_richieste);
  const failureRate = safeRate(stats.richieste_fallite, stats.totale_richieste);
  const variazione = variazioneSettimanale(stats);
  const { ultimo_giorno, ultima_settimana, ultimo_mese } = stats.statistiche_temporali;
  const endpoint = stats.endpoint_piu_utilizzati ?? [];
  const sistemi = [...(stats.dispositivi?.sistemi_operativi ?? [])].sort((a, b) => b.totale_richieste - a.totale_richieste);
  const totaleSistemi = sistemi.reduce((somma, os) => somma + os.totale_richieste, 0);

  return (
    <>
      <StatCardGrid>
        <StatCard
          densita="compatta"
          etichetta="Richieste"
          valore={formatNumero(stats.totale_richieste)}
          variazione={variazione}
          sottotitolo={variazione ? undefined : `${formatNumero(ultima_settimana.richieste_totali)} negli ultimi 7 giorni`}
        />
        <StatCard
          densita="compatta"
          etichetta="Tasso di successo"
          valore={formatPercent(successRate)}
          sottotitolo={`${formatNumero(stats.richieste_riuscite)} su ${formatNumero(stats.totale_richieste)} riuscite`}
        />
        <StatCard
          densita="compatta"
          etichetta="Errori"
          valore={formatNumero(stats.richieste_fallite)}
          tono="danger"
          evidenzia={stats.richieste_fallite > 0}
          sottotitolo={`${formatPercent(failureRate)} delle richieste`}
        />
        <StatCard
          densita="compatta"
          etichetta="Tempo medio"
          valore={formatMs(stats.tempo_medio_risposta_ms)}
          sottotitolo="Dalla richiesta alla risposta"
        />
      </StatCardGrid>

      <Sezione
        titolo="Richieste giorno per giorno"
        descrizione="Ultimi 30 giorni, oggi compreso"
        azioni={
          <div className="flex items-center gap-4 text-xs text-slate-500">
            <VoceLegenda classe="bg-theme-1/80">Riuscite</VoceLegenda>
            <VoceLegenda classe="bg-danger/75">Con errore</VoceLegenda>
          </div>
        }
      >
        <dl className={clsx("flex flex-wrap gap-x-8 gap-y-2", giorni.length > 0 && "mb-5")}>
          <Periodo etichetta="Oggi" valore={ultimo_giorno.richieste_totali} errori={ultimo_giorno.richieste_fallite} />
          <Periodo etichetta="Ultimi 7 giorni" valore={ultima_settimana.richieste_totali} errori={ultima_settimana.richieste_fallite} />
          <Periodo etichetta="Ultimi 30 giorni" valore={ultimo_mese.richieste_totali} errori={ultimo_mese.richieste_fallite} />
        </dl>
        {/* Un server senza la serie giornaliera mostra solo i totali dei periodi */}
        {giorni.length === 0 ? null : serieVuota(giorni) ? (
          <EmptyState
            compatta
            icon="ChartColumn"
            title="Nessuna richiesta negli ultimi 30 giorni"
            description="Le barre compaiono dal giorno della prima chiamata"
          />
        ) : (
          <div className="relative h-72">
            <Chart
              type="bar"
              data={datiGrafico}
              options={opzioniGrafico}
              width="auto"
              height="auto"
              className="h-full w-full"
              aria-label="Richieste per giorno negli ultimi 30 giorni, riuscite e con errore"
            />
          </div>
        )}
      </Sezione>

      <div className="grid grid-cols-12 gap-6">
        <Sezione
          className="col-span-12 xl:col-span-7"
          titolo="Endpoint più usati"
          descrizione="Quota sul totale delle richieste e tempo medio"
        >
          {endpoint.length > 0 ? (
            <ol className="flex flex-col gap-4">
              {endpoint.map((voce) => (
                <RigaClassifica
                  key={voce.endpoint}
                  nome={<TestoTroncato testo={voce.endpoint} className="font-mono text-xs text-slate-700" />}
                  richieste={voce.richieste}
                  totale={stats.totale_richieste}
                  dettaglio={formatMs(voce.tempo_medio_ms)}
                />
              ))}
            </ol>
          ) : (
            <EmptyState compatta icon="Route" title="Nessun endpoint chiamato" description="La classifica compare dalla prima chiamata alle API" />
          )}
        </Sezione>
        <Sezione
          className="col-span-12 xl:col-span-5"
          titolo="Sistemi operativi"
          descrizione="Riconosciuti dallo user agent di chi chiama"
        >
          {sistemi.length > 0 ? (
            <ol className="flex flex-col gap-4">
              {sistemi.map((os) => {
                const riuscite = safeRate(os.richieste_riuscite, os.totale_richieste);
                return (
                  <RigaClassifica
                    key={os.os}
                    nome={
                      <span className="flex min-w-0 items-center gap-2">
                        <img src={iconaSistema(os.os)} alt="" className="h-4 w-4 flex-none object-contain" />
                        <TestoTroncato testo={os.os} className="text-sm text-slate-700" />
                      </span>
                    }
                    richieste={os.totale_richieste}
                    totale={totaleSistemi}
                    dettaglio={
                      <span className={clsx(riuscite < 95 && "text-danger")}>
                        {formatPercent(riuscite)} riuscite
                      </span>
                    }
                  />
                );
              })}
            </ol>
          ) : (
            <EmptyState
              compatta
              icon="MonitorSmartphone"
              title="Nessun sistema operativo riconosciuto"
              description="Le richieste registrate non hanno uno user agent riconoscibile"
            />
          )}
        </Sezione>
      </div>

      <AttivitaRecente attivita={stats.attivita_recente ?? []} />
    </>
  );
}

function VoceLegenda({ classe, children }: { classe: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={clsx("h-2.5 w-2.5 rounded-sm", classe)} />
      {children}
    </span>
  );
}

function Periodo({ etichetta, valore, errori }: { etichetta: string; valore: number; errori: number }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{etichetta}</dt>
      <dd className="mt-0.5 flex items-baseline gap-2">
        <span className="text-lg font-medium tabular-nums text-slate-800">{formatNumero(valore)}</span>
        {errori > 0 && (
          <span className="text-xs tabular-nums text-danger">
            {formatNumero(errori)} {errori === 1 ? "errore" : "errori"}
          </span>
        )}
      </dd>
    </div>
  );
}

interface RigaClassificaProps {
  nome: ReactNode;
  richieste: number;
  totale: number;
  dettaglio: ReactNode;
}

/** Riga di una classifica: nome, richieste e quota sul totale con una barra sottile. */
function RigaClassifica({ nome, richieste, totale, dettaglio }: RigaClassificaProps) {
  const quota = safeRate(richieste, totale);
  return (
    <li>
      <div className="flex items-baseline justify-between gap-4">
        <div className="min-w-0 flex-1">{nome}</div>
        <div className="flex flex-none items-baseline gap-3 text-xs tabular-nums text-slate-500">
          <span>{dettaglio}</span>
          <span className="w-16 text-right text-sm font-medium text-slate-800">{formatNumero(richieste)}</span>
        </div>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-theme-1/70" style={{ width: `${Math.min(quota, 100)}%` }} />
      </div>
    </li>
  );
}

function AttivitaRecente({ attivita }: { attivita: ApiStatistics["attivita_recente"] }) {
  const conErrore = attivita.filter((a) => a.codice_risposta >= 400).length;
  return (
    <Sezione
      senzaPadding
      titolo="Attività recente"
      descrizione={
        attivita.length === 1 ? "L'ultima richiesta ricevuta" : `Le ultime ${formatNumero(attivita.length)} richieste ricevute`
      }
      azioni={
        conErrore > 0 ? (
          <StatusBadge tono="danger" etichetta={`${formatNumero(conErrore)} con errore`} />
        ) : undefined
      }
    >
      <ActivityTable activities={attivita} />
    </Sezione>
  );
}

function iconaSistema(label: string) {
  const n = label.toLowerCase();
  if (n.includes("windows")) return windowsSVG;
  if (n.includes("linux")) return linuxSVG;
  if (n.includes("android")) return androidSVG;
  if (n.includes("console")) return consoleSVG;
  if (n.includes("mac") || n.includes("ios") || n.includes("apple")) return appleSVG;
  return unknownSVG;
}

export default withSessionCheck(StatistichePage);
