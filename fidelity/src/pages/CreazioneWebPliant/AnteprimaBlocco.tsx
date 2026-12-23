import Lucide from "@/components/Base/Lucide";
import Spinner from "@/components/Base/Spinner";
import parse from "html-react-parser";
import { lazy, memo, Suspense, useMemo, type ReactNode } from "react";
import type { Config, PageLayoutItem } from "../../../lib/types";
import { GestoreParametriPresente } from "../WebPliant/gestoreParametri";
import { definizioneBlocco } from "./blocchi";

// I componenti del WebPliant pubblico, caricati solo quando nella pagina c'è un blocco che li usa
const CarouselContainer = lazy(() => import("@/pages/WebPliant/CarouselContainer"));
const VideoBanner = lazy(() => import("@/pages/WebPliant/VideoBanner"));
const RicetteContent = lazy(() => import("@/pages/WebPliant/RicetteContent"));

interface AnteprimaBloccoProps {
  elemento: PageLayoutItem;
  config: Config;
  idArea: string;
  idCanale: string;
  /** Serve fuori dall'editor, dove l'indirizzo della pagina non dice il workspace. */
  idWorkspace?: string;
}

/** Blocco che nel canvas non ha un'anteprima vera, o che è ancora senza contenuto. */
function Segnaposto({ tipo, dettaglio, children }: { tipo: string; dettaglio?: string; children?: ReactNode }) {
  const { nome, icona } = definizioneBlocco(tipo);
  return (
    <div className="bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
      <Lucide icon={icona} aria-hidden="true" className="mx-auto mb-2 h-5 w-5" />
      <p className="font-medium text-slate-700">{nome}</p>
      {dettaglio && <p>{dettaglio}</p>}
      {children}
    </div>
  );
}

const quanti = (numero: number, uno: string, tanti: string) => (numero === 1 ? `1 ${uno}` : `${numero} ${tanti}`);

/** Come appare un blocco nel canvas dell'editor e nell'anteprima dei workspace. Mostra soltanto: non cambia mai il contenuto del blocco. */
function AnteprimaBlocco({ elemento, config, idArea, idCanale, idWorkspace }: AnteprimaBloccoProps) {
  const { type, content } = elemento;

  const carosello = useMemo(
    () => ({ item: elemento, config, refsWishlist: [], pagine: [], isEditor: true, idAreaProps: idArea, idCanaleProps: idCanale, idWorkspaceProps: idWorkspace }),
    [elemento, config, idArea, idCanale, idWorkspace]
  );

  const attesa = (
    <div className="p-6 text-center">
      <Spinner mostraEtichetta etichetta="Caricamento..." />
    </div>
  );

  switch (type) {
    case "carousel":
      return (
        <Suspense fallback={attesa}>
          {/* Senza gestore dei parametri: un'anteprima non deve creare sessione e wishlist di un visitatore */}
          <GestoreParametriPresente>
            <CarouselContainer {...carosello} />
          </GestoreParametriPresente>
        </Suspense>
      );
    case "video":
      return (
        <Suspense fallback={attesa}>
          <VideoBanner src={content?.src} item={elemento} />
        </Suspense>
      );
    case "ricetta_ai":
      return (
        <Suspense fallback={attesa}>
          <RicetteContent item={elemento} />
        </Suspense>
      );
    case "text":
      return content?.text ? (
        <div className="testo-formattato p-4" dangerouslySetInnerHTML={{ __html: content.text }} />
      ) : (
        <Segnaposto tipo={type} dettaglio="Nessun testo" />
      );
    case "image":
      return content?.src ? (
        <img src={content.src} alt={content.alt ?? ""} className="mx-auto h-auto max-w-full" />
      ) : (
        <Segnaposto tipo={type} dettaglio="Nessuna immagine" />
      );
    case "html":
      return content?.html ? <div className="p-4">{parse(content.html)}</div> : <Segnaposto tipo={type} dettaglio="Nessun codice" />;
    case "griglia_referenze":
      return (
        <Segnaposto tipo={type} dettaglio={quanti((content?.filters?.length ?? 0) + (content?.filtriContesto?.length ?? 0), "filtro", "filtri")}>
          <div aria-hidden="true" className="mt-4 grid grid-cols-4 gap-3">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="rounded border border-slate-200 bg-white p-3">
                <div className="h-20 rounded bg-slate-100" />
                <div className="mt-3 h-2 rounded bg-slate-200" />
                <div className="mt-2 h-3 w-1/2 rounded bg-slate-300" />
              </div>
            ))}
          </div>
        </Segnaposto>
      );
    case "space":
      return <div className="flex h-10 items-center justify-center text-xs text-slate-400">Spazio</div>;
    default:
      return <Segnaposto tipo={type} />;
  }
}

export default memo(AnteprimaBlocco);
