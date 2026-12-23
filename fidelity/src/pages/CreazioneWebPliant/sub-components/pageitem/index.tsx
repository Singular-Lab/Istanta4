import { useCallback, useRef, useMemo } from "react";
import type { PaginaWebPliant, SitemapType } from "../../../../../lib/types";
import { useDrag, useDrop, XYCoord } from "react-dnd";
import Lucide from "@/components/Base/Lucide";
import IconButton from "@/components/Base/IconButton";
import { FormSelect } from "@/components/Base/Form";
import React from "react";

const ItemTypes = {
    SITEMAP: "sitemap",
    SITEMAP_PAGE: "sitemap_page",
};

const PageItem: React.FC<{
    page: { id: string; titolo: string };
    pageIndex: number;
    parentIndex: number;
    moveChildPage: (dragIndex: number, hoverIndex: number) => void;
    /** Le pagine già collegate alla stessa sitemap: non si propongono di nuovo. */
    collegate: SitemapType["pagine_collegate"];
    setSitemaps: React.Dispatch<React.SetStateAction<SitemapType[]>>;
    pagine: PaginaWebPliant[];
}> = React.memo(({
    page,
    pageIndex,
    parentIndex,
    moveChildPage,
    collegate,
    setSitemaps,
    pagine,
}) => {
    const dropRef = useRef<HTMLLIElement | null>(null);
    const dragRef = useRef<HTMLDivElement | null>(null);

    const [{ isDragging }, drag, preview] = useDrag({
        type: ItemTypes.SITEMAP_PAGE,
        item: { pageIndex, parentIndex },
        collect: (monitor) => ({
            isDragging: monitor.isDragging(),
        }),
    });

    const [{ isOver }, drop] = useDrop({
        accept: ItemTypes.SITEMAP_PAGE,
        hover(item: { pageIndex: number; parentIndex: number }, monitor) {
            if (!dropRef.current) return;
            if (item.parentIndex !== parentIndex) return;

            const dragIndex = item.pageIndex;
            const hoverIndex = pageIndex;
            if (dragIndex === hoverIndex) return;

            const hoverBoundingRect = dropRef.current?.getBoundingClientRect();
            if (!hoverBoundingRect) return;

            const hoverMiddleY = (hoverBoundingRect.bottom - hoverBoundingRect.top) / 2;
            const clientOffset = monitor.getClientOffset() as XYCoord;
            const hoverClientY = clientOffset.y - hoverBoundingRect.top;

            if (dragIndex < hoverIndex && hoverClientY < hoverMiddleY) return;
            if (dragIndex > hoverIndex && hoverClientY > hoverMiddleY) return;

            moveChildPage(dragIndex, hoverIndex);
            item.pageIndex = hoverIndex;
        },
        collect: (monitor) => ({
            isOver: monitor.isOver({ shallow: true }),
        }),
    });

    drop(dropRef);
    preview(dropRef);
    drag(dragRef);

    const availablePages = useMemo(
        () => pagine.filter((pagina) => !collegate.some((collegata) => collegata.id === pagina.id)),
        [pagine, collegate]
    );

    // Callback memoizzati
    const removePage = useCallback(() => {
        setSitemaps(prev =>
            prev.map((sitemap, idx) => {
                if (idx === parentIndex) {
                    return {
                        ...sitemap,
                        pagine_collegate: sitemap.pagine_collegate.filter((pc) => pc !== page),
                    };
                }
                return sitemap;
            })
        );
    }, [setSitemaps, parentIndex, page]);

    const updatePage = useCallback((selectedId: string) => {
        setSitemaps(prev => {
            const copy = [...prev];
            const current = copy[parentIndex];
            if (!current) return copy;

            const found = pagine.find((p) => p.id === selectedId);
            if (!found) return copy;

            const newPages = current.pagine_collegate.map((pg) => {
                if (pg === page) {
                    return {
                        id: selectedId,
                        titolo: found.nome || "",
                    };
                }
                return pg;
            });

            copy[parentIndex] = {
                ...current,
                pagine_collegate: newPages,
            };
            return copy;
        });
    }, [setSitemaps, parentIndex, page, pagine]);

    // Render condizionale basato su se la pagina ha un ID
    const isPageSelected = page.id !== "";
    
    return (
        <li
            ref={dropRef}
            className="flex items-center gap-2 py-0.5"
            style={{
                opacity: isDragging ? 0.5 : 1,
            }}
        >
            {/* Handle / icona di spostamento */}
            <div
                ref={dragRef}
                className="text-slate-400 hover:text-slate-600 cursor-grab flex items-center"
            >
                <Lucide icon="GripVertical" aria-hidden="true" className="h-4 w-4" />
            </div>

            {isPageSelected ? (
                <>
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{page.titolo}</span>
                    <IconButton
                        icona="Trash2"
                        etichetta={`Scollega ${page.titolo}`}
                        variante="danger"
                        misura="sm"
                        onClick={removePage}
                    />
                </>
            ) : (
                // Se la pagina è in bozza (id="")
                <>
                    <FormSelect
                        formSelectSize="sm"
                        className="flex-1"
                        aria-label="Pagina da collegare"
                        defaultValue=""
                        onChange={(e) => updatePage(e.target.value)}
                    >
                        <option value="">Seleziona una pagina</option>
                        {availablePages.map((wp) => (
                            <option key={wp.id} value={wp.id}>
                                {wp.nome}
                            </option>
                        ))}
                    </FormSelect>

                    <IconButton
                        icona="X"
                        etichetta="Annulla selezione pagina"
                        variante="danger"
                        misura="sm"
                        onClick={removePage}
                    />
                </>
            )}
        </li>
    );
}, (prevProps, nextProps) => {
    // Comparazione personalizzata per evitare re-render inutili
    return (
        prevProps.page.id === nextProps.page.id &&
        prevProps.page.titolo === nextProps.page.titolo &&
        prevProps.pageIndex === nextProps.pageIndex &&
        prevProps.parentIndex === nextProps.parentIndex &&
        prevProps.collegate === nextProps.collegate &&
        prevProps.pagine === nextProps.pagine
    );
});

PageItem.displayName = 'PageItem';

export default PageItem;
