import PageError from "@/components/Base/PageError";
import Skeleton from "@/components/Base/Skeleton";
import { KitOverviewLayout, KitPreStartView } from "@/components/KitOverview";
import withSessionCheck from "@/components/SessionChecker";
import { useUser } from "@/context/UserContext";
import { useQuery } from "@tanstack/react-query";
import React, { useEffect, useMemo, useState } from "react";
import { useLoaderData, useParams, useRevalidator } from "react-router-dom";
import { eExportCorreggo, EXPORT_DI_SISTEMA, STATO_LAVORAZIONE_KIT_RUNTIME, TIPO_KIT_DESIGN, TIPO_LAVORAZIONE, TIPO_UTENTI } from "../../../lib/enums";
import { ServerCall } from "../../../lib/server_call";
import { FileItemKit, RUNTIME_KIT } from "../../../lib/types";
import { KitProvider, KitType, useKit } from "./context/KitContext";
import useKitLogic from "./hooks/useKitLogic";
import SezioneKitMaschera from "./SezioneKitMaschera";
import SezioneSitoWeb from "./SezioneSitoWeb";
import SezioneTipiDiExport from "./SezioneTipiDiExport";

// Import dialogs from existing page (will be reused)
import DeleteProcessingDialog from "../DettaglioSingolaLavorazione/dialogs/DeleteProcessingDialog";
import PubblicaKitRuntimeDialog from "../DettaglioSingolaLavorazione/dialogs/PubblicaKitRuntimeDialog";
import RilavoraDialog from "../DettaglioSingolaLavorazione/dialogs/RilavoraDialog";
import RiportaInLavorazioneDialog from "../DettaglioSingolaLavorazione/dialogs/RiportaInLavorazioneDialog";
import StartProcessingDialog from "../DettaglioSingolaLavorazione/dialogs/StartProcessingDialog";
import StartRevisionDialog from "../DettaglioSingolaLavorazione/dialogs/StartRevisionDialog";
import UploadErroriDialog from "../DettaglioSingolaLavorazione/dialogs/UploadErroriDialog";

/**
 * DettaglioKitContent - Contenuto principale della pagina
 *
 * Utilizza il nuovo KitOverviewLayout unificato che gestisce
 * tutti gli stati del kit con un'unica vista.
 */
const DettaglioKitContent: React.FC<{
  kit: KitType;
  filesData: FileItemKit[];
  isLoadingFiles: boolean;
  correggoFile?: FileItemKit;
  abortController: AbortController;
}> = ({ kit, filesData, isLoadingFiles, correggoFile, abortController }) => {
  const { state, toggleAccept, toggleReject, acceptAll, undoAll, setStagedFiles } = useKit();

  // Dialog states
  const [dialogOpenInizioLavorazione, setDialogOpenInizioLavorazione] = useState(false);
  const [dialogOpenAvvioRevisione, setDialogOpenAvvioRevisione] = useState(false);
  const [dialogOpenRevisioneConErrori, setDialogOpenRevisioneConErrori] = useState(false);
  const [dialogOpenEliminaLavorazione, setDialogOpenEliminaLavorazione] = useState(false);
  const [dialogOpenPubblicaKitRuntime, setDialogOpenPubblicaKitRuntime] = useState(false);
  const [dialogOpenRiportaInLavorazione, setDialogOpenRiportaInLavorazione] = useState(false);
  const [dialogOpenRilavora, setDialogOpenRilavora] = useState(false);

  // Kit logic hook
  const {
    mutationStartLavorazione,
    mutationAvvioRevisione,
    mutationPubblicaKitRuntime,
    mutationRiportaInLavorazione,
    mutationEliminaLavorazione,
    mutationRilavora,
    mutationDownloadZip,
    mutationUploadMateriale,
    mutationEliminaFile,
    handleDownloadZip,
    handleDownloadSingleFile,
  } = useKitLogic({ kit, abortController });

  // Lavorazione state
  const [lavorazioneStarted, setLavorazioneStarted] = useState(kit.lavorazioneStarted ?? false);
  const { idPromo } = useParams();
  // TASK-2a519749: la sezione Kit maschera e' per gli utenti di produzione, sui figli di un kit maschera
  const { user } = useUser();
  const utenteDiProduzione = user?.tipo === TIPO_UTENTI.SUPERADMIN || user?.tipo === TIPO_UTENTI.AGENZIA;
  const mostraKitMaschera = utenteDiProduzione && lavorazioneStarted && Boolean(kit.kitMaschera);
  // TASK-4a7463f3: ogni altro kit avviato ha la sua sezione dei tipi di export. Cambiati, la pagina rilegge il kit
  const mostraTipiDiExport = utenteDiProduzione && lavorazioneStarted && !kit.kitMaschera;
  const revalidator = useRevalidator();
  const rileggiKit = () => revalidator.revalidate();

  useEffect(() => {
    setLavorazioneStarted(kit.lavorazioneStarted ?? false);
  }, [kit]);

  // Determine kit type
  const isManuale = kit.tipo === TIPO_KIT_DESIGN.MANUALE;
  const stato = (kit as any).stato_lavorazione || STATO_LAVORAZIONE_KIT_RUNTIME.IN_LAVORAZIONE;

  // Nomi per la visualizzazione
  const exportTypes = useMemo(() => {
    return kit.tipiExport?.map((tipo) => tipo.nome_tipiexport) ?? [];
  }, [kit.tipiExport]);

  // Codici per i controlli di sistema (VOL, CORREGGO, ecc.)
  const exportCodes = useMemo(() => {
    return kit.tipiExport?.map((tipo) => tipo.codice_tipiexport) ?? [];
  }, [kit.tipiExport]);

  // Determine tipo lavorazione (VOLANTINO vs POP) — usa i codici, non i nomi
  const tipoLavorazione = useMemo(() => {
    const hasVol = kit.tipiExport?.some((tipo) => tipo.codice_tipiexport === EXPORT_DI_SISTEMA.VOL) ?? false;
    return hasVol ? TIPO_LAVORAZIONE.VOLANTINO : TIPO_LAVORAZIONE.POP;
  }, [kit.tipiExport]);

  // Badge for kit type (kept for potential future use)
  const badgeTipo = isManuale
    ? { text: "Manuale", icon: "FileDigit", className: "bg-orange-100 text-orange-700 border border-orange-200" }
    : { text: "Automatico", icon: "Zap", className: "bg-blue-100 text-blue-700 border border-blue-200" };

  // Handlers for actions
  // Con file rifiutati si caricano prima i file corretti, poi parte la revisione
  const handleStartRevision = () =>
    stato === STATO_LAVORAZIONE_KIT_RUNTIME.IN_LAVORAZIONE_CON_ERRORI
      ? setDialogOpenRevisioneConErrori(true)
      : setDialogOpenAvvioRevisione(true);
  const handlePublish = () => setDialogOpenPubblicaKitRuntime(true);
  const handleRejectAndRework = () => setDialogOpenRiportaInLavorazione(true);
  const handleDelete = () => setDialogOpenEliminaLavorazione(true);
  const handleRework = () => setDialogOpenRilavora(true);

  // Handler per upload file batch
  const handleFileUpload = async (files: Array<{ file: File; nome: string; direttive: string; isOptional: boolean; tipo_export: string }>) => {
    if (!files || files.length === 0) return;

    // Creo gli oggetti con ID temporanei per la mutation
    const filesWithIds = files.map((f, index) => ({
      ...f,
      id: `temp_${Date.now()}_${index}`,
    }));

    await mutationUploadMateriale.mutateAsync({ files: filesWithIds });
  };

  // Handler per eliminare un singolo file
  const handleFileDelete = async (fileId: string) => {
    if (!fileId) return;
    await mutationEliminaFile.mutateAsync(fileId);
  };

  // Handler per download singolo file
  const handleDownloadFile = (file: FileItemKit) => {
    handleDownloadSingleFile(file);
  };

  const handleAcceptFile = (file: FileItemKit) => {
    toggleAccept(file);
  };

  const handleRejectFile = (file: FileItemKit, reason: string) => {
    toggleReject(file, reason);
  };

  const handleAcceptAllFiles = () => {
    acceptAll(filesData || []);
  };

  const handleUndoAllFiles = () => {
    undoAll();
  };

  // Loading state
  if (isLoadingFiles && !filesData) {
    return (
      <div className="space-y-6">
        <Skeleton height="80px" className="rounded-card" />
        <Skeleton height="200px" className="rounded-card" />
        <div className="grid grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => (
            <Skeleton key={i} height="100px" className="rounded-card" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      {/* Dialogs */}
      <StartProcessingDialog
        dialogOpen={dialogOpenInizioLavorazione}
        setDialogOpen={setDialogOpenInizioLavorazione}
        lavorazione={kit as any}
        mutationStartLavorazione={mutationStartLavorazione as any}
        idPromo={idPromo || ""}
        isManuale={isManuale}
      />
      <DeleteProcessingDialog
        mutationEliminaLavorazione={mutationEliminaLavorazione as any}
        dialogOpen={dialogOpenEliminaLavorazione}
        setDialogOpen={setDialogOpenEliminaLavorazione}
        lavorazione={kit as any}
      />
      <StartRevisionDialog
        mutationAvvioRevisione={mutationAvvioRevisione as any}
        dialogOpen={dialogOpenAvvioRevisione}
        setDialogOpen={setDialogOpenAvvioRevisione}
        lavorazione={kit as any}
      />
      <RiportaInLavorazioneDialog
        lavorazione={kit as any}
        mutationRiportaInLavorazione={mutationRiportaInLavorazione as any}
        dialogOpen={dialogOpenRiportaInLavorazione}
        setDialogOpen={setDialogOpenRiportaInLavorazione}
        filesAccepted={state.accepted}
        filesRejected={state.rejected}
      />
      <PubblicaKitRuntimeDialog
        mutationPubblicaKitRuntime={mutationPubblicaKitRuntime as any}
        dialogOpen={dialogOpenPubblicaKitRuntime}
        setDialogOpen={setDialogOpenPubblicaKitRuntime}
        lavorazione={kit as any}
      />
      <RilavoraDialog
        mutationRilavora={mutationRilavora as any}
        dialogOpen={dialogOpenRilavora}
        setDialogOpen={setDialogOpenRilavora}
        lavorazione={kit as any}
      />
      <UploadErroriDialog
        dialogOpen={dialogOpenRevisioneConErrori}
        setDialogOpen={setDialogOpenRevisioneConErrori}
        lavorazione={kit as any}
        filesRejected={state.rejected}
        mutationAvvioRevisione={mutationAvvioRevisione as any}
        stagedFiles={state.staged}
      />

      {mostraKitMaschera && <SezioneKitMaschera idRuntime={kit.guidId} onTipiSalvati={rileggiKit} />}
      {mostraTipiDiExport && <SezioneTipiDiExport idRuntime={kit.guidId} onSalvati={rileggiKit} />}
      {lavorazioneStarted && tipoLavorazione === TIPO_LAVORAZIONE.VOLANTINO && <SezioneSitoWeb idKit={kit.guidId} />}

      {/* Main Content */}
      {!lavorazioneStarted ? (
        <KitPreStartView
          lavorazione={kit as RUNTIME_KIT}
          exportTypes={exportTypes}
          tipiDiExportInKit={kit.tipiDiExportInKit || []}
          isManuale={isManuale}
          tipoLavorazione={tipoLavorazione}
          onStartLavorazione={() => setDialogOpenInizioLavorazione(true)}
          isStarting={mutationStartLavorazione.isPending}
        />
      ) : (
        <KitOverviewLayout
          lavorazione={kit as RUNTIME_KIT}
          filesData={filesData}
          isLoadingFiles={isLoadingFiles}
          exportTypes={exportTypes}
          exportCodes={exportCodes}
          tipiDiExportInKit={kit.tipiDiExportInKit || []}
          correggoFile={correggoFile}
          tipoLavorazione={tipoLavorazione}
          onDownloadZip={handleDownloadZip}
          isDownloading={mutationDownloadZip.isPending}
          onStartRevision={handleStartRevision}
          onPublish={handlePublish}
          onRejectAndRework={handleRejectAndRework}
          onDelete={handleDelete}
          onRework={handleRework}
          onFileUpload={handleFileUpload}
          onFileDelete={handleFileDelete}
          onDownloadFile={handleDownloadFile}
          tipiExport={kit.tipiExport}
          onAcceptFile={handleAcceptFile}
          onRejectFile={handleRejectFile}
          onAcceptAllFiles={handleAcceptAllFiles}
          onUndoAllFiles={handleUndoAllFiles}
          acceptedFiles={state.accepted}
          rejectedFiles={state.rejected}
          rejectionReasons={state.rejectionReasons}
          stagedFiles={state.staged}
          setStagedFiles={setStagedFiles}
          isProcessing={
            mutationAvvioRevisione.isPending ||
            mutationPubblicaKitRuntime.isPending ||
            mutationRiportaInLavorazione.isPending ||
            mutationEliminaLavorazione.isPending ||
            mutationRilavora.isPending
          }
        />
      )}
    </div>
  );
};

/**
 * DettaglioKit - Pagina principale per la gestione del kit
 *
 * Questa pagina unifica la visualizzazione di tutti gli stati del kit
 * (IN_LAVORAZIONE, IN_REVISIONE, IN_LAVORAZIONE_CON_ERRORI, PUBBLICATO)
 * usando il nuovo KitOverviewLayout.
 */
const DettaglioKit: React.FC = () => {
  // Il loader restituisce kit null se il servizio non risponde o il kit non esiste
  const { kit } = useLoaderData() as { kit: KitType | null };
  const revalidator = useRevalidator();
  const [abortController, setAbortController] = useState<AbortController | null>(null);

  // Fetch files (only for runtime kits - when lavorazione has started)
  const { data: filesData, isLoading: isLoadingFiles } = useQuery({
    queryKey: ["getFilesPerGestioneLavorazione", kit?.guidId],
    queryFn: async () => {
      const response = await ServerCall.get<FileItemKit[]>(
        `/getFilesPerGestioneLavorazione/${kit?.guidId}`
      );
      return response;
    },
    enabled: !!kit?.guidId && kit?.lavorazioneStarted === true,
    staleTime: 0,
  });

  useEffect(() => {
    const newController = new AbortController();
    setAbortController(newController);
    return () => {
      newController.abort();
    };
  }, []);

  // Find correggo export type
  const correggoExport = useMemo(() => {
    return kit?.tipiExport?.find(
      (tipo) => eExportCorreggo(tipo.nome_tipiexport)
    )?.id_tipiexport ?? null;
  }, [kit?.tipiExport]);

  // Find correggo file
  const correggoFile = useMemo(() => {
    if (!filesData || !correggoExport) return undefined;
    return filesData.find(file => file.tipo_export === correggoExport);
  }, [filesData, correggoExport]);

  // Filter out correggo file from main files
  const filesDataSenzaCorreggo = useMemo(() => {
    if (!filesData || !correggoExport) return filesData || [];
    return filesData.filter(file => file.tipo_export !== correggoExport);
  }, [filesData, correggoExport]);

  if (!kit) {
    return <PageError motivo="Kit non trovato o non caricato" onRiprova={() => revalidator.revalidate()} />;
  }

  if (!abortController) {
    return (
      <div className="flex items-center justify-center h-64">
        <Skeleton height="100%" className="rounded-card" />
      </div>
    );
  }

  return (
    <KitProvider
      kit={kit}
      filesData={filesDataSenzaCorreggo}
      isLoadingFiles={isLoadingFiles}
      correggoFile={correggoFile}
      autoInitializeFromLogs={true}
    >
      <DettaglioKitContent
        kit={kit}
        filesData={filesDataSenzaCorreggo}
        isLoadingFiles={isLoadingFiles}
        correggoFile={correggoFile}
        abortController={abortController}
      />
    </KitProvider>
  );
};

export default withSessionCheck(DettaglioKit);
