import PageItem from "../pageitem";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDrag, useDrop, XYCoord } from "react-dnd";
import { FormCheck, FormInput } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import { TestoVuoto } from "@/components/EmptyState";
import clsx from "clsx";
import { Menu } from "@/components/Base/Headless";
import type { PaginaWebPliant, SitemapType } from "../../../../../lib/types";

const ItemTypes = {
    SITEMAP: "sitemap",
    SITEMAP_PAGE: "sitemap_page",
};

const SitemapItem: React.FC<{
    sitemap: SitemapType;
    index: number;
    moveSitemap: (dragIndex: number, hoverIndex: number) => void;
    setSitemaps: React.Dispatch<React.SetStateAction<SitemapType[]>>;
    pagine: PaginaWebPliant[];
    objectForEditSiteMap: { active: boolean; index: number };
    setObjectForEditSiteMap: React.Dispatch<React.SetStateAction<{ active: boolean; index: number }>>;
}> = React.memo(({
    sitemap,
    index,
    moveSitemap,
    setSitemaps,
    pagine,
    objectForEditSiteMap,
    setObjectForEditSiteMap,
}) => {
    // Riferimento per la drop zone
    const dropRef = useRef<HTMLDivElement | null>(null);
    // Riferimento per l'handle di trascinamento
    const dragRef = useRef<HTMLDivElement | null>(null);

    // Memoizza se questo sitemap è in editing
    const isEditing = useMemo(() => 
        objectForEditSiteMap.active && objectForEditSiteMap.index === index,
        [objectForEditSiteMap, index]
    );

    // DRAG & DROP per la sitemap intera
    const [{ isDragging }, drag, preview] = useDrag({
        type: ItemTypes.SITEMAP,
        item: { index },
        collect: (monitor) => ({
            isDragging: monitor.isDragging(),
        }),
    });

    const [{ isOver }, drop] = useDrop({
        accept: ItemTypes.SITEMAP,
        hover(item: { index: number }, monitor) {
            if (!dropRef.current) return;
            const dragIndex = item.index;
            const hoverIndex = index;
            if (dragIndex === hoverIndex) return;

            const hoverBoundingRect = dropRef.current?.getBoundingClientRect();
            if (!hoverBoundingRect) return;

            const hoverMiddleY = (hoverBoundingRect.bottom - hoverBoundingRect.top) / 2;
            const clientOffset = monitor.getClientOffset() as XYCoord;
            const hoverClientY = clientOffset.y - hoverBoundingRect.top;

            if (dragIndex < hoverIndex && hoverClientY < hoverMiddleY) return;
            if (dragIndex > hoverIndex && hoverClientY > hoverMiddleY) return;

            moveSitemap(dragIndex, hoverIndex);
            item.index = hoverIndex;
        },
        collect: (monitor) => ({
            isOver: monitor.isOver({ shallow: true }),
        }),
    });

    drop(dropRef);
    preview(dropRef);
    drag(dragRef);

    // Callback memoizzati per evitare re-render - OTTIMIZZATI con funzioni più specifiche
    const updateSitemapAtIndex = useCallback((updater: (sitemap: SitemapType) => SitemapType) => {
        setSitemaps(prev => {
            const newSitemaps = [...prev];
            newSitemaps[index] = updater(prev[index]);
            return newSitemaps;
        });
    }, [setSitemaps, index]);

    const updateSitemapTitle = useCallback((newTitle: string) => {
        updateSitemapAtIndex(prev => ({ ...prev, titolo: newTitle }));
    }, [updateSitemapAtIndex]);

    const toggleEdit = useCallback(() => {
        setObjectForEditSiteMap(prev => ({
            active: prev.index === index ? !prev.active : true,
            index
        }));
    }, [setObjectForEditSiteMap, index]);

    const deleteSitemap = useCallback(() => {
        setSitemaps(prev => prev.filter((_, idx) => idx !== index));
        if (objectForEditSiteMap.index === index) {
            setObjectForEditSiteMap({ active: false, index: -1 });
        }
    }, [setSitemaps, index, objectForEditSiteMap, setObjectForEditSiteMap]);

    const addPage = useCallback(() => {
        updateSitemapAtIndex(prev => ({
            ...prev,
            pagine_collegate: [
                ...prev.pagine_collegate,
                { id: "", titolo: "Seleziona pagina..." },
            ],
        }));
    }, [updateSitemapAtIndex]);

    const toggleExternalLink = useCallback(() => {
        updateSitemapAtIndex(prev => ({
            ...prev,
            link_esterno: prev.link_esterno === undefined ? "" : undefined,
            // Non puoi avere pagine e link esterno contemporaneamente
            pagine_collegate: prev.link_esterno === undefined ? [] : prev.pagine_collegate, 
        }));
    }, [updateSitemapAtIndex]);

    const updateExternalLink = useCallback((value: string) => {
        updateSitemapAtIndex(prev => ({ ...prev, link_esterno: value }));
    }, [updateSitemapAtIndex]);

    const toggleAdvancedSettings = useCallback(() => {
        updateSitemapAtIndex(prev => ({
            ...prev,
            impostazioni_avanzate: {
                ...prev.impostazioni_avanzate,
                show: !prev.impostazioni_avanzate?.show,
            },
        }));
    }, [updateSitemapAtIndex]);

    const toggleSideMenu = useCallback((checked: boolean) => {
        updateSitemapAtIndex(prev => ({
            ...prev,
            impostazioni_avanzate: {
                ...prev.impostazioni_avanzate,
                mostra_menu_laterale: checked,
            },
        }));
    }, [updateSitemapAtIndex]);
    
    // Riordinamento pagine collegate
    const moveChildPage = useCallback((dragIndex: number, hoverIndex: number) => {
        updateSitemapAtIndex(prev => {
            const pages = [...prev.pagine_collegate];
            const [draggedPage] = pages.splice(dragIndex, 1);
            pages.splice(hoverIndex, 0, draggedPage);
            return { ...prev, pagine_collegate: pages };
        });
    }, [updateSitemapAtIndex]);

    const hasExternalLink = sitemap.link_esterno !== undefined;

    return (
        <div
            ref={dropRef}
            className={clsx("py-3 transition-opacity", isOver && "bg-primary/5", isDragging && "opacity-50")}
        >
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                    <div ref={dragRef} className="cursor-grab text-slate-400 hover:text-slate-600">
                        <Lucide icon="GripVertical" aria-hidden="true" className="h-4 w-4" />
                    </div>
                    {isEditing ? (
                        <FormInput
                            aria-label="Nome della sitemap"
                            value={sitemap.titolo}
                            onChange={(e) => updateSitemapTitle(e.target.value)}
                            onBlur={toggleEdit}
                            autoFocus
                        />
                    ) : (
                        <h3 className="title-card truncate">{sitemap.titolo}</h3>
                    )}
                </div>
                <Menu>
                    <Menu.Button
                        as={IconButton}
                        icona="Ellipsis"
                        etichetta={`Azioni di ${sitemap.titolo}`}
                        suggerimento={false}
                    />
                    <Menu.Items className="w-56 z-50">
                        <Menu.Item onClick={toggleEdit}>
                            <Lucide icon="Pen" aria-hidden="true" className="w-4 h-4 mr-2" />
                            Rinomina
                        </Menu.Item>
                        <Menu.Item onClick={() => !hasExternalLink && addPage()} disabled={hasExternalLink}>
                            <Lucide icon="Plus" aria-hidden="true" className="w-4 h-4 mr-2" />
                            Aggiungi pagina
                        </Menu.Item>
                        <Menu.Item onClick={toggleExternalLink}>
                            <Lucide icon="Link" aria-hidden="true" className="w-4 h-4 mr-2" />
                            {hasExternalLink ? "Rimuovi link esterno" : "Usa un link esterno"}
                        </Menu.Item>
                        <Menu.Item onClick={toggleAdvancedSettings}>
                            <Lucide icon="Settings" aria-hidden="true" className="w-4 h-4 mr-2" />
                            Impostazioni
                        </Menu.Item>
                        <Menu.Divider />
                        <Menu.Item onClick={deleteSitemap} className="text-danger hover:bg-danger/10 data-[focus]:bg-danger/10">
                            <Lucide icon="Trash2" aria-hidden="true" className="w-4 h-4 mr-2" />
                            Elimina
                        </Menu.Item>
                    </Menu.Items>
                </Menu>
            </div>

            {/* Content Area */}
            <div className="mt-1 pl-6">
                {hasExternalLink ? (
                    <div className="flex items-center gap-2">
                        <Lucide icon="Link" className="w-4 h-4 text-slate-500"/>
                        <FormInput
                            type="text"
                            value={sitemap.link_esterno}
                            aria-label="Indirizzo del link esterno"
                            placeholder="https://"
                            onChange={(e) => updateExternalLink(e.target.value)}
                            className="flex-1"
                        />
                    </div>
                ) : (
                    sitemap.pagine_collegate.length > 0 ? (
                        <ul>
                            {sitemap.pagine_collegate.map((page, i2) => (
                                <PageItem
                                    key={page.id}
                                    page={page}
                                    pageIndex={i2}
                                    moveChildPage={moveChildPage}
                                    pagine={pagine}
                                    collegate={sitemap.pagine_collegate}
                                    setSitemaps={setSitemaps}
                                    parentIndex={index}
                                />
                            ))}
                        </ul>
                    ) : (
                        <TestoVuoto>Nessuna pagina collegata</TestoVuoto>
                    )
                )}
            </div>
            
            {/* Advanced Settings */}
            {sitemap.impostazioni_avanzate?.show && (
                <div className="mt-3 pl-6">
                    <FormCheck>
                        <FormCheck.Input 
                            id={`mostra_menu_laterale_${sitemap.id}`} 
                            type="checkbox"
                            checked={sitemap.impostazioni_avanzate?.mostra_menu_laterale || false}
                            onChange={(e) => toggleSideMenu(e.target.checked)}
                        />
                        <FormCheck.Label htmlFor={`mostra_menu_laterale_${sitemap.id}`}>
                            Mostra nel menu di navigazione
                        </FormCheck.Label>
                    </FormCheck>
                </div>
            )}
        </div>
    );
}, (prevProps, nextProps) => {
    return (
        prevProps.sitemap === nextProps.sitemap &&
        prevProps.index === nextProps.index &&
        prevProps.objectForEditSiteMap === nextProps.objectForEditSiteMap &&
        prevProps.pagine === nextProps.pagine
    );
});

SitemapItem.displayName = 'SitemapItem';

export default SitemapItem;
