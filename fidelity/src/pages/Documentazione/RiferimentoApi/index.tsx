import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import Table from "@/components/Base/Table";
import withSessionCheck from "@/components/SessionChecker";
import { useState } from "react";
import { ServerCall } from "../../../../lib/server_call";
import { useCatalogo } from "../../Api/Query/hooks";
import { EsempioFunzione } from "../../Api/Query/SpiegazioneFunzione";
import { indirizzoDato, righeDeiCampi } from "../../Api/Query/types";
import { DocsCapitolo, DocsGuida } from "../DocsCondivisi";

/** I codici d'errore stabili delle API dei dati: gli stessi di server/core/utils/erroriApi.ts. */
export const CODICI_ERRORE: { codice: string; stato: number; quando: string }[] = [
  { codice: "CHIAVE_MANCANTE", stato: 401, quando: "Manca l'intestazione x-api-key" },
  { codice: "CHIAVE_NON_VALIDA", stato: 401, quando: "La chiave non esiste o è stata revocata" },
  { codice: "CHIAVE_SCADUTA", stato: 401, quando: "La chiave ha superato la sua scadenza" },
  { codice: "DATO_NON_PERMESSO", stato: 403, quando: "La chiave non è abilitata per questo dato" },
  { codice: "IP_NON_AMMESSO", stato: 403, quando: "La chiave non è abilitata per questo indirizzo IP" },
  { codice: "PARAMETRO_SCONOSCIUTO", stato: 400, quando: "Un parametro che il dato non ha" },
  { codice: "PARAMETRO_MANCANTE", stato: 400, quando: "Manca un parametro obbligatorio" },
  { codice: "PARAMETRO_NON_VALIDO", stato: 400, quando: "Valore di tipo sbagliato o fuori dai valori ammessi" },
  { codice: "CAMPO_NON_VALIDO", stato: 400, quando: "Un campo che il dato non ha, o scritto male" },
  { codice: "CURSORE_NON_VALIDO", stato: 400, quando: "Cursore alterato o di un'altra richiesta" },
  { codice: "RICHIESTA_NON_VALIDA", stato: 400, quando: "Ogni altra richiesta non valida" },
  { codice: "DATO_NON_TROVATO", stato: 404, quando: "Il dato non è nel catalogo" },
  { codice: "BUDGET_SUPERATO", stato: 422, quando: "La chiamata composita costa troppo (letture o tempo)" },
  { codice: "LIMITE_RAGGIUNTO", stato: 429, quando: "Troppe richieste al minuto: riprova dopo Retry-After" },
  { codice: "ERRORE_INTERNO", stato: 500, quando: "Errore di Istanta Web Platform: comunica richiesta_id" },
];

function scaricaSchema(schema: unknown): void {
  const blob = new Blob([JSON.stringify(schema, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "fidelity-api-openapi.json";
  a.click();
  URL.revokeObjectURL(url);
}

function RiferimentoApiPage() {
  const { data: catalogo, isLoading, isError } = useCatalogo();
  const [scaricando, setScaricando] = useState(false);

  const scarica = async () => {
    setScaricando(true);
    try {
      const risposta = await ServerCall.get<{ data: unknown }>("/api-gdo/openapi");
      scaricaSchema(risposta.data);
    } finally {
      setScaricando(false);
    }
  };

  return (
    <DocsGuida
      titolo="Riferimento delle API dei dati"
      descrizione="Tutti i dati chiamabili con la chiave della GDO, con parametri, campi ed errori"
      corrente="Riferimento delle API dei dati"
    >
      <DocsCapitolo icona="FileJson" titolo="Schema OpenAPI">
        <p className="mb-3 text-sm text-slate-600">
          Lo schema descrive indirizzi, parametri, campi, dati collegati ed errori. Importalo in uno strumento di documentazione o in un generatore di
          librerie. Chi ha una chiave lo ottiene anche a <span className="font-mono">/api/v1/openapi.json</span> con l&apos;intestazione <span className="font-mono">x-api-key</span>.
        </p>
        <Button variant="outline-secondary" onClick={scarica} loading={scaricando} disabled={scaricando || isError}>
          <Lucide icon="Download" aria-hidden="true" className="mr-2 h-4 w-4" />
          Scarica lo schema
        </Button>
      </DocsCapitolo>

      {isError && (
        <Alert variant="soft-warning" icona="TriangleAlert" titolo="Il catalogo non è disponibile">
          Serve il permesso di gestire le query API per vedere i dati chiamabili.
        </Alert>
      )}
      {isLoading && <p className="text-slate-500">Un momento</p>}
      {!isLoading && !isError && catalogo && catalogo.dati.length === 0 && (
        <Alert variant="soft-info" icona="Info" titolo="Nessun dato chiamabile">
          I dati che una GDO può chiamare con la sua chiave dipendono dall&apos;installazione: questa non ne offre nessuno.
        </Alert>
      )}

      {(catalogo?.dati ?? []).map((d) => (
        <DocsCapitolo key={d.codice} icona="Braces" titolo={d.titolo}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">{d.descrizione}</p>
            <p>
              <code className="rounded-control bg-slate-100 px-2 py-0.5 font-mono text-xs">GET o POST {indirizzoDato(d.codice)}</code>
            </p>
            <div>
              <p className="mb-1 text-sm font-medium text-slate-700">Parametri</p>
              <div className="overflow-x-auto">
                <Table className="text-sm">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Nome</Table.Th>
                      <Table.Th>Tipo</Table.Th>
                      <Table.Th>Obbligatorio</Table.Th>
                      <Table.Th>Descrizione</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {d.parametri.map((p) => (
                      <Table.Tr key={p.nome}>
                        <Table.Td><code className="font-mono text-xs">{p.nome}</code></Table.Td>
                        <Table.Td>{p.tipo}{p.valori ? ` (${p.valori.join(", ")})` : ""}</Table.Td>
                        <Table.Td>{p.obbligatorio ? "Sì" : "No"}</Table.Td>
                        <Table.Td className="text-slate-600">{p.descrizione}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </div>
            </div>
            <div>
              <p className="mb-1 text-sm font-medium text-slate-700">Campi{d.campiLiberi ? " (e quelli dell'installazione)" : ""}</p>
              <div className="overflow-x-auto">
                <Table className="text-sm">
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Campo</Table.Th>
                      <Table.Th>Tipo</Table.Th>
                      <Table.Th>Descrizione</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {righeDeiCampi(d.campi).map((c) => (
                      <Table.Tr key={c.percorso}>
                        <Table.Td><code className="font-mono text-xs">{c.percorso}</code></Table.Td>
                        <Table.Td>{c.tipo}</Table.Td>
                        <Table.Td className="text-slate-600">
                          {c.etichetta}{c.suRichiesta ? " (esce solo se indicato in campi)" : ""}
                          {c.calcolo && <span className="mt-0.5 block text-xs text-slate-500">{c.calcolo}</span>}
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </div>
            </div>
            {(d.collegamenti ?? []).length > 0 && (
              <p className="text-sm text-slate-600">
                Si collega a:{" "}
                {(d.collegamenti ?? [])
                  .map((c) => {
                    // Anche gli altri parametri del modello, come le date dei dati con validità
                    const parametri = [`${c.parametro} = {${c.daCampo}}`, ...Object.entries(c.parametri ?? {}).map(([nome, valore]) => `${nome} = ${valore}`)];
                    return `${c.dato} (${parametri.join(", ")})`;
                  })
                  .join(", ")}
                .
              </p>
            )}
            {d.interfaccia && (
              <p className="text-sm text-slate-600">
                Interfaccia dimostrativa: con <code className="font-mono text-xs">interfaccia=true</code>, nell'indirizzo o nel corpo, la risposta riuscita è una
                pagina HTML da guardare con le stesse righe, autonoma e senza script, al posto del JSON. Senza, la risposta è il JSON di sempre; un errore resta
                sempre in JSON.
              </p>
            )}
          </div>
        </DocsCapitolo>
      ))}

      {(catalogo?.funzioni ?? []).length > 0 && (
        <DocsCapitolo icona="Calculator" titolo="Campi calcolati">
          <div className="space-y-4">
            <ul className="list-inside list-disc space-y-1 text-sm text-slate-600">
              <li>Un campo calcolato aggiunge a ogni riga un campo nuovo, al primo livello, con il nome scritto in <span className="font-mono">come</span>.</li>
              <li>
                Ogni argomento è un campo della riga, anche annidato e anche se non lo restituisci (<span className="font-mono">{"{ \"campo\": \"promozione.valida_dal\" }"}</span>),
                oppure un valore fisso (<span className="font-mono">{"{ \"valore\": \" - \" }"}</span>).
              </li>
              <li>Istanta Web Platform lo calcola a ogni chiamata e non esegue altro codice; quando non si può calcolare, per esempio perché un campo è vuoto o scritto male, vale <span className="font-mono">null</span>.</li>
              <li>Si manda nel corpo di una POST, al più 20 per chiamata, e si può ordinare per il suo nome con <span className="font-mono">ordina_per</span>.</li>
            </ul>
            <pre className="overflow-x-auto rounded-control bg-ardesia-900 p-3 font-mono text-xs text-ardesia-100">{`"calcolati": [
  { "come": "sconto", "funzione": "percentuale_sconto", "argomenti": [{ "campo": "prezzo" }, { "campo": "prezzo_barrato" }] },
  { "come": "nome_e_marca", "funzione": "concat", "argomenti": [{ "campo": "nome" }, { "valore": " " }, { "campo": "marca" }] }
]`}</pre>
            <div className="overflow-x-auto">
              <Table className="text-sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Funzione</Table.Th>
                    <Table.Th>Argomenti</Table.Th>
                    <Table.Th>Risultato</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {(catalogo?.funzioni ?? []).map((f) => (
                    <Table.Tr key={f.nome}>
                      <Table.Td className="align-top">
                        <code className="font-mono text-xs">{f.nome}</code>
                        <span className="block font-medium text-slate-700">{f.titolo}</span>
                        <span className="block text-slate-600">{f.descrizione}</span>
                      </Table.Td>
                      <Table.Td className="align-top text-slate-600">
                        <ol className="list-inside list-decimal space-y-0.5">
                          {f.argomenti.map((a) => (
                            <li key={a.nome}>
                              <span className="font-medium text-slate-700">{a.nome}</span>: {a.aiuto}
                            </li>
                          ))}
                        </ol>
                        <span className="mt-1 block text-xs text-slate-500">
                          {f.maxArgomenti === null
                            ? `Da ${f.minArgomenti} a 10 argomenti.`
                            : f.minArgomenti === f.maxArgomenti
                              ? `${f.minArgomenti === 1 ? "Un argomento" : `${f.minArgomenti} argomenti`}.`
                              : `Da ${f.minArgomenti} a ${f.maxArgomenti} argomenti.`}
                        </span>
                      </Table.Td>
                      <Table.Td className="align-top text-slate-600">
                        <span className="block">{f.risultato} Vale <span className="font-mono">null</span> se {f.nullo}.</span>
                        <span className="mt-1 block text-xs"><EsempioFunzione funzione={f} /></span>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </div>
          </div>
        </DocsCapitolo>
      )}

      <DocsCapitolo icona="OctagonAlert" coloreIcona="text-danger" titolo="Errori">
        <p className="mb-3 text-sm text-slate-600">
          Ogni errore ha il formato <span className="font-mono">{"{ success: false, errore: { codice, messaggio, parametro?, richiesta_id } }"}</span>.
          Comunica <span className="font-mono">richiesta_id</span> (anche nell&apos;intestazione <span className="font-mono">X-Request-Id</span>) se chiedi aiuto.
        </p>
        <div className="overflow-x-auto">
          <Table className="text-sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Codice</Table.Th>
                <Table.Th className="text-right">Stato</Table.Th>
                <Table.Th>Quando</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {CODICI_ERRORE.map((e) => (
                <Table.Tr key={e.codice}>
                  <Table.Td><code className="font-mono text-xs">{e.codice}</code></Table.Td>
                  <Table.Td className="text-right tabular-nums">{e.stato}</Table.Td>
                  <Table.Td className="text-slate-600">{e.quando}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      </DocsCapitolo>
    </DocsGuida>
  );
}

export default withSessionCheck(RiferimentoApiPage);
