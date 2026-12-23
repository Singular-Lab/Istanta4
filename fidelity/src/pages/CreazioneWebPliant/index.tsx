import "@/assets/css/app.css";
import Button from "@/components/Base/Button";
import IconButton from "@/components/Base/IconButton";
import PageError from "@/components/Base/PageError";
import { copiaNegliAppunti } from "@/components/Base/PulsanteCopia";
import Segmenti from "@/components/Base/Segmenti";
import { soloDaComputer } from "@/components/Base/SoloDaComputer";
import Spinner from "@/components/Base/Spinner";
import Lucide from "@/components/Base/Lucide";
import EmptyState from "@/components/EmptyState";
import withSessionCheck from "@/components/SessionChecker";
import { PERMISSIONS } from "@/constants/permissions";
import { GestioneReferenzeProvider } from "@/context/GestioneReferenzeContext";
import { KeyframeEventProvider } from "@/context/KeyframeEventContext";
import { useNotification } from "@/context/NotificationContext";
import { usePermissionContext } from "@/context/PermissionContext";
import { useUser } from "@/context/UserContext";
import { useKeyframeManager } from "@/hooks/useKeyframeManager";
import { useFetchAree, useFetchCanali, useFetchKitDesign, useFetchRicetteWorkspaceSettings, useFetchTipiExport } from "@/query/query";
import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import { useHotkeys } from "react-hotkeys-hook";
import { useLoaderData, useRevalidator } from "react-router-dom";
import { v4 as uuidv4 } from "uuid";
import type { TIPO_PAGINA } from "../../../lib/enums";
import { ServerCall } from "../../../lib/server_call";
import type {
  Config,
  ContenutoAggiuntivoReferenza,
  PageLayoutItem,
  PaginaWebPliant,
  SitemapType,
  UtenteAttributes,
} from "../../../lib/types";
import type { PromoResponseDTO } from "../../../server/core/dto";
import BarraEditor from "./BarraEditor";
import { copiaBlocco, definizioneBlocco, nuovoBlocco, tipoBloccoValido } from "./blocchi";
import Canvas from "./Canvas";
import { CanvasProvider, type ContestoCanvas } from "./contestoCanvas";
import { useEditorReducer } from "./hooks/useEditorReducer";
import { useMisuraPannello } from "./hooks/useMisuraPannello";
import ContenutiAggiuntivi from "./pannelli/ContenutiAggiuntivi";
import ImpostazioniPagina from "./pannelli/ImpostazioniPagina";
import PannelloBlocchi from "./pannelli/PannelloBlocchi";
import PannelloLaterale, { type NomePannello } from "./pannelli/PannelloLaterale";
import PannelloPagine from "./pannelli/PannelloPagine";
import { haModificheNonSalvate, trovaBlocco, type Contenuto } from "./reducers/editorReducer";
import SitemapList from "./sub-components/SitemapTab";

const ElementSettings = lazy(() => import("./sub-components/Setting"));
const PromotionTimeline = lazy(() => import("./sub-components/PromotionTimeline"));

interface Workspace {
  nomeWorkspace: string;
  idWorkspace: string;
  idGDO: string;
  idCanale: string;
  idArea: string;
  webpliant: PaginaWebPliant[] | null;
  sitemap: SitemapType[] | null;
}

/** Ciò che arriva dal loader: ogni parte è null se la sua richiesta non è riuscita. */
interface DatiEditor {
  dataWorkspace: Workspace | null;
  config: Config | null;
  contenutiAggiuntivi: ContenutoAggiuntivoReferenza[] | null;
  listaUtentiOperatori: UtenteAttributes[] | null;
  promos: PromoResponseDTO[] | null;
}

const contenutoIniziale = (workspace: Workspace): Contenuto => ({
  pagine: (workspace.webpliant ?? []).map((pagina) => ({ ...pagina, struttura: pagina.struttura || [] })),
  sitemaps: (workspace.sitemap ?? []).map((sitemap) => ({
    ...sitemap,
    impostazioni_avanzate: sitemap.impostazioni_avanzate || {},
  })),
});

const SCALA_MINIMA = 0.25;
const SCALA_MASSIMA = 2;

/** Editor di un workspace WebPliant: pagine, blocchi, sitemap e timeline. */
function CreazioneWebPliant() {
  const { dataWorkspace, config, ...dati } = useLoaderData() as DatiEditor;
  const revalidator = useRevalidator();

  if (!dataWorkspace || !config) {
    return (
      <div className="min-h-screen bg-slate-100 p-6">
        <PageError
          titolo="Impossibile aprire il workspace"
          motivo="I dati del workspace non sono arrivati. Riprova, oppure controlla che il workspace esista ancora."
          onRiprova={() => revalidator.revalidate()}
        />
      </div>
    );
  }
  // Rileggere i dati (per esempio dopo aver salvato un contenuto aggiuntivo) non tocca le modifiche in corso:
  // l'editor riparte solo quando cambia workspace
  return <Editor key={dataWorkspace.idWorkspace} workspace={dataWorkspace} config={config} {...dati} />;
}

interface EditorProps extends Omit<DatiEditor, "dataWorkspace" | "config"> {
  workspace: Workspace;
  config: Config;
}

function Editor({ workspace, config, contenutiAggiuntivi, listaUtentiOperatori, promos }: EditorProps) {
  const [iniziale] = useState(() => contenutoIniziale(workspace));
  const { stato, esegui } = useEditorReducer(iniziale);
  const { pagine, sitemaps, indicePagina, idBlocco, versione } = stato;
  const pagina = pagine[indicePagina] as PaginaWebPliant | undefined;
  const elementi = useMemo(() => pagina?.struttura ?? [], [pagina?.struttura]);
  const blocco = useMemo(() => (idBlocco ? trovaBlocco(elementi, idBlocco) : null), [elementi, idBlocco]);
  const modificato = haModificheNonSalvate(stato);

  const { user } = useUser();
  const { notifica } = useNotification();
  const { hasPermission } = usePermissionContext();
  const [pannello, setPannello] = useState<NomePannello | null>("pagine");
  const [scheda, setScheda] = useState<"blocco" | "pagina">("blocco");
  const [scala, setScala] = useState(1);
  const [timelineAperta, setTimelineAperta] = useState(false);
  const larghezza = useMisuraPannello({ chiave: "rightSidebarWidth", predefinita: 320, minima: 260, massima: 600, asse: "x" });
  const altezza = useMisuraPannello({ chiave: "timelineHeight", predefinita: 460, minima: 300, massima: 800, asse: "y" });

  const { data: aree } = useFetchAree();
  const { data: canali } = useFetchCanali();
  const ambito = [
    canali?.find((canale) => canale.id === workspace.idCanale)?.nome,
    aree?.find((area) => area.id === workspace.idArea)?.nome,
  ]
    .filter(Boolean)
    .join(" ");

  const aggiornaBlocco = useCallback(
    (id: string, nuovo: PageLayoutItem) => esegui({ type: "AGGIORNA_BLOCCO", id, blocco: nuovo }),
    [esegui]
  );
  const aggiornaContenuto = useCallback(
    (id: string, contenuto: PageLayoutItem["content"]) => esegui({ type: "AGGIORNA_CONTENUTO", id, contenuto }),
    [esegui]
  );
  const { keyframes, recordModification } = useKeyframeManager(elementi, aggiornaBlocco);

  const inserisci = useCallback(
    (nuovo: PageLayoutItem, idContenitore: string, indice?: number) => {
      esegui({ type: "INSERISCI_BLOCCO", blocco: nuovo, idContenitore, indice });
      setScheda("blocco");
    },
    [esegui]
  );
  const aggiungiInFondo = useCallback((tipo: string) => inserisci(nuovoBlocco(tipo, ""), ""), [inserisci]);
  const aggiungiDallaTimeline = useCallback(
    (nuovo: PageLayoutItem, indice: number) => inserisci(nuovo, "", indice + 1),
    [inserisci]
  );
  const elimina = useCallback((id: string) => esegui({ type: "ELIMINA_BLOCCO", id }), [esegui]);
  const deseleziona = useCallback(() => esegui({ type: "SELEZIONA_BLOCCO", id: null }), [esegui]);
  const aggiornaSitemap = useCallback(
    (nuove: SitemapType[] | ((attuali: SitemapType[]) => SitemapType[])) => esegui({ type: "AGGIORNA_SITEMAP", sitemaps: nuove }),
    [esegui]
  );

  const canvas = useMemo<ContestoCanvas>(() => {
    const cambia = (id: string, cambiato: (attuale: PageLayoutItem) => PageLayoutItem) => {
      const attuale = trovaBlocco(elementi, id);
      if (attuale) aggiornaBlocco(id, cambiato(attuale));
    };
    return {
      config,
      idArea: workspace.idArea,
      idCanale: workspace.idCanale,
      idBloccoSelezionato: idBlocco,
      nomeUtente: (id) => {
        const utente = listaUtentiOperatori?.find((u) => u.id_utenti === id);
        return utente && `${utente.nome_utenti} ${utente.cognome_utenti}`;
      },
      onSeleziona: (id) => {
        esegui({ type: "SELEZIONA_BLOCCO", id });
        setScheda("blocco");
      },
      onElimina: elimina,
      onPolicy: (id) =>
        cambia(id, (attuale) => ({
          ...attuale,
          policy: {
            ...attuale.policy,
            locked: !attuale.policy?.locked,
            visualizzazione: attuale.policy?.visualizzazione || [],
            filtri_contenuto: attuale.policy?.filtri_contenuto || [],
          },
        })),
      onBlocca: (id) => {
        if (!user?.id) return;
        cambia(id, (attuale) => {
          const blocca = !attuale.user_locked?.locked;
          return { ...attuale, user_locked: { locked: blocca, user_id: blocca ? user.id : "" } } as PageLayoutItem;
        });
      },
      onInserisci: (tipo, idContenitore, indice) => inserisci(nuovoBlocco(tipo, idContenitore), idContenitore, indice),
      onSposta: (id, idVicino) => esegui({ type: "SPOSTA_BLOCCO", id, idVicino }),
      onSpostaNelContenitore: (id, idContenitore, indice) =>
        esegui({ type: "SPOSTA_NEL_CONTENITORE", id, idContenitore, indice }),
    };
  }, [config, workspace.idArea, workspace.idCanale, idBlocco, listaUtentiOperatori, elementi, user?.id, esegui, elimina, inserisci, aggiornaBlocco]);

  const salvataggio = useMutation({
    mutationKey: ["salva_workspace_webpliant"],
    mutationFn: (contenuto: Contenuto) =>
      ServerCall.post("/salva_workspace_webpliant", {
        nomeWorkspace: workspace.nomeWorkspace,
        idWorkspace: workspace.idWorkspace,
        idGDO: workspace.idGDO,
        idCanale: workspace.idCanale,
        idArea: workspace.idArea,
        sitemap: contenuto.sitemaps,
        webpliant: contenuto.pagine,
      }),
    onSuccess: (_risposta, contenuto) => {
      // Ciò che si cambia mentre il salvataggio è in corso resta da salvare
      esegui({ type: "SEGNA_SALVATO", contenuto });
      notifica.successo("Workspace salvato");
    },
    onError: (errore: Error) => notifica.errore("Errore nel salvataggio", errore.message),
  });
  // isPending arriva solo al disegno successivo: due Ctrl+S di fila manderebbero due salvataggi
  const inSalvataggio = useRef(false);
  const salva = () => {
    if (inSalvataggio.current || !hasPermission(PERMISSIONS.WEBPLIANT.CONFIGURA)) return;
    inSalvataggio.current = true;
    salvataggio.mutate({ pagine, sitemaps }, { onSettled: () => { inSalvataggio.current = false; } });
  };
  const annulla = () => esegui({ type: "ANNULLA" });
  const ripeti = () => esegui({ type: "RIPETI" });

  useHotkeys("mod+s", salva, { preventDefault: true, enableOnFormTags: true });
  useHotkeys("mod+z", annulla, { preventDefault: true });
  useHotkeys("mod+shift+z, mod+y", ripeti, { preventDefault: true });
  // Con la timeline aperta Canc elimina i keyframe
  useHotkeys("delete", () => { if (blocco) elimina(blocco.id); }, { enabled: !timelineAperta });
  useHotkeys("mod+c", () => {
    // Del testo selezionato nella pagina si copia il testo
    if (!blocco || window.getSelection()?.toString()) return;
    void copiaNegliAppunti(JSON.stringify(blocco)).then((riuscita) => {
      if (riuscita) notifica.successo("Blocco copiato");
      else notifica.errore("Copia non riuscita");
    });
  });
  useHotkeys("mod+v", async () => {
    try {
      const incollato = JSON.parse(await navigator.clipboard.readText()) as PageLayoutItem | null;
      if (!tipoBloccoValido(incollato?.type)) throw new Error("Negli appunti non c'è un blocco");
      inserisci(copiaBlocco(incollato as PageLayoutItem, ""), "");
    } catch {
      notifica.errore("Niente da incollare", "Negli appunti non c'è un blocco del WebPliant.");
    }
  });

  useEffect(() => {
    if (!modificato) return;
    const avvisa = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = "";
    };
    window.addEventListener("beforeunload", avvisa);
    return () => window.removeEventListener("beforeunload", avvisa);
  }, [modificato]);

  const { data: ricette } = useFetchRicetteWorkspaceSettings();
  const { data: tipiExport } = useFetchTipiExport();
  const { data: kitDesign } = useFetchKitDesign();
  const kitDelWorkspace = useMemo(
    () => kitDesign?.filter((kit) => kit.guidCanale === workspace.idCanale && kit.guidArea === workspace.idArea) ?? [],
    [kitDesign, workspace.idCanale, workspace.idArea]
  );

  return (
    <GestioneReferenzeProvider>
      <KeyframeEventProvider keyframes={keyframes} availableComponents={elementi} onRecordModification={recordModification}>
        <DndProvider backend={HTML5Backend}>
          <div className={clsx("flex h-screen flex-col overflow-hidden bg-slate-100", (larghezza.inCorso || altezza.inCorso) && "select-none")}>
            <BarraEditor
              nome={workspace.nomeWorkspace}
              ambito={ambito}
              modificato={modificato}
              salvataggioInCorso={salvataggio.isPending}
              annullaPossibile={stato.passato.length > 0}
              ripetiPossibile={stato.futuro.length > 0}
              onAnnulla={annulla}
              onRipeti={ripeti}
              onSalva={salva}
            />

            <div className="flex min-h-0 flex-1">
              <PannelloLaterale aperto={pannello} onCambia={setPannello}>
                {pannello === "pagine" && (
                  <PannelloPagine
                    pagine={pagine}
                    indicePagina={indicePagina}
                    onSeleziona={(indice) => esegui({ type: "SELEZIONA_PAGINA", indice })}
                    onNuova={(nome, tipo: TIPO_PAGINA) =>
                      esegui({ type: "AGGIUNGI_PAGINA", pagina: { id: uuidv4(), nome, tipo, struttura: [] } })
                    }
                  />
                )}
                {pannello === "blocchi" && <PannelloBlocchi onAggiungi={aggiungiInFondo} />}
                {pannello === "sitemap" && <SitemapList sitemaps={sitemaps} setSitemaps={aggiornaSitemap} pagine={pagine} />}
                {pannello === "contenuti" && <ContenutiAggiuntivi contenuti={contenutiAggiuntivi} />}
              </PannelloLaterale>

              <CanvasProvider value={canvas}>
                {/* La chiave riporta in cima lo scorrimento quando si cambia pagina */}
                <Canvas key={pagina?.id} elementi={elementi} scala={scala} onDeseleziona={deseleziona} />
              </CanvasProvider>

              <aside
                aria-label="Impostazioni"
                className="relative flex flex-none flex-col border-l border-slate-200 bg-white"
                style={{ width: larghezza.misura }}
              >
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Larghezza delle impostazioni"
                  aria-valuenow={larghezza.misura}
                  aria-valuemin={larghezza.minima}
                  aria-valuemax={larghezza.massima}
                  tabIndex={0}
                  onMouseDown={larghezza.onMouseDown}
                  onKeyDown={larghezza.onKeyDown}
                  className={clsx(
                    "absolute inset-y-0 -left-0.5 z-10 w-1 cursor-col-resize transition-colors hover:bg-primary/50 focus-visible:bg-primary focus-visible:outline-none",
                    larghezza.inCorso && "bg-primary"
                  )}
                />
                <div className="flex-none p-3">
                  <Segmenti
                    etichetta="Impostazioni di"
                    valore={scheda}
                    onChange={setScheda}
                    opzioni={[
                      { valore: "blocco", etichetta: "Blocco" },
                      { valore: "pagina", etichetta: "Pagina" },
                    ]}
                    className="flex w-full [&>button]:flex-1"
                  />
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-1">
                  {scheda === "pagina" && pagina && (
                    <ImpostazioniPagina
                      key={`${pagina.id}-${versione}`}
                      pagina={pagina}
                      onAggiorna={(modifiche) => esegui({ type: "AGGIORNA_PAGINA", id: pagina.id, modifiche })}
                    />
                  )}
                  {scheda === "blocco" && blocco && (
                    <>
                      <div className="mb-4 flex items-center justify-between gap-2">
                        <h2 className="title-section">{definizioneBlocco(blocco.type).nome}</h2>
                        <IconButton icona="Trash2" etichetta="Elimina blocco" variante="danger" suggerimento="left" onClick={() => elimina(blocco.id)} />
                      </div>
                      <Suspense fallback={<Spinner mostraEtichetta etichetta="Caricamento impostazioni..." />}>
                        <ElementSettings
                          // Un altro blocco, o lo stesso dopo Annulla, riparte dal suo contenuto
                          key={`${blocco.id}-${versione}`}
                          element={blocco}
                          updateElementContent={aggiornaContenuto}
                          updateElement={aggiornaBlocco}
                          pages={pagine}
                          promos={promos ?? []}
                          dataPerSelezioneRicette={ricette ?? []}
                          dataPerTipiExport={tipiExport ?? []}
                          dataPerKitDesign={kitDelWorkspace}
                        />
                      </Suspense>
                    </>
                  )}
                  {scheda === "blocco" && !blocco && (
                    <EmptyState
                      compatta
                      icon="SquareMousePointer"
                      title="Nessun blocco selezionato"
                      description="Fai clic su un blocco della pagina per modificarlo."
                      azione={
                        <Button type="button" variant="outline-secondary" size="sm" onClick={() => setPannello("blocchi")}>
                          <Lucide icon="Plus" aria-hidden="true" className="mr-1.5 h-4 w-4" />
                          Aggiungi un blocco
                        </Button>
                      }
                    />
                  )}
                </div>
              </aside>
            </div>

            <footer className="flex h-10 flex-none items-center justify-between border-t border-slate-200 bg-white px-3">
              <Button
                type="button"
                size="sm"
                aria-expanded={timelineAperta}
                onClick={() => setTimelineAperta((aperta) => !aperta)}
                className="border-transparent text-slate-700 hover:bg-slate-100"
              >
                <Lucide icon="Clock" aria-hidden="true" className="mr-1.5 h-4 w-4 text-slate-500" />
                Timeline
              </Button>
              <div className="flex items-center gap-1">
                <IconButton
                  icona="Minus"
                  etichetta="Riduci zoom"
                  misura="sm"
                  disabled={scala <= SCALA_MINIMA}
                  onClick={() => setScala((attuale) => Math.max(SCALA_MINIMA, attuale - 0.1))}
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setScala(1)}
                  aria-label={`Zoom ${Math.round(scala * 100)}%, riporta al 100%`}
                  className="w-14 border-transparent font-normal tabular-nums text-slate-600 hover:bg-slate-100"
                >
                  {Math.round(scala * 100)}%
                </Button>
                <IconButton
                  icona="Plus"
                  etichetta="Aumenta zoom"
                  misura="sm"
                  disabled={scala >= SCALA_MASSIMA}
                  onClick={() => setScala((attuale) => Math.min(SCALA_MASSIMA, attuale + 0.1))}
                />
              </div>
            </footer>

            {/* La timeline è fissa in fondo alla finestra: qui le si lascia il posto */}
            {timelineAperta && <div className="flex-none" style={{ height: altezza.misura }} />}
          </div>

          {timelineAperta && (
            <Suspense
              fallback={
                <div className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center border-t border-slate-200 bg-white" style={{ height: altezza.misura }}>
                  <Spinner size="lg" mostraEtichetta etichetta="Caricamento timeline..." />
                </div>
              }
            >
              <PromotionTimeline
                addComponent={aggiungiDallaTimeline}
                updateComponent={aggiornaBlocco}
                promos={promos ?? []}
                isVisible
                onToggle={() => setTimelineAperta(false)}
                selectedComponent={blocco as ComponentProps<typeof PromotionTimeline>["selectedComponent"]}
                availableComponents={elementi}
                timelineHeight={altezza.misura}
                onResize={altezza.onMouseDown}
                isResizing={altezza.inCorso}
              />
            </Suspense>
          )}
        </DndProvider>
      </KeyframeEventProvider>
    </GestioneReferenzeProvider>
  );
}

// Sotto i 1024 px un avviso al posto dell'editor, che si usa trascinando i blocchi col mouse.
// Si apre in una nuova scheda: senza una pagina prima, "Torna indietro" porta ai workspace
export default withSessionCheck(
  soloDaComputer(CreazioneWebPliant, {
    descrizione: "Il WebPliant si costruisce trascinando blocchi e pagine: servono uno schermo largo e il mouse.",
    aSchermoIntero: true,
    ritorno: "/webliant/workspace",
  })
);
