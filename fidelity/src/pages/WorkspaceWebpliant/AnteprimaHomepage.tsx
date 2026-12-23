import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useFetchConfig } from "@/query/query";
import { INERTE } from "@/utils/inerte";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { TIPO_PAGINA } from "../../../lib/enums";
import { ServerCall } from "../../../lib/server_call";
import type { Config, PageLayoutItem, PaginaWebPliant } from "../../../lib/types";
import AnteprimaBlocco from "../CreazioneWebPliant/AnteprimaBlocco";
import { eContenitore } from "../CreazioneWebPliant/blocchi";
import SchemaHomepage from "./SchemaHomepage";

/** Larghezza a cui si compone la pagina, come nell'editor: poi si rimpicciolisce fino alla card. */
const LARGHEZZA_PAGINA = 1280;

/** Blocchi disegnati: nella card si vede solo l'inizio della homepage. */
const BLOCCHI_VISIBILI = 6;

/** La paginetta al centro della card: la stessa misura per l'anteprima e per lo schema, che non saltano nel cambio. */
const PAGINETTA = "h-40 w-36";

/** Una pagina pesa anche diversi MB, per le immagini che contiene: non si richiede a ogni ritorno sull'elenco. */
const VALIDITA_MS = 5 * 60 * 1000;

interface AnteprimaHomepageProps {
  idWorkspace: string;
  idArea: string;
  idCanale: string;
  /** Tipi dei blocchi della homepage, per lo schema mostrato finché la pagina non è arrivata. */
  blocchi: string[];
}

/** Inizio della homepage di un workspace, com'è oggi. Si carica solo quando la card entra nella finestra. */
function AnteprimaHomepage({ idWorkspace, idArea, idCanale, blocchi }: AnteprimaHomepageProps) {
  const riquadro = useRef<HTMLDivElement>(null);
  const [visto, setVisto] = useState(false);
  const [larghezza, setLarghezza] = useState(0);

  useEffect(() => {
    const elemento = riquadro.current;
    if (!elemento || typeof IntersectionObserver === "undefined") return;
    const osservatore = new IntersectionObserver((voci) => {
      if (!voci.some((voce) => voce.isIntersecting)) return;
      setVisto(true);
      osservatore.disconnect();
    });
    osservatore.observe(elemento);
    return () => osservatore.disconnect();
  }, []);

  useEffect(() => {
    const elemento = riquadro.current;
    if (!elemento) return;
    const misura = () => setLarghezza(elemento.clientWidth);
    misura();
    const osservatore = new ResizeObserver(misura);
    osservatore.observe(elemento);
    return () => osservatore.disconnect();
  }, []);

  const { data: config } = useFetchConfig();
  const { data: struttura } = useQuery({
    queryKey: ["anteprimaHomepage", idWorkspace],
    queryFn: async () => {
      const { webpliant } = await ServerCall.get<{ webpliant?: PaginaWebPliant[] }>(`/prendiWorkspaceDaID/${idWorkspace}?isEditor=false`);
      const homepage = webpliant?.find((pagina) => pagina.tipo === TIPO_PAGINA.HOMEPAGE) ?? webpliant?.[0];
      return (homepage?.struttura ?? []).slice(0, BLOCCHI_VISIBILI);
    },
    enabled: visto,
    staleTime: VALIDITA_MS,
    retry: false,
  });

  const schema = <SchemaHomepage blocchi={blocchi} className={PAGINETTA} />;

  return (
    <div ref={riquadro} aria-hidden="true" className={PAGINETTA}>
      {struttura?.length && config ? (
        // Un blocco con un contenuto non valido lascia lo schema al posto dell'anteprima, senza togliere l'elenco
        <ErrorBoundary fallback={schema}>
          <div className="sempre-chiaro h-full overflow-hidden rounded-t-md border border-b-0 border-slate-200 bg-white">
            <div
              {...INERTE}
              data-testid="anteprima-homepage"
              className="origin-top-left"
              style={{ width: LARGHEZZA_PAGINA, transform: `scale(${larghezza / LARGHEZZA_PAGINA})` }}
            >
              <Blocchi elementi={struttura} config={config} idArea={idArea} idCanale={idCanale} idWorkspace={idWorkspace} />
            </div>
          </div>
        </ErrorBoundary>
      ) : (
        schema
      )}
    </div>
  );
}

interface BlocchiProps {
  elementi: PageLayoutItem[];
  config: Config;
  idArea: string;
  idCanale: string;
  idWorkspace: string;
}

function Blocchi({ elementi, ...contesto }: BlocchiProps) {
  return elementi.map((elemento) =>
    eContenitore(elemento.type) ? (
      <div key={elemento.id} className={elemento.type === "row" ? "flex gap-4 [&>*]:min-w-0 [&>*]:flex-1" : "flex flex-col gap-4"}>
        <Blocchi elementi={elemento.children ?? []} {...contesto} />
      </div>
    ) : (
      <AnteprimaBlocco key={elemento.id} elemento={elemento} {...contesto} />
    )
  );
}

export default AnteprimaHomepage;
