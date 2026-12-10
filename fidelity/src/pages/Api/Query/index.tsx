import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { FormCheck, FormField, FormHelp, FormInput, FormLabel, FormSelect } from "@/components/Base/Form";
import { Dialog } from "@/components/Base/Headless";
import Lucide from "@/components/Base/Lucide";
import Pagina from "@/components/Base/Pagina";
import Sezione from "@/components/Base/Sezione";
import Spinner from "@/components/Base/Spinner";
import StatusBadge from "@/components/Base/StatusBadge";
import Table from "@/components/Base/Table";
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import withSessionCheck from "@/components/SessionChecker";
import { formatDataOraEstesa } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useCatalogo, useChiavi, useGeneraChiave, useRevocaChiave, useUsoChiave } from "./hooks";
import { indirizzoDato, SCADENZE_CHIAVE_GIORNI, type ChiaveGdo, type ChiaveGenerata, type DatoCatalogo, type OpzioniNuovaChiave } from "./types";

function ChiaveGenerataDialog({ chiave, onClose }: { chiave: ChiaveGenerata | null; onClose: () => void }) {
  const [copiata, setCopiata] = useState(false);
  const copia = async () => {
    if (!chiave) return;
    await navigator.clipboard.writeText(chiave.chiave);
    setCopiata(true);
    setTimeout(() => setCopiata(false), 2000);
  };
  return (
    <Dialog open={!!chiave} onClose={onClose} size="md" centered>
      <Dialog.Panel>
        <Dialog.Title>Chiave generata</Dialog.Title>
        <div className="space-y-4 p-5">
          <pre className="overflow-x-auto rounded-control bg-ardesia-900 p-4 text-ardesia-100">
            <code className="font-mono text-sm">{chiave?.chiave}</code>
          </pre>
          <Alert variant="soft-warning" icona="TriangleAlert" titolo="Copiala ora">
            Per sicurezza la chiave non sarà più mostrata. Se la perdi, genera una nuova chiave e revoca questa.
          </Alert>
        </div>
        <Dialog.Footer>
          <Button variant="outline-secondary" onClick={copia}>
            <Lucide icon={copiata ? "Check" : "Copy"} aria-hidden="true" className="mr-2 h-4 w-4" />
            {copiata ? "Copiata" : "Copia"}
          </Button>
          <Button variant="primary" onClick={onClose}>
            Fatto
          </Button>
        </Dialog.Footer>
      </Dialog.Panel>
    </Dialog>
  );
}

function SezioneDati() {
  const { data: catalogo, isLoading } = useCatalogo();
  const [copiato, setCopiato] = useState<string | null>(null);
  const dati = catalogo?.dati ?? [];

  return (
    <Sezione
      icona="Braces"
      titolo="Dati"
      descrizione="I dati di Istanta Web Platform che la GDO può chiamare con la sua chiave. Chi chiama sceglie parametri, campi e calcoli nella richiesta: qui la costruisci e la provi."
      senzaPadding
    >
      <Table className="text-sm" hover>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Dato</Table.Th>
            <Table.Th>Indirizzo</Table.Th>
            <Table.Th className="text-right">Parametri</Table.Th>
            <Table.Th className="text-right">Campi</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {dati.length === 0 ? (
            <Table.Tr>
              <Table.Td colSpan={5} className="p-0">
                {isLoading ? (
                  <div className="flex justify-center py-8">
                    <Spinner mostraEtichetta etichetta="Caricamento dei dati..." />
                  </div>
                ) : (
                  <EmptyState compatta icon="Braces" title="Nessun dato" description="Il catalogo non ha dati da mostrare." />
                )}
              </Table.Td>
            </Table.Tr>
          ) : (
            dati.map((d) => (
              <Table.Tr key={d.codice}>
                <Table.Td>
                  <Link to={`/gestione-api/query/${d.codice}`} className="font-medium text-slate-800 hover:text-theme-1">
                    {d.titolo}
                  </Link>
                  <p className="max-w-md text-xs text-slate-500">{d.descrizione}</p>
                </Table.Td>
                <Table.Td>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    className="font-mono font-normal"
                    title="Copia l'indirizzo"
                    onClick={async () => {
                      await navigator.clipboard.writeText(`${window.location.origin}${indirizzoDato(d.codice)}`);
                      setCopiato(d.codice);
                      setTimeout(() => setCopiato(null), 1500);
                    }}
                  >
                    {copiato === d.codice ? "Copiato" : indirizzoDato(d.codice)}
                  </Button>
                </Table.Td>
                <Table.Td className="text-right tabular-nums">{d.parametri.length}</Table.Td>
                <Table.Td className="text-right tabular-nums">{d.campi.length}{d.campiLiberi ? "+" : ""}</Table.Td>
                <Table.Td className="text-right">
                  <Link to={`/gestione-api/query/${d.codice}`}>
                    <Button variant="outline-secondary" size="sm">Costruisci chiamata</Button>
                  </Link>
                </Table.Td>
              </Table.Tr>
            ))
          )}
        </Table.Tbody>
      </Table>
    </Sezione>
  );
}

function UsoChiaveDialog({ chiave, onClose }: { chiave: ChiaveGdo | null; onClose: () => void }) {
  const { data: uso, isLoading } = useUsoChiave(chiave?.id_chiave ?? null);
  const cella = (etichetta: string, valore: string) => (
    <div className="rounded-control border border-slate-200 p-3">
      <p className="text-xs text-slate-500">{etichetta}</p>
      <p className="text-lg font-medium tabular-nums text-slate-800">{valore}</p>
    </div>
  );
  return (
    <Dialog open={!!chiave} onClose={onClose} size="lg" centered>
      <Dialog.Panel>
        <Dialog.Title>Uso della chiave {chiave?.etichetta}</Dialog.Title>
        <div className="space-y-4 p-5">
          {isLoading || !uso ? (
            <Spinner mostraEtichetta etichetta="Caricamento dell'uso della chiave..." />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                {cella("Ultime 24 ore", String(uso.ultime_24h))}
                {cella("Ultimi 7 giorni", String(uso.ultimi_7g))}
                {cella("Errori", `${uso.percentuale_errori}%`)}
                {cella("Tempo mediano", uso.mediana_ms === null ? "-" : `${uso.mediana_ms} ms`)}
                {cella("95° percentile", uso.p95_ms === null ? "-" : `${uso.p95_ms} ms`)}
                {cella("Respinte dal limite", String(uso.limitate))}
              </div>
              <div>
                <p className="mb-1 text-sm font-medium text-slate-700">Dati più chiamati</p>
                {uso.dati_piu_chiamati.length === 0 ? (
                  <EmptyState compatta icon="Activity" title="Nessuna chiamata" description="Nessuna chiamata negli ultimi 7 giorni." />
                ) : (
                  <ul className="divide-y divide-slate-200/60 rounded-card border border-slate-200">
                    {uso.dati_piu_chiamati.map((d) => (
                      <li key={d.dato} className="flex items-center justify-between px-3 py-2 text-sm">
                        <code className="font-mono text-xs">{d.dato}</code>
                        <span className="tabular-nums">{d.richieste}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
        <Dialog.Footer>
          <Button variant="primary" onClick={onClose}>Chiudi</Button>
        </Dialog.Footer>
      </Dialog.Panel>
    </Dialog>
  );
}

const OPZIONI_VUOTE: OpzioniNuovaChiave = { etichetta: "", scadenza_giorni: 365, dati_ammessi: [], ip_ammessi: [], prova: false };

function NuovaChiaveDialog({ aperta, dati, onClose, onCreata }: { aperta: boolean; dati: DatoCatalogo[]; onClose: () => void; onCreata: (c: ChiaveGenerata) => void }) {
  const genera = useGeneraChiave();
  const [o, setO] = useState<OpzioniNuovaChiave>(OPZIONI_VUOTE);
  const [ip, setIp] = useState("");
  const [limite, setLimite] = useState("");
  const chiudi = () => {
    setO(OPZIONI_VUOTE);
    setIp("");
    setLimite("");
    onClose();
  };
  const conferma = async () => {
    const ipAmmessi = ip.split(/[\s,]+/).map((v) => v.trim()).filter(Boolean);
    const creata = await genera.mutateAsync({ ...o, ip_ammessi: ipAmmessi, ...(limite.trim() ? { limite_minuto: Number(limite) } : {}) });
    chiudi();
    onCreata(creata);
  };
  return (
    <Dialog open={aperta} onClose={chiudi} size="lg" centered>
      <Dialog.Panel>
        <Dialog.Title>Nuova chiave</Dialog.Title>
        <div className="space-y-4 p-5">
          <FormField etichetta="Nome">
            <FormInput id="nuova-etichetta" value={o.etichetta} maxLength={120} placeholder="Sito web, gestionale..." onChange={(e) => setO({ ...o, etichetta: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField etichetta="Scade tra">
              <FormSelect id="nuova-scadenza" value={o.scadenza_giorni} onChange={(e) => setO({ ...o, scadenza_giorni: Number(e.target.value) })}>
                {SCADENZE_CHIAVE_GIORNI.map((g) => <option key={g} value={g}>{g} giorni</option>)}
              </FormSelect>
            </FormField>
            <FormField etichetta="Richieste al minuto" aiuto="Vuoto: il limite di partenza.">
              <FormInput id="nuova-limite" type="number" min={1} max={6000} value={limite} placeholder="120" className="tabular-nums" onChange={(e) => setLimite(e.target.value)} />
            </FormField>
          </div>
          <div>
            <FormLabel>Dati che può leggere</FormLabel>
            <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto md:grid-cols-2">
              {dati.map((d) => (
                <FormCheck key={d.codice} className="rounded-control border border-slate-200 p-2 hover:bg-slate-50">
                  <FormCheck.Input
                    id={`dato-ammesso-${d.codice}`}
                    type="checkbox"
                    checked={o.dati_ammessi.includes(d.codice)}
                    onChange={() => setO({ ...o, dati_ammessi: o.dati_ammessi.includes(d.codice) ? o.dati_ammessi.filter((x) => x !== d.codice) : [...o.dati_ammessi, d.codice] })}
                    className="mr-2"
                  />
                  <FormCheck.Label htmlFor={`dato-ammesso-${d.codice}`}>{d.titolo}</FormCheck.Label>
                </FormCheck>
              ))}
            </div>
            <FormHelp>Nessuno scelto: la chiave legge tutti i dati.</FormHelp>
          </div>
          <FormField etichetta="Indirizzi IP ammessi" aiuto="Vuoto: da qualsiasi indirizzo.">
            <FormInput id="nuova-ip" value={ip} placeholder="203.0.113.10, 203.0.113.11" className="font-mono text-sm" onChange={(e) => setIp(e.target.value)} />
          </FormField>
          <FormCheck>
            <FormCheck.Input id="nuova-prova" type="checkbox" checked={o.prova} onChange={(e) => setO({ ...o, prova: e.target.checked })} className="mr-2" />
            <FormCheck.Label htmlFor="nuova-prova">Chiave di prova: risponde con dati d&apos;esempio, mai con dati veri</FormCheck.Label>
          </FormCheck>
        </div>
        <Dialog.Footer>
          <Button variant="outline-secondary" onClick={chiudi} disabled={genera.isPending}>Annulla</Button>
          <Button variant="primary" onClick={conferma} loading={genera.isPending} disabled={genera.isPending}>Genera chiave</Button>
        </Dialog.Footer>
      </Dialog.Panel>
    </Dialog>
  );
}

function SezioneChiavi() {
  const { data: chiavi = [] } = useChiavi();
  const { data: catalogo } = useCatalogo();
  const revoca = useRevocaChiave();
  const [creazione, setCreazione] = useState(false);
  const [nuova, setNuova] = useState<ChiaveGenerata | null>(null);
  const [daRevocare, setDaRevocare] = useState<string | null>(null);
  const [inUso, setInUso] = useState<ChiaveGdo | null>(null);

  return (
    <Sezione
      icona="Key"
      titolo="Chiavi"
      descrizione="Ogni chiave ha la sua scadenza e può avere limiti. A riposo resta solo la sua impronta: si vede una volta sola, alla creazione."
      senzaPadding
      azioni={
        <Button variant="primary" size="sm" onClick={() => setCreazione(true)}>
          <Lucide icon="Plus" aria-hidden="true" className="mr-2 h-4 w-4" />
          Nuova chiave
        </Button>
      }
    >
      <ChiaveGenerataDialog chiave={nuova} onClose={() => setNuova(null)} />
      <NuovaChiaveDialog aperta={creazione} dati={catalogo?.dati ?? []} onClose={() => setCreazione(false)} onCreata={setNuova} />
      <UsoChiaveDialog chiave={inUso} onClose={() => setInUso(null)} />
      <ConfirmDialog
        open={!!daRevocare}
        title="Revocare la chiave?"
        description="Le chiamate che usano questa chiave smettono di funzionare subito."
        confirmLabel="Revoca chiave"
        loading={revoca.isPending}
        onClose={() => setDaRevocare(null)}
        onConfirm={async () => {
          if (daRevocare) await revoca.mutateAsync(daRevocare);
          setDaRevocare(null);
        }}
      />
      <Table className="text-sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Nome</Table.Th>
            <Table.Th>Inizia con</Table.Th>
            <Table.Th>Scade</Table.Th>
            <Table.Th>Limiti</Table.Th>
            <Table.Th>Ultimo uso</Table.Th>
            <Table.Th>Stato</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {chiavi.length === 0 ? (
            <Table.Tr>
              <Table.Td colSpan={7} className="p-0">
                <EmptyState compatta icon="Key" title="Nessuna chiave" description="Genera una chiave per far partire le chiamate." />
              </Table.Td>
            </Table.Tr>
          ) : (
            chiavi.map((chiave) => {
              const stato = chiave.revocata_il
                ? { tono: "neutral" as const, etichetta: "Revocata" }
                : chiave.scaduta
                  ? { tono: "warning" as const, etichetta: "Scaduta" }
                  : chiave.in_scadenza
                    ? { tono: "warning" as const, etichetta: "In scadenza" }
                    : { tono: "success" as const, etichetta: "Attiva" };
              const limiti = [
                chiave.dati_ammessi.length > 0 ? `${chiave.dati_ammessi.length} dati` : "Tutti i dati",
                chiave.ip_ammessi.length > 0 ? `${chiave.ip_ammessi.length} IP` : null,
                `${chiave.limite_minuto ?? 120}/min`,
              ].filter(Boolean).join(", ");
              return (
                <Table.Tr key={chiave.id_chiave}>
                  <Table.Td className="font-medium">
                    {chiave.etichetta}
                    {chiave.prova && <span className="ml-2"><StatusBadge tono="info" etichetta="Prova" /></span>}
                  </Table.Td>
                  <Table.Td>
                    <code className="font-mono text-xs text-slate-600">{chiave.prefisso}...</code>
                  </Table.Td>
                  <Table.Td className="whitespace-nowrap tabular-nums text-slate-600">{formatDataOraEstesa(chiave.scade_il)}</Table.Td>
                  <Table.Td className="text-slate-600">{limiti}</Table.Td>
                  <Table.Td className="whitespace-nowrap tabular-nums text-slate-600">{chiave.ultimo_uso ? formatDataOraEstesa(chiave.ultimo_uso) : "Mai usata"}</Table.Td>
                  <Table.Td>
                    <StatusBadge {...stato} />
                  </Table.Td>
                  <Table.Td className="whitespace-nowrap text-right">
                    <Button variant="outline-secondary" size="sm" onClick={() => setInUso(chiave)}>
                      Uso
                    </Button>
                    {!chiave.revocata_il && (
                      <Button variant="outline-danger" size="sm" className="ml-2" onClick={() => setDaRevocare(chiave.id_chiave)}>
                        Revoca
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              );
            })
          )}
        </Table.Tbody>
      </Table>
    </Sezione>
  );
}

function DatiApiPage() {
  return (
    <Pagina titolo="Dati API" descrizione="I dati della GDO leggibili dalle API: costruisci le chiamate e genera la chiave per farle.">
      <SezioneDati />
      <SezioneChiavi />
    </Pagina>
  );
}

export default withSessionCheck(DatiApiPage);
