import Alert from "@/components/Base/Alert";
import BarraFiltri from "@/components/Base/BarraFiltri";
import Button from "@/components/Base/Button";
import CampoRicerca from "@/components/Base/CampoRicerca";
import { FormSelect } from "@/components/Base/Form";
import Lucide from "@/components/Base/Lucide";
import PageError from "@/components/Base/PageError";
import Pagina from "@/components/Base/Pagina";
import Sezione from "@/components/Base/Sezione";
import TestoTroncato from "@/components/Base/TestoTroncato";
import EmptyState from "@/components/EmptyState";
import PermissionGate from "@/components/PermissionGate";
import { formatData } from "@/utils/format";
import { useState } from "react";
import { Link, useLoaderData, useRevalidator } from "react-router-dom";
import { PERMESSI } from "../../../lib/accessi/catalogo";
import { paginaSitoWeb } from "../../../lib/sitoWeb/percorsi";
import type { AreaResponseDTO, CanaleResponseDTO, PuntoVenditaResponseDTO } from "../../../server/core/dto";
import { percorsoSezioneImpostazioniGdo } from "../ImpostazioniGdo/sezioni";
import AnteprimaHomepage from "./AnteprimaHomepage";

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

/** Elenco dei workspace WebPliant, in sola lettura: le offerte online si gestiscono dalla pagina Sito web. */
function WorkspaceWebpliant() {
  const { aree, canali, workspaces, puntiVendita } = useLoaderData() as DatiWorkspace;
  const revalidator = useRevalidator();
  const [ricerca, setRicerca] = useState("");
  const [idArea, setIdArea] = useState("");
  const [idCanale, setIdCanale] = useState("");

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
    <Pagina
      titolo="Workspace WebPliant"
      descrizione="I workspace del vecchio WebPliant, uno per area e canale."
      azioni={
        // L'aspetto del sito (stili, CSS, icona) è nelle Impostazioni GDO, per chi può modificarle
        <PermissionGate permission={PERMESSI.IMPOSTAZIONI.MODIFICA_GENERALI}>
          <Button as={Link} to={percorsoSezioneImpostazioniGdo("aspetto-sito-web")} variant="outline-secondary">
            <Lucide icon="Palette" aria-hidden="true" className="mr-2 h-4 w-4" />
            Aspetto del sito web
          </Button>
        </PermissionGate>
      }
    >
      {workspaces === null ? (
        <PageError
          titolo="Impossibile caricare i workspace"
          motivo="L'elenco dei workspace non è arrivato. Riprova fra poco."
          onRiprova={() => revalidator.revalidate()}
        />
      ) : (
        <>
          <Alert variant="soft-warning" icona="Info" titolo="I workspace sono in sola lettura" className="px-4 py-3 text-sm">
            Le pagine restano da consultare, ma non sono più pubbliche. Le offerte online si gestiscono dal sito web.
            <PermissionGate permission={PERMESSI.WEBPLIANT.CURA_SITO}>
              {" "}
              <Link to={paginaSitoWeb("volantini")} target="_blank" rel="noopener noreferrer" className="font-medium underline">
                Apri la pagina Sito web
              </Link>
            </PermissionGate>
          </Alert>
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
            ) : (
              <EmptyState compatta icon="Workflow" title="Nessun workspace" description="Non ci sono workspace da consultare." />
            )}
          </Sezione>
        </>
      )}
    </Pagina>
  );
}

interface CardWorkspaceProps {
  workspace: Workspace;
  puntoVendita?: string;
}

/** Card di un workspace: anteprima, nome, ambito e numero di pagine. */
function CardWorkspace({ workspace, puntoVendita }: CardWorkspaceProps) {
  const ambito = ambitoDi(workspace);
  return (
    <li className="relative overflow-hidden rounded-card border border-slate-200 bg-white">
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
        <h2 className="title-card">
          <TestoTroncato testo={workspace.nomeWorkspace} />
        </h2>
        <p className="mt-0.5 truncate text-sm text-slate-500">{[ambito, puntoVendita].filter(Boolean).join(", ")}</p>
        <p className="mt-3 flex justify-between gap-2 text-xs text-slate-500">
          <span>{pagineDi(workspace)}</span>
          {workspace.updatedAt && <span>Modificato il {formatData(workspace.updatedAt)}</span>}
        </p>
      </div>
    </li>
  );
}

export default WorkspaceWebpliant;
