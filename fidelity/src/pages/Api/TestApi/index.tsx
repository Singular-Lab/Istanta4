import { FormHelp, FormInput, FormLabel, FormSelect, FormSwitch } from "@/components/Base/Form";
import Pagina from "@/components/Base/Pagina";
import Segmenti from "@/components/Base/Segmenti";
import Sezione from "@/components/Base/Sezione";
import StatusBadge from "@/components/Base/StatusBadge";
import withSessionCheck from "@/components/SessionChecker";
import clsx from "clsx";
import { useState } from "react";
import { useLoaderData } from "react-router-dom";
import { useFetchFieldOptions, useFetchFilesMetadataFields, useFetchTipiExportPOP } from "../../../query/query";
import GetFilesTestPanel from "../../GestioneApi/components/test-api/GetFilesTestPanel";
import GetRefsTestPanel from "../../GestioneApi/components/test-api/GetRefsTestPanel";
import { useApiTesting, type ApiEndpoint } from "../../GestioneApi/hooks/useApiTesting";
import type { Template } from "../../GestioneApi/types";
import ProvaDato from "./ProvaDato";

interface LoaderData {
  template: Template[];
}

const endpointDescriptions: Record<ApiEndpoint, string> = {
  refs: "Referenze in formato JSON.",
  "refs-html": "Referenze in formato HTML.",
  files: "File e metadati associati."
};

type Modo = "query" | "plugin";

function TestApiPage() {
  const { template: templateLoader } = useLoaderData<LoaderData>();
  const [modo, setModo] = useState<Modo>("query");
  // Il server non restituisce più la chiave salvata (ne conserva l'hash): per la
  // modalità produzione la si incolla qui. Resta solo nello stato della pagina.
  const [chiaveIncollata, setChiaveIncollata] = useState("");
  const apiKey = chiaveIncollata.trim();

  const {
    selectedEndpoint,
    setSelectedEndpoint,
    testData,
    setTestData,
    testResponse,
    setTestResponse,
    isLoading: isTestingApi,
    testMode,
    setTestMode,
    executeTest
  } = useApiTesting();

  const { data: fieldOptions = [] } = useFetchFieldOptions();
  const { data: tipiExportData } = useFetchTipiExportPOP();
  const { data: metadataFields = [] } = useFetchFilesMetadataFields();

  const tipiExport = Array.isArray(tipiExportData) ? tipiExportData : [];
  const template = templateLoader || [];

  const handleTest = () => {
    executeTest(apiKey, selectedEndpoint, testData, testMode);
  };

  return (
    <Pagina
      titolo="Prova delle API"
      descrizione="Chiama una query o un endpoint e guarda cosa risponde."
      azioni={
        <Segmenti<Modo>
          etichetta="Cosa provare"
          valore={modo}
          onChange={setModo}
          opzioni={[
            { valore: "query", etichetta: "Dati della GDO" },
            { valore: "plugin", etichetta: "Endpoint del plugin" },
          ]}
        />
      }
    >
      {modo === "query" && <ProvaDato />}
      {modo === "plugin" && (
      <>
      <Sezione titolo="Configurazione" descrizione="Autenticazione ed endpoint da chiamare">
        <div className="grid grid-cols-12 gap-4">
          <div className="col-span-12 xl:col-span-8">
            <div
              className={clsx(
                "flex h-full items-center justify-between gap-4 rounded-card border p-4 transition-colors",
                testMode ? "border-warning/40 bg-warning/5" : "border-slate-200 bg-slate-50"
              )}
            >
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="title-card">
                    {testMode ? "Modalità test" : "Modalità produzione"}
                  </h3>
                  {testMode && <StatusBadge tono="warning" etichetta="Test" />}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {testMode
                    ? "Nessun filtro sulla validità delle promo: tutti i dati sono visibili. Autenticazione con la sessione corrente."
                    : "Filtro sulla validità delle promo attivo. Serve una chiave API."}
                </p>
              </div>
              <FormSwitch>
                <FormSwitch.Input
                  type="checkbox"
                  aria-label="Modalità test"
                  checked={testMode}
                  onChange={(e) => setTestMode(e.target.checked)}
                  className={testMode ? "checked:border-warning checked:bg-warning" : ""}
                />
              </FormSwitch>
            </div>
          </div>

          <div className="col-span-12 xl:col-span-4">
            <div className="h-full rounded-card border border-slate-200 bg-slate-50 p-4">
              <FormLabel htmlFor="endpoint-test" className="text-sm font-medium text-slate-700">
                Endpoint
              </FormLabel>
              <FormSelect
                id="endpoint-test"
                value={selectedEndpoint}
                onChange={(e) => setSelectedEndpoint(e.target.value as ApiEndpoint)}
                className="w-full"
              >
                <option value="refs">Referenze (JSON)</option>
                <option value="refs-html">Referenze (HTML)</option>
                <option value="files">File</option>
              </FormSelect>
              <p className="mt-2 text-xs text-slate-500">
                {endpointDescriptions[selectedEndpoint]}
              </p>
            </div>
          </div>

          {!testMode && (
            <div className="col-span-12">
              <div className="rounded-card border border-slate-200 bg-slate-50 p-4">
                <FormLabel htmlFor="api-key-test" className="text-sm font-medium text-slate-700">
                  Chiave API
                </FormLabel>
                <FormInput
                  id="api-key-test"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="api-key-test-aiuto"
                  value={chiaveIncollata}
                  onChange={(e) => setChiaveIncollata(e.target.value)}
                  placeholder="Incolla la chiave"
                  className="w-full font-mono"
                />
                <FormHelp id="api-key-test-aiuto">
                  La chiave non viene salvata né riletta dal server: incolla quella che usa l'integrazione. Se non ce l'hai più,
                  generane una nuova da Chiavi API oppure usa la modalità test.
                </FormHelp>
              </div>
            </div>
          )}
        </div>
      </Sezione>

      {selectedEndpoint === "refs" && (
        <GetRefsTestPanel
          fieldOptions={fieldOptions}
          apiKey={apiKey}
          isLoading={isTestingApi}
          testResponse={testResponse}
          onTest={handleTest}
          onUpdateTestData={setTestData}
          onUpdateTestResponse={setTestResponse}
          template={template}
          testMode={testMode}
        />
      )}

      {selectedEndpoint === "refs-html" && (
        <GetRefsTestPanel
          fieldOptions={fieldOptions}
          apiKey={apiKey}
          isLoading={isTestingApi}
          testResponse={testResponse}
          onTest={handleTest}
          onUpdateTestData={setTestData}
          onUpdateTestResponse={setTestResponse}
          template={template}
          testMode={testMode}
        />
      )}

      {selectedEndpoint === "files" && (
        <GetFilesTestPanel
          apiKey={apiKey}
          isLoading={isTestingApi}
          testResponse={testResponse}
          onTest={handleTest}
          onUpdateTestData={setTestData}
          onUpdateTestResponse={setTestResponse}
          tipiExport={tipiExport}
          metadataFields={metadataFields}
          testMode={testMode}
        />
      )}
      </>
      )}
    </Pagina>
  );
}

export default withSessionCheck(TestApiPage);
