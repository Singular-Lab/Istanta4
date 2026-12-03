import Alert from "@/components/Base/Alert";
import Badge from "@/components/Base/Badge";
import { FormHelp, FormInput, FormLabel } from "@/components/Base/Form";
import { Disclosure, Tab } from "@/components/Base/Headless";
import Lucide from "@/components/Base/Lucide";
import Table from "@/components/Base/Table";
import TryItPanel from "@/components/TryItPanel";
import { useFetchFieldOptions, useFetchTipiExport } from "@/query/query";
import { useMemo, useState } from "react";
import { useLoaderData } from "react-router-dom";
import { ServerCall } from "../../../../lib/server_call";
import { CodeBlock, DocsCapitolo, DocsCard, DocsGuida } from "../DocsCondivisi";
import EsempiChiamata from "../../Api/Query/EsempiChiamata";
import type { RichiestaEsempio } from "../../Api/Query/esempiChiamata";

const ESEMPIO_GET: RichiestaEsempio = { metodo: "GET", indirizzo: "/api/v1/q/volantini?valida_dal=oggi&valida_al=oggi&campi=codice%2Cpromozione&pagina=1", json: null };
const ESEMPIO_COMPOSITO: RichiestaEsempio = {
  metodo: "POST",
  indirizzo: "/api/v1/q/volantini",
  json: JSON.stringify(
    {
      parametri: { valida_dal: "oggi", valida_al: "oggi" },
      campi: ["id", "codice"],
      righe_per_pagina: 20,
      incorpora: [{ dato: "prodotti_volantino", come: "prodotti", parametri: { id_volantino: "{id}" }, campi: ["nome", "prezzo", "sconto_percentuale", "pagina"] }],
    },
    null,
    2
  ),
};
const ESEMPIO_POST: RichiestaEsempio = {
  metodo: "POST",
  indirizzo: "/api/v1/q/prodotti_volantino",
  json: JSON.stringify(
    {
      parametri: { id_volantino: "<id volantino>" },
      campi: ["nome", "marca", "prezzo", { campo: "reparto.nome", come: "reparto" }],
      calcolati: [{ come: "prezzo_testo", funzione: "concat", argomenti: [{ campo: "prezzo" }, { valore: " €" }] }],
      ordina_per: "prezzo",
      ordine: "desc",
      righe_per_pagina: 50,
    },
    null,
    2
  ),
};

interface CodeExample {
  language: string;
  label: string;
  code: string;
}

interface ApiEndpoint {
  method: string;
  path: string;
  description: string;
  auth: string;
  parameters?: {
    name: string;
    type: string;
    required: boolean;
    description: string;
  }[];
  response: {
    success: any;
    error?: any;
  };
  examples: CodeExample[];
}

interface LoaderData {
  template: Array<{ guidId: string; titolo: string; quantitaKit: number; formatoTemplate: string; codiceFormato: string }>;
}

function DocumentazioneApiPage() {
  const { template } = useLoaderData<LoaderData>();
  // Il server non restituisce più la chiave salvata: per "Prova questo endpoint"
  // la si incolla qui, e resta solo nello stato della pagina.
  const [chiaveProva, setChiaveProva] = useState("");

  const { data: tipiExportData } = useFetchTipiExport();
  const { data: fieldOptions } = useFetchFieldOptions();
  const normalizedFieldOptions = useMemo(
    () => fieldOptions?.map(({ expected_output }) => expected_output) ?? [],
    [fieldOptions]
  );

  const getEndpointType = (path: string): "refs" | "files" | "promo" | "status" => {
    if (path.includes('/refs')) return 'refs';
    if (path.includes('/files')) return 'files';
    if (path.includes('/promo')) return 'promo';
    return 'status';
  };

  const apiEndpoints: ApiEndpoint[] = useMemo(() => [
    {
      method: "POST",
      path: "/external/refs",
      description: "Recupera le referenze dei prodotti basate sui template kit e filtri applicati",
      auth: "API Key (x-api-key header)",
      parameters: [
        {
          name: "template_id",
          type: "string[]",
          required: true,
          description: "Array di ID dei template kit da utilizzare per la ricerca"
        },
        {
          name: "filters",
          type: "FilterCondition[][]",
          required: false,
          description: "Array di gruppi di filtri da applicare alle referenze"
        }
      ],
      response: {
        success: {
          success: true,
          data: {
            conteggio: 150,
            risposta: [
              {
                id_promo: "PROMO_001",
                nome_promo: "Promozione Estate 2024",
                validita_dal: "2024-06-01T00:00:00.000Z",
                validita_al: "2024-08-31T23:59:59.000Z",
                kit: [
                  {
                    id_kit: "KIT_001",
                    id_template: "TEMPLATE_001",
                    id_promo: "PROMO_001",
                    referenze: [
                      {
                        _id: "ref_001",
                        id: "REF_001",
                        compiledFields: { nome: "Prodotto Test", prezzo: 29.99 },
                        foto: ["https://example.com/foto1.jpg"],
                        meccanica: "Sconto 20%",
                        codiceBox: "BOX_001"
                      }
                    ]
                  }
                ]
              }
            ],
            timestamp: "2024-01-15T10:30:00.000Z"
          }
        }
      },
      examples: [
        {
          language: "javascript",
          label: "JavaScript (Fetch)",
          code: `const response = await fetch('${ServerCall.getUrl()}/external/refs', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': 'LA_TUA_API_KEY'
  },
  body: JSON.stringify({
    template_id: ['template_001', 'template_002'],
    filters: [
      [
        { field: 'categoria', operator: 'equals', value: 'elettronica' },
        { field: 'prezzo', operator: 'greater_than', value: '50' }
      ]
    ]
  })
});

const data = await response.json();
console.log(data);`
        },
        {
          language: "python",
          label: "Python (Requests)",
          code: `import requests

url = "${ServerCall.getUrl()}/external/refs"
headers = {
    "Content-Type": "application/json",
    "x-api-key": "LA_TUA_API_KEY"
}
payload = {
    "template_id": ["template_001", "template_002"],
    "filters": [
        [
            {"field": "categoria", "operator": "equals", "value": "elettronica"},
            {"field": "prezzo", "operator": "greater_than", "value": "50"}
        ]
    ]
}

response = requests.post(url, json=payload, headers=headers)
data = response.json()
print(data)`
        },
        {
          language: "curl",
          label: "cURL",
          code: `curl -X POST "${ServerCall.getUrl()}/external/refs" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: LA_TUA_API_KEY" \\
  -d '{
    "template_id": ["template_001", "template_002"],
    "filters": [
      [
        {"field": "categoria", "operator": "equals", "value": "elettronica"},
        {"field": "prezzo", "operator": "greater_than", "value": "50"}
      ]
    ]
  }'`
        }
      ]
    },
    {
      method: "GET",
      path: "/external/promo",
      description: "Recupera tutte le promozioni attualmente valide",
      auth: "API Key (x-api-key header)",
      response: {
        success: {
          success: true,
          data: [
            {
              id: "PROMO_001",
              nome: "Promozione Estate 2024",
              validita_dal: "2024-06-01T00:00:00.000Z",
              validita_al: "2024-08-31T23:59:59.000Z",
              is_active: true,
              is_expired: false
            }
          ]
        }
      },
      examples: [
        {
          language: "javascript",
          label: "JavaScript (Fetch)",
          code: `const response = await fetch('${ServerCall.getUrl()}/external/promo', {
  method: 'GET',
  headers: {
    'x-api-key': 'LA_TUA_API_KEY'
  }
});

const data = await response.json();
console.log(data);`
        },
        {
          language: "curl",
          label: "cURL",
          code: `curl -X GET "${ServerCall.getUrl()}/external/promo" \\
  -H "x-api-key: LA_TUA_API_KEY"`
        }
      ]
    },
    {
      method: "POST",
      path: "/external/files",
      description: "Recupera i file dal database con filtri avanzati sui metadati",
      auth: "Ephemeral Token (automatico)",
      parameters: [
        {
          name: "tipo_export",
          type: "string[]",
          required: false,
          description: "Array di tipi di file da filtrare (es: ['POP', 'JPG'])"
        },
        {
          name: "filters",
          type: "FilterCondition[][]",
          required: false,
          description: "Array di gruppi di filtri da applicare ai metadati dei files"
        }
      ],
      response: {
        success: {
          success: true,
          data: {
            conteggio: 10,
            files: [
              {
                id: "file_001",
                nome: "promo_estate_2024.POP",
                url: "https://storage.example.com/files/promo_estate_2024.POP",
                tipo_export: "POP",
                meta_olimpo_cloud: {
                  stato: "completed",
                  formato: "POP"
                }
              }
            ]
          }
        }
      },
      examples: [
        {
          language: "javascript",
          label: "JavaScript (Fetch)",
          code: `const response = await fetch('${ServerCall.getUrl()}/external/files', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    tipo_export: ['POP', 'JPG'],
    filters: [[
      { field: 'stato', operator: 'equals', value: 'completed' }
    ]]
  })
});

const data = await response.json();
console.log(data);`
        }
      ]
    }
  ], []);

  const codice = "rounded-control bg-slate-100 px-2 py-1 font-mono text-sm";

  return (
    <DocsGuida titolo="Documentazione Web API" descrizione="Reference completa delle API REST" corrente="API REST">
      {/* Sezione Autenticazione */}
      <DocsCapitolo icona="Shield" coloreIcona="text-primary" titolo="Autenticazione">
        <DocsCard>
          <p className="text-slate-600">
            Tutte le API esterne richiedono autenticazione tramite API Key. Invia la tua API Key nell'header <code className={codice}>x-api-key</code> o <code className={codice}>api-key</code>.
          </p>
          <div className="mt-4">
            <FormLabel htmlFor="api-key-prova">API Key per provare gli endpoint</FormLabel>
            <FormInput
              id="api-key-prova"
              type="password"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="api-key-prova-aiuto"
              value={chiaveProva}
              onChange={(e) => setChiaveProva(e.target.value)}
              placeholder="Incolla qui la tua API Key"
              className="w-full font-mono"
            />
            <FormHelp id="api-key-prova-aiuto">
              La chiave è mostrata una sola volta, quando la generi: incolla quella che usa la tua integrazione.
              Non viene salvata e serve solo ai pannelli "Prova questo endpoint".
            </FormHelp>
          </div>
        </DocsCard>
      </DocsCapitolo>

      {/* Endpoints API */}
      <DocsCapitolo icona="Code" coloreIcona="text-success" titolo="Endpoints API">
        <Disclosure.Group className="space-y-4">
          {apiEndpoints.map((endpoint, index) => (
            <Disclosure
              key={index}
              className="overflow-hidden rounded-card border border-slate-200 bg-white !py-0 first:mt-0 last:mb-0"
            >
              {({ open }) => (
                <>
                  <Disclosure.Button className="w-full p-5 text-left transition-colors hover:bg-slate-50 !py-5">
                    <div className="flex flex-1 items-center gap-4">
                      <Badge variant={endpoint.method === "GET" ? "success" : "primary"} border>
                        {endpoint.method}
                      </Badge>
                      <code className="font-mono text-base text-slate-800">{endpoint.path}</code>
                      <Lucide
                        icon="ChevronDown"
                        aria-hidden="true"
                        className={`ml-auto h-5 w-5 text-slate-500 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                      />
                    </div>
                    <p className="mt-2 text-sm font-normal text-slate-600">{endpoint.description}</p>
                  </Disclosure.Button>
                  <Disclosure.Panel className="!mt-0 border-t border-slate-200">
                    <div className="bg-slate-50 p-5">
                      {/* Parametri */}
                      {endpoint.parameters && endpoint.parameters.length > 0 && (
                        <div className="mb-6">
                          <h3 className="title-card mb-3">Parametri</h3>
                          <div className="overflow-x-auto rounded-card border border-slate-200 bg-white">
                            <Table className="text-sm">
                              <Table.Thead>
                                <Table.Tr>
                                  <Table.Th>Nome</Table.Th>
                                  <Table.Th>Tipo</Table.Th>
                                  <Table.Th>Richiesto</Table.Th>
                                  <Table.Th>Descrizione</Table.Th>
                                </Table.Tr>
                              </Table.Thead>
                              <Table.Tbody>
                                {endpoint.parameters.map((param, paramIndex) => (
                                  <Table.Tr key={paramIndex}>
                                    <Table.Td>
                                      <code className={codice}>{param.name}</code>
                                    </Table.Td>
                                    <Table.Td className="text-slate-600">{param.type}</Table.Td>
                                    <Table.Td>
                                      <Badge variant={param.required ? "error" : "secondary"} size="sm">
                                        {param.required ? "Sì" : "No"}
                                      </Badge>
                                    </Table.Td>
                                    <Table.Td className="text-slate-600">{param.description}</Table.Td>
                                  </Table.Tr>
                                ))}
                              </Table.Tbody>
                            </Table>
                          </div>
                        </div>
                      )}

                      {/* Esempi di Codice */}
                      <div className="mb-6">
                        <h3 className="title-card mb-3">Esempi di Codice</h3>
                        <Tab.Group>
                          <Tab.List variant="boxed-tabs" className="mb-4">
                            {endpoint.examples.map((example) => (
                              <Tab key={example.label}>
                                <Tab.Button className="w-full py-2" as="button">
                                  {example.label}
                                </Tab.Button>
                              </Tab>
                            ))}
                          </Tab.List>
                          <Tab.Panels>
                            {endpoint.examples.map((example) => (
                              <Tab.Panel key={example.label} className="leading-relaxed">
                                <CodeBlock language={example.label} code={example.code} />
                              </Tab.Panel>
                            ))}
                          </Tab.Panels>
                        </Tab.Group>
                      </div>

                      {/* Risposta */}
                      <div className="mb-6">
                        <h3 className="title-card mb-3">Risposta di Successo</h3>
                        <div className="overflow-hidden rounded-card border border-slate-200">
                          <div className="border-b border-slate-200 bg-success/10 px-4 py-2">
                            <span className="font-medium text-success">200 OK</span>
                          </div>
                          <pre className="max-h-80 overflow-x-auto overflow-y-auto bg-slate-900 p-4 text-slate-100">
                            <code className="font-mono text-sm">{JSON.stringify(endpoint.response.success, null, 2)}</code>
                          </pre>
                        </div>
                      </div>

                      {/* Try It Panel */}
                      <TryItPanel
                        endpoint={endpoint.path}
                        method={endpoint.method as "GET" | "POST"}
                        apiKey={chiaveProva.trim() || undefined}
                        templates={template}
                        tipiExport={tipiExportData || []}
                        fieldOptions={normalizedFieldOptions}
                        endpointType={getEndpointType(endpoint.path)}
                      />
                    </div>
                  </Disclosure.Panel>
                </>
              )}
            </Disclosure>
          ))}
        </Disclosure.Group>
      </DocsCapitolo>

      {/* Sezione Filtri */}
      <DocsCapitolo icona="Database" coloreIcona="text-pending" titolo="Filtri Avanzati">
        <DocsCard>
          <p className="mb-4 text-slate-600">
            L'endpoint <code className={codice}>/api/external/refs</code> supporta filtri avanzati per raffinare i risultati.
          </p>

          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="title-card mb-3">Operatori Supportati</h3>
              <ul className="space-y-2 text-sm text-slate-600">
                <li><code className={codice}>equals</code> - Uguale a</li>
                <li><code className={codice}>not_equals</code> - Diverso da</li>
                <li><code className={codice}>greater_than</code> - Maggiore di</li>
                <li><code className={codice}>less_than</code> - Minore di</li>
                <li><code className={codice}>contains</code> - Contiene</li>
                <li><code className={codice}>not_contains</code> - Non contiene</li>
                <li><code className={codice}>in</code> - In lista</li>
                <li><code className={codice}>not_in</code> - Non in lista</li>
              </ul>
            </div>

            <div>
              <h3 className="title-card mb-3">Esempio Filtro Complesso</h3>
              <CodeBlock
                language="JSON"
                code={`{
  "template_id": ["template_001"],
  "filters": [
    [
      { "field": "categoria", "operator": "equals", "value": "elettronica" },
      { "field": "prezzo", "operator": "greater_than", "value": "100" }
    ],
    [
      { "field": "marca", "operator": "in", "value": "Samsung,Apple,Sony" }
    ]
  ]
}`}
              />
            </div>
          </div>
        </DocsCard>
      </DocsCapitolo>

      {/* Sezione Errori */}
      <DocsCapitolo icona="Braces" titolo="Dati della GDO">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Ogni GDO ha un catalogo di dati di Fidelity (volantini, promozioni, prodotti e sintesi di un volantino, file, punti vendita, confronto con l&apos;edizione precedente) chiamabili con la sua chiave.
            Ogni dato ha un indirizzo fisso e chi chiama decide nella richiesta parametri, campi (anche rinominati), campi calcolati e ordine.
            Di una chiamata non si salva niente. Dalla pagina Dati API si costruisce la richiesta giusta e la si prova.
          </p>
          <p className="text-sm font-medium text-slate-700">GET semplice</p>
          <EsempiChiamata richiesta={ESEMPIO_GET} />
          <p className="text-sm font-medium text-slate-700">POST con rinomine e campi calcolati</p>
          <EsempiChiamata richiesta={ESEMPIO_POST} />
          <p className="text-sm font-medium text-slate-700">Chiamata composita: i volantini con i loro prodotti, in un solo passaggio</p>
          <EsempiChiamata richiesta={ESEMPIO_COMPOSITO} />
          <CodeBlock
            language="Risposta"
            code={`{
  "success": true,
  "dato": "volantini",
  "pagina": 1,
  "righe_per_pagina": 100,
  "totale": 12,
  "totale_pagine": 1,
  "prossimo_cursore": null,
  "dati": [{
    "codice": "VOLANTINO_TOSCANA",
    "promozione": { "id": "…", "nome": "Autunno", "codice_iniziativa": "A2623", "valida_dal": "2026-10-26", "valida_al": "2026-11-12" }
  }],
  "aggiornato_il": "2026-11-30T10:00:00.000Z",
  "timestamp": "2026-11-30T10:00:00.000Z"
}`}
          />
          <ul className="list-inside list-disc space-y-1 text-sm text-slate-600">
            <li><strong>parametri</strong> del dato (per esempio <span className="font-mono">cerca</span>, <span className="font-mono">id_volantino</span>): nell&apos;indirizzo o nel corpo. Uno sconosciuto, di tipo sbagliato o obbligatorio e mancante dà 400.</li>
            <li>
              <strong>valida_dal</strong>, <strong>valida_al</strong>, <strong>valida_come</strong> (volantini, promozioni, volantini di un punto vendita): questi dati si leggono solo per date,
              senza periodo né anno. Serve almeno una fra <span className="font-mono">valida_dal</span> e <span className="font-mono">valida_al</span>: senza date la risposta è 400
              <span className="font-mono"> PARAMETRO_MANCANTE</span>, e <span className="font-mono">periodo</span> o <span className="font-mono">anno</span> danno 400
              <span className="font-mono"> PARAMETRO_SCONOSCIUTO</span>. Escono le righe la cui validità cade nell&apos;intervallo, attive, prossime o dello storico, dalla validità che
              comincia più tardi; ogni riga riporta il suo <span className="font-mono">periodo</span>. Un estremo è una data <span className="font-mono">AAAA-MM-GG</span> oppure un&apos;espressione calcolata a ogni chiamata, nel fuso di Roma:
              <span className="font-mono"> oggi</span>, <span className="font-mono">inizio_settimana</span>, <span className="font-mono">fine_mese</span>, <span className="font-mono">inizio_anno</span>… con uno scostamento come
              <span className="font-mono"> +7g</span>, <span className="font-mono">-1m</span>, <span className="font-mono">+2s</span>, <span className="font-mono">+1a</span>. Lo scostamento si applica a oggi e poi l&apos;ancora porta a inizio o fine del periodo:
              <span className="font-mono"> fine_mese+1m</span> è la fine del mese prossimo. Basta un estremo solo. <span className="font-mono">valida_come</span> è <span className="font-mono">sovrapposta</span> (predefinito),
              <span className="font-mono"> contenuta</span>, <span className="font-mono">contiene</span>, <span className="font-mono">inizia</span> o <span className="font-mono">finisce</span>. Nei dati collegati le date vanno nel modello, fisse
              (<span className="font-mono">oggi</span>) o prese dalla riga (<span className="font-mono">{"{valida_dal}"}</span>).
              La risposta riporta <span className="font-mono">validita</span> con le date già calcolate.
            </li>
            <li>
              <strong>Forma dei dati</strong>: nomi in snake_case, righe annidate (<span className="font-mono">promozione.nome</span> è il campo <span className="font-mono">nome</span> dell&apos;oggetto
              <span className="font-mono"> promozione</span>), date <span className="font-mono">AAAA-MM-GG</span>, prezzi e percentuali come numeri, <span className="font-mono">null</span> per un valore assente.
              Gli indirizzi di foto e anteprime sono completi.
            </li>
            <li>
              <strong>campi</strong>: senza, escono tutti i campi del dato tranne quelli a richiesta (<span className="font-mono">dati_installazione</span>); con, solo quelli indicati, nella loro posizione annidata.
              Un oggetto (<span className="font-mono">promozione</span>) esce intero; con <span className="font-mono">come</span> un campo esce piatto con quel nome. Un campo che non esiste dà 400.
            </li>
            <li>
              <strong>calcolati</strong> (solo POST): campi in più calcolati da Fidelity su ogni riga, con un nome scelto da te (<span className="font-mono">come</span>), una funzione fissa e i suoi
              argomenti: un campo del dato (<span className="font-mono">{'{"campo": "prezzo"}'}</span>) o un valore fisso (<span className="font-mono">{'{"valore": " "}'}</span>). Le funzioni sono
              sconto in percentuale, unisci testi, testo se vuoto, arrotonda, data GG/MM/AAAA, indirizzo completo, maiuscolo e minuscolo. Quando mancano i valori il risultato è
              <span className="font-mono"> null</span>, non un errore. Nel riferimento ogni funzione ha la spiegazione, quando vale null e un esempio; nel costruttore ci sono esempi pronti da aggiungere con un clic.
            </li>
            <li><strong>ordina_per</strong>, <strong>ordine</strong>, <strong>pagina</strong>, <strong>righe_per_pagina</strong> (massimo 500).</li>
            <li>
              <strong>incorpora</strong> (solo POST): per ogni riga della pagina legge altri dati collegati (fino a 3). Nei parametri, <span className="font-mono">{"{campo}"}</span> prende
              un campo della riga, anche annidato (<span className="font-mono">{"{promozione.id}"}</span>). Ogni dato collegato accetta campi, calcolati e ordine come il principale,
              <strong> uno</strong> lo restituisce come oggetto. Con i dati collegati le righe per pagina vanno da 1 a 50 e un dato collegato non ne può avere a sua volta.
            </li>
            <li><strong>cursore</strong>: ogni risposta ha <span className="font-mono">prossimo_cursore</span> (null all&apos;ultima pagina). Si manda al posto di <span className="font-mono">pagina</span> e vale solo per la stessa richiesta; è un cursore di posizione, se i dati cambiano fra due pagine le righe possono spostarsi.</li>
            <li><strong>ETag</strong>: ogni risposta ha un <span className="font-mono">ETag</span>. Rimandalo in <span className="font-mono">If-None-Match</span>: se il contenuto non è cambiato, 304 senza corpo.</li>
            <li><strong>aggiornato_il</strong>: il dato è sempre letto dallo stato di adesso.</li>
            <li>
              <strong>download</strong>: ogni riga di <span className="font-mono">file_volantino</span> ha l&apos;indirizzo per scaricare il file
              (<span className="font-mono">/api/v1/q/file_volantino/&lt;id&gt;/download</span>). Si chiama con la stessa intestazione <span className="font-mono">x-api-key</span>,
              con una chiave abilitata a <span className="font-mono">file_volantino</span>, e restituisce il file come allegato con il suo nome.
            </li>
          </ul>
          <p className="text-sm text-slate-600">
            <strong>Chiavi e limiti.</strong> Una chiave ha una scadenza (30, 90, 180 o 365 giorni), può leggere solo alcuni dati e solo da certi indirizzi IP, e ha un limite di
            richieste al minuto (120 di partenza, più un limite per tutta la GDO): oltre, 429 con <span className="font-mono">Retry-After</span>. Una chiamata composita ha un budget di 60 letture e 25 secondi (422).
            Una chiave di prova risponde con dati d&apos;esempio (<span className="font-mono">X-Fidelity-Ambiente: prova</span>), con le stesse regole, per integrare senza toccare dati veri.
          </p>
          <p className="text-sm text-slate-600">
            <strong>Errori e versione.</strong> Ogni risposta ha <span className="font-mono">X-Request-Id</span> e <span className="font-mono">X-Fidelity-Api-Version</span>. Un errore ha un codice stabile
            (<span className="font-mono">CHIAVE_SCADUTA</span>, <span className="font-mono">PARAMETRO_MANCANTE</span>…): l&apos;elenco e lo schema OpenAPI sono nel riferimento dei dati.
          </p>
        </div>
      </DocsCapitolo>

      <DocsCapitolo icona="Shield" coloreIcona="text-danger" titolo="Gestione Errori">
        <div className="space-y-4">
          <Alert variant="soft-danger" icona="OctagonAlert" titolo="401 Unauthorized" className="mb-0">
            <p className="mb-3 text-sm">API Key mancante o non valida</p>
            <pre className="overflow-x-auto rounded-control bg-slate-900 p-3 text-sm text-slate-100">
              <code className="font-mono">{`{
  "success": false,
  "error": "UnauthorizedError",
  "message": "API Key richiesta per accedere a questo endpoint"
}`}</code>
            </pre>
          </Alert>

          <Alert variant="soft-warning" icona="TriangleAlert" titolo="400 Bad Request" className="mb-0">
            <p className="mb-3 text-sm">Parametri mancanti o non validi</p>
            <pre className="overflow-x-auto rounded-control bg-slate-900 p-3 text-sm text-slate-100">
              <code className="font-mono">{`{
  "success": false,
  "error": "BadRequestError",
  "message": "è obbligatorio selezionare almeno un template kit"
}`}</code>
            </pre>
          </Alert>
        </div>
      </DocsCapitolo>
    </DocsGuida>
  );
}

export default DocumentazioneApiPage;
