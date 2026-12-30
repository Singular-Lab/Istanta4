import Alert from "@/components/Base/Alert";
import BarraFiltri from "@/components/Base/BarraFiltri";
import Button from "@/components/Base/Button";
import CampoRicerca from "@/components/Base/CampoRicerca";
import { FormSelect } from "@/components/Base/Form";
import { Dialog, Menu } from "@/components/Base/Headless";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Pagina from "@/components/Base/Pagina";
import Sezione from "@/components/Base/Sezione";
import TestoTroncato from "@/components/Base/TestoTroncato";
import ConfirmDialog from "@/components/ConfirmDialog";
import EmptyState from "@/components/EmptyState";
import PermissionGate from "@/components/PermissionGate";
import { useNotification } from "@/context/NotificationContext";
import { useIndirizziSito } from "@/query/sitoWeb";
import { formatData } from "@/utils/format";
import { twMerge } from "@/utils/twMerge";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLoaderData, useRevalidator } from "react-router-dom";
import { v4 as uuidv4 } from "uuid";
import { PERMESSI } from "../../../lib/accessi/catalogo";
import { TIPO_PAGINA } from "../../../lib/enums";
import { ServerCall } from "../../../lib/server_call";
import { paginaSitoWeb } from "../../../lib/sitoWeb/percorsi";
import type { AreaResponseDTO, CanaleResponseDTO, PuntoVenditaResponseDTO } from "../../../server/core/dto";
import { percorsoSezioneImpostazioniGdo } from "../ImpostazioniGdo/sezioni";
import AnteprimaHomepage from "./AnteprimaHomepage";
import FormWorkspace, { type ValoriWorkspace } from "./FormWorkspace";

/** Editor del workspace, a schermo intero fuori dal layout: si apre in una nuova scheda. */
const percorsoEditorWorkspace = (idWorkspace: string) => `/webliant/workspace/editor?id=${encodeURIComponent(idWorkspace)}`;

interface Workspace {
  idWorkspace: string;
  nomeWorkspace: string;
  idArea: string;
  idCanale: string;
  idPV?: string | null;
  nomeArea?: string;
  nomeCanale?: string;
  isGlobal?: boolean;
  numeroPagine?: number;
  blocchiHomepage?: string[];
  updatedAt?: string;
}

/** Ciò che arriva dal loader: ogni elenco è null se la sua richiesta non è riuscita. */
interface DatiWorkspace {
  aree: AreaResponseDTO[] | null;
  canali: CanaleResponseDTO[] | null;
  puntiVendita: PuntoVenditaResponseDTO[] | null;
  workspaces: Workspace[] | null;
}

/** "City Sardegna": canale e area, oppure "Globale" se il workspace vale per tutti. */
const ambitoDi = (workspace: Workspace) =>
  workspace.isGlobal ? "Globale" : [workspace.nomeCanale, workspace.nomeArea].filter(Boolean).join(" ");

const pagineDi = ({ numeroPagine = 0 }: Workspace) => (numeroPagine === 1 ? "1 pagina" : `${numeroPagine} pagine`);

/** Elenco dei workspace WebPliant: crea, clona, elimina e apri l'editor. Con il nuovo sito in linea si legge soltanto. */
function WorkspaceWebpliant() {
  const { aree, canali, workspaces, puntiVendita } = useLoaderData() as DatiWorkspace;
  const revalidator = useRevalidator();
  const { notifica } = useNotification();
  const solaLettura = useIndirizziSito().data?.fase === "in-linea";
  const [ricerca, setRicerca] = useState("");
  const [idArea, setIdArea] = useState("");
  const [idCanale, setIdCanale] = useState("");
  // Aperto e contenuto sono separati: mentre la finestra si chiude il testo non cambia
  const [aperto, setAperto] = useState<"modulo" | "elimina" | null>(null);
  // Il workspace di partenza; null quando se ne crea uno da zero
  const [daClonare, setDaClonare] = useState<Workspace | null>(null);
  const [daEliminare, setDaEliminare] = useState<Workspace | null>(null);

  const chiudi = () => setAperto(null);
  const apriModulo = (origine: Workspace | null) => {
    setDaClonare(origine);
    setAperto("modulo");
  };
  const apriEliminazione = (workspace: Workspace) => {
    setDaEliminare(workspace);
    setAperto("elimina");
  };

  const creazione = useMutation({
    mutationFn: (valori: ValoriWorkspace) =>
      ServerCall.put("/aggiungiWorkspaceWebPliant", {
        nomeWorkspace: valori.nomeWorkspace,
        idArea: valori.idArea,
        idCanale: valori.idCanale,
        idPV: valori.idPV || undefined,
        // Le pagine da clonare le copia il server: l'elenco non le contiene
        ...(daClonare
          ? { idWorkspaceOrigine: daClonare.idWorkspace }
          : { webpliant: [{ id: uuidv4(), tipo: TIPO_PAGINA.HOMEPAGE, nome: "Homepage", struttura: [] }], sitemap: [] }),
      }),
    onSuccess: () => {
      notifica.successo(daClonare ? "Workspace clonato" : "Workspace creato");
      chiudi();
      revalidator.revalidate();
    },
    // Il modulo resta aperto, con ciò che si è scritto
    onError: (errore: Error) => notifica.errore(daClonare ? "Workspace non clonato" : "Workspace non creato", errore.message),
  });

  const eliminazione = useMutation({
    mutationFn: (workspace: Workspace) => ServerCall.delete(`/eliminaWorkspaceWebPliant?id=${workspace.idWorkspace}`),
    onSuccess: () => {
      notifica.successo("Workspace eliminato");
      revalidator.revalidate();
    },
    onError: (errore: Error) => notifica.errore("Workspace non eliminato", errore.message),
    onSettled: chiudi,
  });

  const testo = ricerca.trim().toLowerCase();
  const visibili = (workspaces ?? []).filter(
    (workspace) =>
      (workspace.nomeWorkspace ?? "").toLowerCase().includes(testo) &&
      (!idArea || workspace.idArea === idArea) &&
      (!idCanale || workspace.idCanale === idCanale)
  );
  const azzeraFiltri = () => {
    setRicerca("");
    setIdArea("");
    setIdCanale("");
  };

  return (
    <>
      <Dialog size="lg" centered open={aperto === "modulo"} onClose={chiudi}>
        <Dialog.Panel>
          <Dialog.Title>{daClonare ? `Clona ${daClonare.nomeWorkspace}` : "Crea workspace"}</Dialog.Title>
          <FormWorkspace
            key={daClonare?.idWorkspace ?? "nuovo"}
            iniziali={
              daClonare
                ? {
                    nomeWorkspace: `${daClonare.nomeWorkspace}_COPIA`,
                    idArea: daClonare.idArea ?? "",
                    idCanale: daClonare.idCanale ?? "",
                    idPV: daClonare.idPV ?? "",
                  }
                : undefined
            }
            aree={aree}
            canali={canali}
            puntiVendita={puntiVendita}
            conferma={daClonare ? "Clona" : "Crea"}
            inCorso={creazione.isPending}
            onConferma={(valori) => creazione.mutate(valori)}
            onAnnulla={chiudi}
          />
        </Dialog.Panel>
      </Dialog>

      {/* Il dialogo resta aperto, con il pulsante in caricamento, fino alla risposta del server */}
      <ConfirmDialog
        open={aperto === "elimina"}
        title="Eliminare il workspace?"
        description={
          <>
            <strong>{daEliminare?.nomeWorkspace}</strong>
            {daEliminare?.numeroPagine ? ` e le sue pagine (${daEliminare.numeroPagine}) vengono eliminati` : " viene eliminato"} per
            sempre: l'azione non può essere annullata.
          </>
        }
        confirmLabel="Elimina"
        loading={eliminazione.isPending}
        onClose={chiudi}
        onConfirm={() => {
          if (daEliminare) eliminazione.mutate(daEliminare);
        }}
      />

      <Pagina
        titolo="Workspace WebPliant"
        descrizione={`Il sito web dei volantini, uno per area e canale.${solaLettura ? "" : " L'editor si apre in una nuova scheda."}`}
        azioni={
          <>
            {/* L'aspetto del sito (stili, CSS, icona) è nelle Impostazioni GDO, per chi può modificarle */}
            <PermissionGate permission={PERMESSI.IMPOSTAZIONI.MODIFICA_GENERALI}>
              <Button as={Link} to={percorsoSezioneImpostazioniGdo("aspetto-sito-web")} variant="outline-secondary">
                <Lucide icon="Palette" aria-hidden="true" className="mr-2 h-4 w-4" />
                Aspetto del sito web
              </Button>
            </PermissionGate>
            {!solaLettura && (
              <Button variant="primary" onClick={() => apriModulo(null)}>
                <Lucide icon="Plus" aria-hidden="true" className="mr-2 h-4 w-4" />
                Crea workspace
              </Button>
            )}
          </>
        }
      >
        {solaLettura && (
          <Alert variant="soft-warning" icona="Info" titolo="I workspace sono in sola lettura" className="px-4 py-3 text-sm">
            Le offerte ora si vedono sul nuovo sito.
            <PermissionGate permission={PERMESSI.WEBPLIANT.CURA_SITO}>
              {" "}
              <Link to={paginaSitoWeb("volantini")} target="_blank" rel="noopener noreferrer" className="font-medium underline">
                Apri la pagina Sito web
              </Link>
            </PermissionGate>
          </Alert>
        )}
        {workspaces === null ? (
          <PageError
            titolo="Impossibile caricare i workspace"
            motivo="L'elenco dei workspace non è arrivato. Riprova fra poco."
            onRiprova={() => revalidator.revalidate()}
          />
        ) : (
          <Sezione senzaPadding aria-label="Elenco dei workspace">
            <BarraFiltri
              destra={
                <span role="status" className="whitespace-nowrap text-sm text-slate-500">
                  {`${visibili.length} workspace`}
                </span>
              }
            >
              <CampoRicerca etichetta="Cerca workspace" placeholder="Cerca per nome" value={ricerca} onChange={setRicerca} />
              <FormSelect aria-label="Area" className="sm:w-48" value={idArea} onChange={(e) => setIdArea(e.target.value)}>
                <option value="">Tutte le aree</option>
                {aree?.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.nome}
                  </option>
                ))}
              </FormSelect>
              <FormSelect aria-label="Canale" className="sm:w-48" value={idCanale} onChange={(e) => setIdCanale(e.target.value)}>
                <option value="">Tutti i canali</option>
                {canali?.map((canale) => (
                  <option key={canale.id} value={canale.id}>
                    {canale.nome}
                  </option>
                ))}
              </FormSelect>
            </BarraFiltri>

            {visibili.length > 0 ? (
              <ul className="grid grid-cols-1 gap-5 p-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {visibili.map((workspace) => (
                  <CardWorkspace
                    key={workspace.idWorkspace}
                    workspace={workspace}
                    puntoVendita={puntiVendita?.find((pv) => pv.id === workspace.idPV)?.nome}
                    solaLettura={solaLettura}
                    onClona={() => apriModulo(workspace)}
                    onElimina={() => apriEliminazione(workspace)}
                  />
                ))}
              </ul>
            ) : workspaces.length > 0 ? (
              <EmptyState
                compatta
                icon="SearchX"
                title="Nessun risultato"
                description="Nessun workspace corrisponde ai filtri."
                buttonText="Azzera filtri"
                buttonIcon="X"
                onButtonClick={azzeraFiltri}
              />
            ) : solaLettura ? (
              <EmptyState compatta icon="Workflow" title="Nessun workspace" description="Non ci sono workspace da consultare." />
            ) : (
              <EmptyState
                compatta
                icon="Workflow"
                title="Nessun workspace"
                description="Crea il primo workspace per comporre il sito web dei volantini."
                buttonText="Crea workspace"
                buttonIcon="Plus"
                onButtonClick={() => apriModulo(null)}
              />
            )}
          </Sezione>
        )}
      </Pagina>
    </>
  );
}

interface CardWorkspaceProps {
  workspace: Workspace;
  puntoVendita?: string;
  solaLettura: boolean;
  onClona: () => void;
  onElimina: () => void;
}

/** Card di un workspace: tutta la card apre l'editor, il menu sta sopra il link e non dentro. In sola lettura mancano entrambi. */
function CardWorkspace({ workspace, puntoVendita, solaLettura, onClona, onElimina }: CardWorkspaceProps) {
  const ambito = ambitoDi(workspace);
  const nome = <TestoTroncato testo={workspace.nomeWorkspace} />;
  return (
    <li
      className={twMerge(
        "relative overflow-hidden rounded-card border border-slate-200 bg-white",
        !solaLettura && "transition-colors focus-within:border-primary hover:border-slate-400"
      )}
    >
      <div className="flex h-44 items-end justify-center border-b border-slate-200 bg-slate-100">
        {workspace.numeroPagine ? (
          <AnteprimaHomepage
            idWorkspace={workspace.idWorkspace}
            idArea={workspace.idArea}
            idCanale={workspace.idCanale}
            blocchi={workspace.blocchiHomepage ?? []}
          />
        ) : (
          <p className="self-center text-sm text-slate-500">Nessuna pagina</p>
        )}
      </div>
      <div className="p-4">
        <h2 className={twMerge("title-card", !solaLettura && "pr-9")}>
          {solaLettura ? (
            nome
          ) : (
            <Link
              to={percorsoEditorWorkspace(workspace.idWorkspace)}
              target="_blank"
              rel="noopener noreferrer"
              className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
            >
              {nome}
            </Link>
          )}
        </h2>
        <p className="mt-0.5 truncate text-sm text-slate-500">{[ambito, puntoVendita].filter(Boolean).join(", ")}</p>
        <p className="mt-3 flex justify-between gap-2 text-xs text-slate-500">
          <span>{pagineDi(workspace)}</span>
          {workspace.updatedAt && <span>Modificato il {formatData(workspace.updatedAt)}</span>}
        </p>
        {!solaLettura && (
          <Menu className="absolute right-2 top-[11.5rem] z-10">
            <Menu.Button
              as={IconButton}
              icona="EllipsisVertical"
              etichetta={`Azioni di ${workspace.nomeWorkspace}`}
              suggerimento={false}
            />
            <Menu.Items className="w-52">
              <Menu.Item onClick={onClona}>
                <Lucide icon="Copy" aria-hidden="true" className="mr-2 h-4 w-4" />
                Clona
              </Menu.Item>
              <Menu.Item onClick={onElimina} className="text-danger">
                <Lucide icon="Trash2" aria-hidden="true" className="mr-2 h-4 w-4" />
                Elimina workspace
              </Menu.Item>
            </Menu.Items>
          </Menu>
        )}
      </div>
    </li>
  );
}

export default WorkspaceWebpliant;
