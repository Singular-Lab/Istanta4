import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import EmptyState from "@/components/EmptyState";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { v4 as uuidv4 } from "uuid";
import type { PaginaWebPliant, SitemapType } from "../../../../lib/types";
import SitemapItem from "./sitemap/sitemap_item";

interface SitemapListProps {
  sitemaps: SitemapType[];
  setSitemaps: Dispatch<SetStateAction<SitemapType[]>>;
  /** Le pagine del workspace che si possono collegare. */
  pagine: PaginaWebPliant[];
}

/** Le voci di navigazione del sito, ciascuna con le sue pagine o con un link esterno. */
function SitemapList({ sitemaps, setSitemaps, pagine }: SitemapListProps) {
  // La sitemap di cui si sta cambiando il nome
  const [objectForEditSiteMap, setObjectForEditSiteMap] = useState({ active: false, index: -1 });

  const moveSitemap = useCallback(
    (dragIndex: number, hoverIndex: number) => {
      setSitemaps((prev) => {
        const updated = [...prev];
        const [draggedItem] = updated.splice(dragIndex, 1);
        updated.splice(hoverIndex, 0, draggedItem);
        return updated;
      });
    },
    [setSitemaps]
  );

  const addNewSitemap = () =>
    setSitemaps((prev) => [
      ...prev,
      {
        id: uuidv4(),
        titolo: "Nuova sitemap",
        pagine_collegate: [],
        impostazioni_avanzate: { show: false, mostra_menu_laterale: false },
      },
    ]);

  return (
    <>
      {sitemaps.length > 0 ? (
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {sitemaps.map((sitemap, i) => (
            <SitemapItem
              key={sitemap.id}
              index={i}
              sitemap={sitemap}
              moveSitemap={moveSitemap}
              pagine={pagine}
              setSitemaps={setSitemaps}
              objectForEditSiteMap={objectForEditSiteMap}
              setObjectForEditSiteMap={setObjectForEditSiteMap}
            />
          ))}
        </div>
      ) : (
        <EmptyState compatta icon="Network" title="Nessuna sitemap" description="Aggiungi la prima voce di navigazione del sito." />
      )}
      <Button type="button" variant="outline-secondary" className="mt-4 w-full" onClick={addNewSitemap}>
        <Lucide icon="Plus" aria-hidden="true" className="mr-2 h-4 w-4" />
        Nuova sitemap
      </Button>
    </>
  );
}

export default SitemapList;
