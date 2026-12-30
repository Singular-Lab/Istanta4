import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from "@/components/Base/ContextMenu";
import Button from "@/components/Base/Button";
import Dialog from "@/components/Base/Headless/Dialog";
import EditorCompatto from "@/components/Base/EditorCompatto";
import { FormLabel, FormSelect } from "@/components/Base/Form";
import Menu from "@/components/Base/Headless/Menu";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import { copiaNegliAppunti } from "@/components/Base/PulsanteCopia";
import clsx from "clsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ServerCall } from "../../../lib/server_call";
import type { MenaboLayoutDivisioneSalvata, MenaboLayoutSalvato, RegoleMenabo } from "../../../lib/types";
import { useUser } from "../../context/UserContext";
import AnteprimaReferenze, { cleanRecordText, hexToRgba, type RecordPreviewItem, type SchedaAnteprima } from "./AnteprimaReferenze";
import { referenzeCambiate, ricollegaElementiSalvati } from "./menaboChiavi";
import { anteprimaNote, notaConTesto } from "./menaboNote";
import { pagineDelGruppo, referenzeDellaPagina } from "./menaboSelezione";
import { elencoPagine, messaggioSpostato, messaggioTrascinamento, pagineOltreIlMassimo, prevediSpostamento, primaPaginaDelGruppo, spostaGruppo, type Riscontro, type TonoRiscontro } from "./menaboSpostamento";
import RiscontroSpostamento from "./RiscontroSpostamento";
import { alternaGruppoDaUnire, altrePagineDellUnione, filtraGruppiUnibili, gruppiDellUnione, normalizzaUnioni, numeroDelleUnioni, nuovoUnioneId, raggruppaPerUnione, rimandoAltrePagine, sciogliUnione, unisciGruppi } from "./menaboUnioni";
// ── Document dimensions (A4 in points at 72 dpi) ──────────────────────────
const DOC_W = 595;
const DOC_H = 842;
const MARGIN = 28;
const PAGE_GAP = 32;
const MAX_HISTORY = 50;

// ── Cell / group layout constants (document units, pt) ────────────────────
const MIN_CELL_W = 120;       // larghezza minima cella per calcolare il numero di colonne
const CELL_GAP = 16;          // gap tra celle nel grid
const CONTENT_PAD = 20;       // padding del contenitore pagina
const GROUP_PAD = 7;
const GROUP_HEADER_H = 14;
const GROUP_HEADER_GAP = 7;
const RECORD_GRID_GAP = 10;
const DEFAULT_MAX_REFS_PER_PAGE = 12;

// ── Spostamento di un gruppo ──────────────────────────────────────────────
/** Per quanto restano il messaggio di uno spostamento fatto e il gruppo evidenziato. */
const DURATA_ESITO_MS = 8000;
/** Quanto di un gruppo (px) deve vedersi perché non serva scorrere fino a lui. */
const PARTE_VISIBILE_PX = 80;
const OMBRA_PAGINA = "0 18px 40px -28px rgba(15,23,42,0.45), 0 2px 8px rgba(15,23,42,0.08)";
/** La pagina sotto il puntatore: un velo sopra il foglio, che l'ombra della pagina non può coprire. */
const VELO_PAGINA_DI_ARRIVO: Record<TonoRiscontro, string> = {
    info: "border-primary bg-primary/10",
    attenzione: "border-amber-500 bg-amber-500/10",
    errore: "border-danger bg-danger/10",
};



const PALETTE = [
    "#3b82f6", "#ef4444", "#22c55e", "#f59e0b",
    "#8b5cf6", "#06b6d4", "#ec4899", "#f97316",
    "#84cc16", "#6366f1",
];

// ── Public drag protocol (consumed by sidebar in index.tsx) ───────────────
export const DRAG_TYPE_SIDEBAR = "application/x-menabo-sidebar";
export const DRAG_TYPE_LABEL = "application/x-menabo-label";
export const DRAG_TYPE_NOTE = "application/x-menabo-note";

export interface SidebarDragPayload {
    valore_campo: string;
    nome_campo: string;
    records: Array<Record<string, string>>;
    recordKeys: string[];
    colorIdx: number;
    sourceKey: string;
}

export interface CanvasRecordsPayload {
    sourceKey: string;
    recordKeys: string[];
}

export interface LabelDragPayload {
    text: string;
    colorIdx: number;
}

// ── Internal types ────────────────────────────────────────────────────────
interface PlacedItem {
    id: string;        // unico per slice (gruppo × pagina)
    groupId: string;   // condiviso tra tutti gli slice dello stesso gruppo
    pageIndex: number;
    label: string;
    records: Array<Record<string, string>>;
    recordKeys: string[];
    colorIdx: number;
    sourceKey: string;
    /** I20-1255: i gruppi con lo stesso unioneId seguono un solo ordine merceologico. */
    unioneId?: string;
    /** Spostato su una pagina senza posto: ci resta anche oltre il massimo (solo se la libreria agenzia lo dichiara). */
    oltreMassimo?: boolean;
}

/** Gruppo già in pagina trascinato su un'altra pagina: si sposta intero, non la sola porzione. */
interface PlacedDragPayload {
    groupId: string;
    /** Pagina della porzione trascinata: rilasciandola lì non cambia niente. */
    pageIndex: number;
}

interface VisualPlacedItem extends PlacedItem {
    visualId: string;
}

interface PageLabel {
    text: string;
    colorIdx: number;
}

interface PageNote {
    id: string;
    text: string;
}

function makeNoteId() {
    return `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

interface CanvasSnapshot {
    items: PlacedItem[];
    pageLabels: Record<number, PageLabel>;
    pageMaxOverrides: Record<number, number>;
    hiddenRegoleLabelPages: Record<number, true>;
    pageNotes: Record<number, PageNote[]>;
    pageCount: number;
}


type CanvasTool = "select" | "pan";

const DRAG_TYPE_PLACED = "application/x-menabo-placed";

// ── Helpers ───────────────────────────────────────────────────────────────
function calcItemHeight(records: Array<Record<string, string>>) {
    const fieldCount = Object.keys(records[0] ?? {}).length;
    return 28 + Math.min(fieldCount, 5) * 18 + 10;
}

function downloadJson(payload: unknown, filename: string) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function getRecordText(record: Record<string, string>) {
    const primary = cleanRecordText(record["Descrizioni.Descrizione1"]);
    const secondary = cleanRecordText(record["Descrizioni.Descrizione2"]);
    const fallback = cleanRecordText(record["Codice"] ?? record["codice"] ?? record["Referenza"] ?? record["referenza"]);

    return {
        primary: primary || fallback || "Referenza",
        secondary,
    };
}

function getRecordPreview(record: Record<string, string>): RecordPreviewItem {
    const descrizione = [
        cleanRecordText(record["Descrizioni.Descrizione1"]),
        cleanRecordText(record["Descrizioni.Descrizione2"]),
        cleanRecordText(record["Descrizioni.Descrizione3"]),
    ].filter(Boolean).join(" ") || "-";
    const codice = cleanRecordText(record["Scatto.CodiceGruppo"]) || cleanRecordText(record["Referenza.Codice"]) || "-";
    const fotoUrl = cleanRecordText(record["Foto.OriginUri"]);

    return {
        descrizione,
        codice,
        foto_url: fotoUrl || undefined,
        record,
    };
}








function buildPageRows(pageCount: number) {
    const rows: number[][] = [];
    // -1 = placeholder vuoto; la prima pagina (dispari) dagli sempre a destra (recto)
    if (pageCount > 0) rows.push([-1, 0]);
    for (let pageIdx = 1; pageIdx < pageCount; pageIdx += 2) {
        rows.push(
            pageIdx + 1 < pageCount
                ? [pageIdx, pageIdx + 1]
                : [pageIdx, -1], // ultima pagina pari: si ferma a sinistra, placeholder a destra
        );
    }
    return rows;
}

/** Porta l'elemento in vista, senza scorrimento animato per chi ha chiesto meno movimento. */
function portaInVista(elemento: HTMLElement, dove: ScrollLogicalPosition) {
    const menoMovimento = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    elemento.scrollIntoView?.({ behavior: menoMovimento ? "auto" : "smooth", block: dove, inline: "nearest" });
}

/** Dell'elemento si vede, dentro l'area che scorre, abbastanza da riconoscerlo? */
function siVede(elemento: HTMLElement, area: HTMLElement) {
    const e = elemento.getBoundingClientRect();
    const a = area.getBoundingClientRect();
    const altezza = Math.min(e.bottom, a.bottom) - Math.max(e.top, a.top);
    const larghezza = Math.min(e.right, a.right) - Math.max(e.left, a.left);
    return altezza >= Math.min(e.height, PARTE_VISIBILE_PX) && larghezza >= Math.min(e.width, PARTE_VISIBILE_PX);
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function paginatePlacedItems(
    sourceItems: PlacedItem[],
    requestedPageCount: number,
    pageLabels: Record<number, PageLabel>,
    getMaxCellsForPage: (pageIdx: number) => number,
) {
    const pages: PlacedItem[][] = Array.from({ length: Math.max(1, requestedPageCount) }, () => []);
    const ensurePage = (pageIdx: number) => {
        while (pages.length <= pageIdx) pages.push([]);
    };
    const getUsedCellsForPage = (pageIdx: number) =>
        (pages[pageIdx] ?? []).reduce((sum, item) => sum + item.records.length, 0);
    const sorted = [...sourceItems].sort((a, b) => a.pageIndex - b.pageIndex);
    let lastTouchedPage = 0;

    for (const group of sorted) {
        let curPage = Math.max(0, group.pageIndex);

        if (group.records.length === 0) {
            while (pageLabels[curPage]) {
                curPage++;
            }
            ensurePage(curPage);
            pages[curPage].push({
                ...group,
                pageIndex: curPage,
            });
            lastTouchedPage = Math.max(lastTouchedPage, curPage);
            continue;
        }

        let recordIdx = 0;
        while (recordIdx < group.records.length) {
            while (pageLabels[curPage]) {
                curPage++;
            }

            ensurePage(curPage);
            const maxCells = Math.max(1, Math.floor(getMaxCellsForPage(curPage)));
            // Un gruppo tenuto sulla pagina scelta non guarda quanto è già occupata: ci mette fino al
            // massimo della pagina, che così lo supera. Il resto prosegue come sempre.
            const restaQui = !!group.oltreMassimo && recordIdx === 0 && curPage === group.pageIndex;
            const usedCells = restaQui ? 0 : getUsedCellsForPage(curPage);

            if (usedCells >= maxCells) {
                curPage++;
                continue;
            }

            const take = Math.min(maxCells - usedCells, group.records.length - recordIdx);
            if (take <= 0) {
                curPage++;
                continue;
            }

            pages[curPage].push({
                ...group,
                pageIndex: curPage,
                records: group.records.slice(recordIdx, recordIdx + take),
                recordKeys: group.recordKeys.slice(recordIdx, recordIdx + take),
            });
            recordIdx += take;
            lastTouchedPage = Math.max(lastTouchedPage, curPage);
        }
    }

    Object.keys(pageLabels).forEach(key => {
        lastTouchedPage = Math.max(lastTouchedPage, Number(key));
    });

    return {
        pages,
        requiredPageCount: Math.max(requestedPageCount, lastTouchedPage + 1, 1),
    };
}

/** I20-1256: l'esito del numero di pagine scritto a mano (spec menabo-promo). */
export interface CambioNumeroPagine {
    da: number;
    a: number;
    /** Pagine tolte dal fondo: 0 se se ne aggiungono. */
    tolte: number;
    /** Referenze sulle pagine tolte, che tornano disponibili nell'elenco dei gruppi. */
    referenze: number;
    /** Etichette sulle pagine tolte. */
    etichette: number;
    chiediConferma: boolean;
}

/**
 * I20-1256: cosa succede scrivendo a mano il numero di pagine del menabò (solo per i clienti la cui
 * libreria agenzia lo dichiara, oggi Coop). Null se il testo non è un numero intero maggiore di zero
 * o se il numero non cambia. Togliendo pagine si chiede conferma quando sono almeno
 * «confermaDaPagineTolte», oppure quando su quelle pagine ci sono referenze o etichette, come fa la
 * freccia che toglie una pagina.
 */
export function cambioNumeroPagine(
    attuali: number,
    scritto: string,
    pagine: ReadonlyArray<ReadonlyArray<{ records: readonly unknown[] }>>,
    etichette: Readonly<Record<number, unknown>>,
    confermaDaPagineTolte: number,
): CambioNumeroPagine | null {
    const testo = scritto.trim();
    if (!/^\d+$/.test(testo)) return null;
    const a = Number(testo);
    if (!Number.isSafeInteger(a) || a < 1 || a === attuali) return null;

    const tolte = Math.max(0, attuali - a);
    const referenze = pagine.slice(a).reduce(
        (somma, pagina) => somma + pagina.reduce((s, porzione) => s + porzione.records.length, 0), 0);
    const etichetteTolte = tolte === 0 ? 0 : Object.keys(etichette).filter(k => Number(k) >= a).length;

    return {
        da: attuali,
        a,
        tolte,
        referenze: tolte === 0 ? 0 : referenze,
        etichette: etichetteTolte,
        chiediConferma: tolte > 0 && (tolte >= confermaDaPagineTolte || referenze > 0 || etichetteTolte > 0),
    };
}

// ── Canvas component ──────────────────────────────────────────────────────
interface MenaboCanvasProps {
    onSidebarItemPlaced?: (placement: CanvasRecordsPayload) => void;
    onCanvasItemsRemoved?: (removedRecords: CanvasRecordsPayload[]) => void;
    onHydratedRecordsChange?: (divisionId: string, placements: CanvasRecordsPayload[]) => void;
    onSaveLayout?: (divisione: MenaboLayoutDivisioneSalvata) => Promise<void> | void;
    onDirtyChange?: (dirty: boolean) => void;
    savedLayout?: MenaboLayoutSalvato | null;
    isSavingLayout?: boolean;
    regoleMenabo?: RegoleMenabo;
    /** Campi che identificano una referenza, dalla libreria agenzia: ricollegano il menabò salvato. */
    campiIdentita?: string[];
    /** I20-1256: dalla libreria agenzia; presente = il numero di pagine si scrive a mano. */
    pagineAMano?: { conferma_da_pagine_tolte: number };
    /** I20-1255: dalla libreria agenzia; true = si possono unire gruppi in un solo ordine merceologico. */
    unioneGruppi?: boolean;
    /** Dalla libreria agenzia; true = un gruppo spostato resta sulla pagina scelta anche se è piena. */
    spostaOltreMassimo?: boolean;
    idPromo: string;
    nomePromo?: string;
}

export default function MenaboCanvas({
    onSidebarItemPlaced,
    onCanvasItemsRemoved,
    onHydratedRecordsChange,
    onSaveLayout,
    onDirtyChange,
    savedLayout,
    isSavingLayout = false,
    regoleMenabo,
    canaleSelezionato,
    campiIdentita,
    pagineAMano,
    unioneGruppi = false,
    spostaOltreMassimo = false,
    idPromo,
    nomePromo,
}: MenaboCanvasProps & { canaleSelezionato: import("../../../lib/types").MenaboRisultatoCanale | undefined }) {
    const divisioneSelezionata = useMemo(() => {
        return regoleMenabo?.divisioni.find(
            d => d.id === canaleSelezionato?.id
        );
    }, [regoleMenabo, canaleSelezionato]);

    const pagesFromRegole = useMemo(() => divisioneSelezionata?.pagine ?? [], [divisioneSelezionata]);
    // Campi referenza dell'anteprima: li dichiara l'agenzia lib (nome campo reale + label)
    const campiAnteprima = useMemo(() => canaleSelezionato?.campi_anteprima ?? [], [canaleSelezionato]);
    const { user } = useUser();
    const [pageCount, setPageCount] = useState(0);
    const [items, setItems] = useState<PlacedItem[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    // Pagina della porzione cliccata: l'anteprima mostra solo le referenze del gruppo su quella pagina
    const [selectedPageIndex, setSelectedPageIndex] = useState<number | null>(null);
    const [zoom, setZoom] = useState(0.82);
    // true dopo il primo zoom manuale: da lì lo zoom non segue più il fit automatico
    const [isZoomManual, setIsZoomManual] = useState(false);
    // Larghezza reale dell'area di lavoro (aggiornata via ResizeObserver): guida il fit-to-width
    const [workspaceWidth, setWorkspaceWidth] = useState(0);
    const [toolMode, setToolMode] = useState<CanvasTool>("select");
    const [isPreviewPanelOpen, setIsPreviewPanelOpen] = useState(true);
    // Con l'unione dei gruppi il pannello ha due schede; quella scelta resta cambiando gruppo.
    const [schedaAnteprima, setSchedaAnteprima] = useState<SchedaAnteprima>("referenze");
    const [codiciCopiati, setCodiciCopiati] = useState(false);
    const [isPanning, setIsPanning] = useState(false);
    const [isDirty, setIsDirty] = useState(false);
    const [pageLabels, setPageLabels] = useState<Record<number, PageLabel>>({});
    const [pageMaxOverrides, setPageMaxOverrides] = useState<Record<number, number>>({});
    const [hiddenRegoleLabelPages, setHiddenRegoleLabelPages] = useState<Record<number, true>>({});
    // Note promemoria per pagina (indice pagina → elenco note). Non sono contenuto stampabile.
    const [pageNotes, setPageNotes] = useState<Record<number, PageNote[]>>({});
    // Pagina con il pannello note attualmente aperto (null = nessuno).
    const [openNotesPage, setOpenNotesPage] = useState<number | null>(null);
    const [pendingPageRemoval, setPendingPageRemoval] = useState<{
        pageIndex: number;
        referenceCount: number;
        hasLabel: boolean;
    } | null>(null);
    // I20-1256: il numero di pagine mentre lo si scrive (null = mostra quello vero) e il cambio da confermare
    const [testoPagine, setTestoPagine] = useState<string | null>(null);
    const [pendingPageCountChange, setPendingPageCountChange] = useState<CambioNumeroPagine | null>(null);
    // Esc nel campo: si esce senza applicare (il blur arriva prima che lo stato si aggiorni)
    const annullaTestoPagineRef = useRef(false);
    const [isClearAllDialogOpen, setIsClearAllDialogOpen] = useState(false);
    // Gruppo già collocato che si sta trascinando, e pagina sotto il puntatore
    const [gruppoTrascinato, setGruppoTrascinato] = useState<string | null>(null);
    const [paginaDiArrivo, setPaginaDiArrivo] = useState<number | null>(null);
    const gruppoTrascinatoRef = useRef<string | null>(null);
    // Ultimo spostamento fatto: il messaggio con Annulla, e il gruppo evidenziato sulla pagina `pageIndex`
    const [esitoSpostamento, setEsitoSpostamento] = useState<{ groupId: string; pageIndex: number; riscontro: Riscontro } | null>(null);
    // Gruppo di cui si sceglie la pagina nella finestra, e pagina scelta ("" = ancora nessuna)
    const [gruppoDaSpostare, setGruppoDaSpostare] = useState<{ groupId: string; label: string } | null>(null);
    const [paginaScelta, setPaginaScelta] = useState("");
    const workspaceRef = useRef<HTMLDivElement | null>(null);
    const hydratedDivisionRef = useRef<string>("");
    // La divisione, con le referenze di allora, a cui gli elementi in pagina sono collegati
    const divisioneCollegataRef = useRef<typeof canaleSelezionato>(undefined);
    const panStateRef = useRef({
        active: false,
        startX: 0,
        startY: 0,
        scrollLeft: 0,
        scrollTop: 0,
    });

    // Always-fresh ref so stable callbacks can read current zoom
    const zoomRef = useRef(zoom);
    zoomRef.current = zoom;

    // Mirror refs — always-fresh reads for history callbacks (avoids stale closures)
    const itemsRef = useRef(items);
    itemsRef.current = items;
    const pageLabelsRef = useRef(pageLabels);
    pageLabelsRef.current = pageLabels;
    const pageMaxOverridesRef = useRef(pageMaxOverrides);
    pageMaxOverridesRef.current = pageMaxOverrides;
    const hiddenRegoleLabelPagesRef = useRef(hiddenRegoleLabelPages);
    hiddenRegoleLabelPagesRef.current = hiddenRegoleLabelPages;
    const pageNotesRef = useRef(pageNotes);
    pageNotesRef.current = pageNotes;
    const pageCountRef = useRef(pageCount);
    pageCountRef.current = pageCount;

    // Undo/redo history
    const historyRef = useRef<CanvasSnapshot[]>([]);
    const futureRef = useRef<CanvasSnapshot[]>([]);
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);

    const captureSnapshot = useCallback((): CanvasSnapshot => ({
        items: itemsRef.current,
        pageLabels: pageLabelsRef.current,
        pageMaxOverrides: pageMaxOverridesRef.current,
        hiddenRegoleLabelPages: hiddenRegoleLabelPagesRef.current,
        pageNotes: pageNotesRef.current,
        pageCount: pageCountRef.current,
    }), []);

    const pushHistory = useCallback(() => {
        const snap = captureSnapshot();
        historyRef.current = [...historyRef.current.slice(-(MAX_HISTORY - 1)), snap];
        futureRef.current = [];
        setCanUndo(true);
        setCanRedo(false);
        // «Annulla» del messaggio vale per l'ultimo spostamento: con un'altra modifica il messaggio sparisce
        setEsitoSpostamento(null);
    }, [captureSnapshot]);

    const applySnapshot = useCallback((snap: CanvasSnapshot) => {
        setItems(snap.items);
        setPageLabels(snap.pageLabels);
        setPageMaxOverrides(snap.pageMaxOverrides);
        setHiddenRegoleLabelPages(snap.hiddenRegoleLabelPages);
        setPageNotes(snap.pageNotes);
        setPageCount(snap.pageCount);
        setSelectedId(null);
        setIsDirty(true);
        setEsitoSpostamento(null);
    }, []);

    const undo = useCallback(() => {
        if (historyRef.current.length === 0) return;
        const prev = historyRef.current[historyRef.current.length - 1];
        futureRef.current = [captureSnapshot(), ...futureRef.current];
        historyRef.current = historyRef.current.slice(0, -1);
        applySnapshot(prev);
        setCanUndo(historyRef.current.length > 0);
        setCanRedo(true);
        if (canaleSelezionato) {
            onHydratedRecordsChange?.(canaleSelezionato.id, prev.items.map(item => ({
                sourceKey: item.sourceKey,
                recordKeys: item.recordKeys,
            })));
        }
    }, [applySnapshot, canaleSelezionato, captureSnapshot, onHydratedRecordsChange]);

    const redo = useCallback(() => {
        if (futureRef.current.length === 0) return;
        const next = futureRef.current[0];
        historyRef.current = [...historyRef.current, captureSnapshot()];
        futureRef.current = futureRef.current.slice(1);
        applySnapshot(next);
        setCanUndo(true);
        setCanRedo(futureRef.current.length > 0);
        if (canaleSelezionato) {
            onHydratedRecordsChange?.(canaleSelezionato.id, next.items.map(item => ({
                sourceKey: item.sourceKey,
                recordKeys: item.recordKeys,
            })));
        }
    }, [applySnapshot, canaleSelezionato, captureSnapshot, onHydratedRecordsChange]);

    const markDirty = useCallback(() => {
        setIsDirty(true);
    }, []);

    const getDefaultMaxCellsForPage = useCallback((pageIdx: number) => {
        const directRule = pagesFromRegole[pageIdx]?.referenzePerPagina;
        if (Number.isFinite(directRule) && directRule > 0) {
            return Math.floor(directRule);
        }

        for (let idx = pageIdx - 1; idx >= 0; idx--) {
            const rule = pagesFromRegole[idx]?.referenzePerPagina;
            if (Number.isFinite(rule) && rule > 0) return Math.floor(rule);
        }

        return DEFAULT_MAX_REFS_PER_PAGE;
    }, [pagesFromRegole]);

    const getMaxCellsForPage = useCallback((pageIdx: number) => {
        const override = pageMaxOverrides[pageIdx];
        if (Number.isFinite(override) && override > 0) {
            return Math.floor(override);
        }

        return getDefaultMaxCellsForPage(pageIdx);
    }, [getDefaultMaxCellsForPage, pageMaxOverrides]);

    const effectivePageCount = useMemo(() => {
        if (!canaleSelezionato) return 0;
        return Math.max(pageCount, 1);
    }, [canaleSelezionato, pageCount]);

    const pageLabelsFromRegole: Record<number, PageLabel> = useMemo(() => Object.fromEntries(
        pagesFromRegole.flatMap((p, idx) =>
            p.etichetta && !hiddenRegoleLabelPages[idx]
                ? [[idx, { text: p.etichetta, colorIdx: 0 }] as const]
                : []
        )
    ), [hiddenRegoleLabelPages, pagesFromRegole]);

    const mergedPageLabels = useMemo<Record<number, PageLabel>>(
        () => ({
            ...pageLabelsFromRegole,
            ...pageLabels,
        }),
        [pageLabels, pageLabelsFromRegole],
    );

    // Ref always-fresh per useCallback (evita chiusure stale in onPageDrop)
    const mergedPageLabelsRef = useRef(mergedPageLabels);
    mergedPageLabelsRef.current = mergedPageLabels;

    useEffect(() => {
        if (!canaleSelezionato || savedLayout === undefined) return;

        const savedDivision = savedLayout?.divisioni?.[canaleSelezionato.id];
        const hydrationKey = `${canaleSelezionato.id}:${savedDivision?.updatedAt ?? "empty"}:${JSON.stringify(pagesFromRegole)}`;
        if (hydratedDivisionRef.current === hydrationKey) {
            if (divisioneCollegataRef.current === canaleSelezionato) return;
            divisioneCollegataRef.current = canaleSelezionato;
            // La lista è cambiata con il menabò aperto: si ricollega quello che c'è in pagina, comprese
            // le modifiche non salvate e i passi di Annulla e Ripeti
            const ricollega = (elementi: PlacedItem[]) =>
                ricollegaElementiSalvati(elementi, canaleSelezionato, campiIdentita ?? []);
            const ricollegati = ricollega(itemsRef.current);
            const ricollegaPasso = (passo: CanvasSnapshot): CanvasSnapshot => ({ ...passo, items: ricollega(passo.items) });
            historyRef.current = historyRef.current.map(ricollegaPasso);
            futureRef.current = futureRef.current.map(ricollegaPasso);
            if (referenzeCambiate(itemsRef.current, ricollegati)) setIsDirty(true);
            setItems(ricollegati);
            onHydratedRecordsChange?.(canaleSelezionato.id, ricollegati.map(item => ({
                sourceKey: item.sourceKey,
                recordKeys: item.recordKeys,
            })));
            return;
        }
        hydratedDivisionRef.current = hydrationKey;
        divisioneCollegataRef.current = canaleSelezionato;
        // La cronologia riparte da zero: non c'è più uno spostamento da annullare
        setEsitoSpostamento(null);

        if (!savedDivision) {
            setItems([]);
            setPageLabels({});
            setPageMaxOverrides({});
            setHiddenRegoleLabelPages({});
            setPageNotes({});
            setPageCount(Math.max(pagesFromRegole.length, 1));
            setSelectedId(null);
            setIsDirty(false);
            historyRef.current = [];
            futureRef.current = [];
            setCanUndo(false);
            setCanRedo(false);
            onHydratedRecordsChange?.(canaleSelezionato.id, []);
            return;
        }

        // Deserializza e merga gli slice dello stesso gruppo in un singolo PlacedItem.
        // I salvataggi esistenti serializzano i gruppi per pagina (uno slice per pagina),
        // ma items deve contenere UN item per gruppo: paginatePlacedItems gestisce lo split.
        const rawRestoredItems: PlacedItem[] = savedDivision.pages.flatMap(page =>
            page.groups.map(group => ({
                id: group.id,
                groupId: group.groupId,
                pageIndex: page.pageIndex,
                label: group.label,
                records: group.records,
                recordKeys: group.recordKeys,
                colorIdx: group.colorIdx,
                sourceKey: group.sourceKey,
                ...(group.unioneId ? { unioneId: group.unioneId } : {}),
                ...(group.oltreMassimo ? { oltreMassimo: true } : {}),
            }))
        );
        const groupMergeMap = new Map<string, PlacedItem>();
        for (const item of rawRestoredItems) {
            const existing = groupMergeMap.get(item.groupId);
            if (!existing) {
                groupMergeMap.set(item.groupId, item);
            } else {
                groupMergeMap.set(item.groupId, {
                    ...existing,
                    records: [...existing.records, ...item.records],
                    recordKeys: [...existing.recordKeys, ...item.recordKeys],
                });
            }
        }
        // Le chiavi salvate sono posizionali: si ricollegano alle referenze come arrivano oggi
        // (ordinamento merceologico, gruppi cambiati), così l'elenco dei gruppi non le ripropone.
        const savedItems = Array.from(groupMergeMap.values());
        const restoredItems = ricollegaElementiSalvati(
            savedItems,
            canaleSelezionato,
            campiIdentita ?? [],
        );
        const restoredLabels = Object.fromEntries(
            savedDivision.pages
                .filter(page => page.label && page.label.source !== "regole")
                .map(page => [page.pageIndex, {
                    text: page.label!.text,
                    colorIdx: page.label!.colorIdx,
                }] as const)
        );
        const restoredMaxOverrides = Object.fromEntries(
            savedDivision.pages
                .filter(page => typeof page.referenzePerPagina === "number" && page.referenzePerPagina > 0)
                .map(page => [page.pageIndex, Math.floor(page.referenzePerPagina!)] as const)
        );
        const restoredHiddenRegoleLabels = Object.fromEntries(
            savedDivision.pages
                .filter(page => page.regoleLabelHidden)
                .map(page => [page.pageIndex, true] as const)
        );
        const restoredNotes: Record<number, PageNote[]> = {};
        savedDivision.pages.forEach(page => {
            const arr: PageNote[] = [];
            if (Array.isArray(page.notes)) {
                page.notes.forEach(n => {
                    if (notaConTesto(n)) arr.push({ id: n.id || makeNoteId(), text: n.text });
                });
            } else if (typeof page.note === "string" && page.note.trim()) {
                // Migrazione dalla vecchia singola nota.
                arr.push({ id: makeNoteId(), text: page.note });
            }
            if (arr.length > 0) restoredNotes[page.pageIndex] = arr;
        });

        setItems(restoredItems);
        setPageLabels(restoredLabels);
        setPageMaxOverrides(restoredMaxOverrides);
        setHiddenRegoleLabelPages(restoredHiddenRegoleLabels);
        setPageNotes(restoredNotes);
        setPageCount(Math.max(savedDivision.pageCount || pagesFromRegole.length || 1, 1));
        setSelectedId(null);
        // Con una lista aggiornata il menabò salvato ha ancora i dati vecchi: va salvato di nuovo
        setIsDirty(referenzeCambiate(savedItems, restoredItems));
        historyRef.current = [];
        futureRef.current = [];
        setCanUndo(false);
        setCanRedo(false);
        onHydratedRecordsChange?.(
            canaleSelezionato.id,
            restoredItems.map(item => ({
                sourceKey: item.sourceKey,
                recordKeys: item.recordKeys,
            }))
        );
    }, [campiIdentita, canaleSelezionato, onHydratedRecordsChange, pagesFromRegole, savedLayout]);

    // Zoom adattivo: finché l'utente non zooma manualmente, lo zoom segue il fit-to-width
    // (mai oltre lo 0.82 di default). Lo zoom manuale resta libero: oltre il fit il
    // workspace scorre in orizzontale, così i contenuti piccoli si possono ingrandire.
    const fitZoom = workspaceWidth > 0
        ? Math.max(0.2, (workspaceWidth - 2 * PAGE_GAP) / DOC_W)
        : 0.82;
    const autoZoom = Math.min(0.82, fitZoom);
    const scale = zoom;
    const scaledW = DOC_W * scale;
    const scaledH = DOC_H * scale;
    // Doppia pagina affiancata solo se lo spread ci sta al fit; la scelta non dipende
    // dallo zoom manuale, così su desktop zoomare non cambia la disposizione (come prima)
    const isSingleColumn = workspaceWidth > 0 && workspaceWidth < 2 * DOC_W * autoZoom + 3 * PAGE_GAP;

    useEffect(() => {
        if (!isZoomManual) setZoom(+autoZoom.toFixed(2));
    }, [autoZoom, isZoomManual]);
    const pageRows = useMemo(
        () => isSingleColumn
            ? Array.from({ length: effectivePageCount }, (_, pageIdx) => [pageIdx])
            : buildPageRows(effectivePageCount),
        [effectivePageCount, isSingleColumn],
    );

    const changeZoom = useCallback((delta: number) => {
        setIsZoomManual(true);
        setZoom(z => +Math.min(2, Math.max(0.3, z + delta)).toFixed(2));
    }, []);

    // Reset = torna allo zoom adattivo (il fit-to-width riprende il controllo)
    const resetZoom = useCallback(() => {
        setIsZoomManual(false);
    }, []);

    // Osserva la larghezza del workspace: quando lo spazio non basta (pannelli aperti,
    // finestra stretta, mobile) le pagine si adattano automaticamente senza overflow.
    useEffect(() => {
        const el = workspaceRef.current;
        if (!el) return;
        const observer = new ResizeObserver(entries => {
            setWorkspaceWidth(entries[0]?.contentRect.width ?? 0);
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const isMod = e.metaKey || e.ctrlKey;

            if (!isMod) return;

            const zoomIn =
                e.key === "+" ||
                e.key === "=" ||
                e.code === "NumpadAdd";

            const zoomOut =
                e.key === "-" ||
                e.code === "NumpadSubtract";

            const zoomReset =
                e.key === "0" ||
                e.code === "Digit0" ||
                e.code === "Numpad0";

            if (!zoomIn && !zoomOut && !zoomReset) return;

            e.preventDefault();
            e.stopPropagation();

            if (zoomIn) changeZoom(0.1);
            if (zoomOut) changeZoom(-0.1);
            if (zoomReset) resetZoom();
        };

        window.addEventListener("keydown", onKeyDown, true);

        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
        };
    }, [changeZoom, resetZoom]);

    const pagination = useMemo(
        () => paginatePlacedItems(items, effectivePageCount || 1, mergedPageLabels, getMaxCellsForPage),
        [effectivePageCount, getMaxCellsForPage, items, mergedPageLabels],
    );
    const paginated = pagination.pages;
    const pagineOltre = useMemo(
        () => pagineOltreIlMassimo(paginated, getMaxCellsForPage),
        [getMaxCellsForPage, paginated],
    );
    const selectedItem = useMemo(
        () => items.find(item => item.id === selectedId) ?? null,
        [items, selectedId],
    );
    const selectedPreviewItems = useMemo(
        () => selectedItem
            ? referenzeDellaPagina(paginated, selectedItem.groupId, selectedPageIndex).map(getRecordPreview)
            : [],
        [paginated, selectedItem, selectedPageIndex],
    );

    const copyCodiciTimeoutRef = useRef<number | null>(null);

    const handleCopiaCodici = useCallback(() => {
        const codici = selectedPreviewItems
            .map(item => item.codice)
            .filter(codice => codice && codice !== "-");
        if (codici.length === 0) return;

        void copiaNegliAppunti(codici.join("\n")).then(riuscita => {
            if (!riuscita) {
                setCodiciCopiati(false);
                return;
            }
            setCodiciCopiati(true);
            if (copyCodiciTimeoutRef.current) window.clearTimeout(copyCodiciTimeoutRef.current);
            copyCodiciTimeoutRef.current = window.setTimeout(() => setCodiciCopiati(false), 1500);
        });
    }, [selectedPreviewItems]);
    const selectedGroupPagesLabel = useMemo(() => {
        if (!selectedItem) return "-";
        const pages = pagineDelGruppo(paginated, selectedItem.groupId);

        if (pages.length === 0) return String(selectedItem.pageIndex + 1);
        if (pages.length === 1) return String(pages[0]);

        const isContinuous = pages.every((page, index) => index === 0 || page === pages[index - 1] + 1);
        const groupPages = isContinuous ? `${pages[0]}-${pages[pages.length - 1]}` : pages.join(", ");
        const selectedPage = selectedPageIndex === null ? null : selectedPageIndex + 1;
        return selectedPage !== null && pages.includes(selectedPage) ? `${selectedPage} di ${groupPages}` : groupPages;
    }, [paginated, selectedItem, selectedPageIndex]);
    const selectedColor = selectedItem
        ? PALETTE[selectedItem.colorIdx % PALETTE.length]
        : PALETTE[0];

    // I20-1255: unione di gruppi in un solo ordine merceologico (solo se la libreria agenzia la dichiara).
    const [gruppiDaUnire, setGruppiDaUnire] = useState<string[]>([]);
    useEffect(() => { setGruppiDaUnire([]); }, [selectedId]);
    // Un'unione rimasta con un solo gruppo (l'altro è stato tolto dal menabò) si scioglie da sola.
    useEffect(() => {
        const normalizzati = normalizzaUnioni(items);
        if (normalizzati.some((item, i) => item !== items[i])) setItems(normalizzati);
    }, [items]);
    const unioneDelSelezionato = selectedItem?.unioneId;
    // Task 17ac016e: «Unione 1», «Unione 2»… su ogni gruppo unito.
    const numeriUnione = useMemo(() => numeroDelleUnioni(items), [items]);
    // Passando sopra una scheda unita (o selezionandola) si illuminano tutti i gruppi della sua unione, su ogni pagina.
    const [unioneSottoIlPuntatore, setUnioneSottoIlPuntatore] = useState<string | null>(null);
    const unioneInEvidenza = unioneSottoIlPuntatore ?? unioneDelSelezionato ?? null;
    const gruppiUnitiAlSelezionato = useMemo(
        () => gruppiDellUnione(items, unioneDelSelezionato),
        [items, unioneDelSelezionato],
    );
    const gruppiUnibili = useMemo(() => {
        if (!selectedItem) return [];
        const visti = new Set<string>([selectedItem.groupId]);
        return items.filter(item => {
            if (visti.has(item.groupId) || item.records.length === 0) return false;
            visti.add(item.groupId);
            return true;
        });
    }, [items, selectedItem]);
    const [ricercaUnione, setRicercaUnione] = useState("");
    useEffect(() => { setRicercaUnione(""); }, [selectedId]);
    const gruppiUnibiliVisibili = useMemo(
        () => filtraGruppiUnibili(gruppiUnibili, ricercaUnione, new Set(gruppiDaUnire)),
        [gruppiUnibili, ricercaUnione, gruppiDaUnire],
    );
    const unioneRef = useRef<HTMLDivElement | null>(null);
    // Ctrl/Cmd+clic su un gruppo in pagina: lo spunta nell'elenco dell'unione e lo mostra (I20-1267).
    const spuntaPerUnione = useCallback((groupId: string): boolean => {
        if (!unioneGruppi || !selectedItem || groupId === selectedItem.groupId) return false;
        if (unioneDelSelezionato && items.some(item => item.groupId === groupId && item.unioneId === unioneDelSelezionato)) return false;
        setGruppiDaUnire(prev => alternaGruppoDaUnire(prev, groupId));
        setRicercaUnione("");
        // L'elenco sta nella scheda dell'unione: la si apre perché il gruppo spuntato si veda.
        setSchedaAnteprima("unione");
        setIsPreviewPanelOpen(true);
        requestAnimationFrame(() => {
            unioneRef.current?.querySelector(`[data-gruppo-unibile="${CSS.escape(groupId)}"]`)?.scrollIntoView({ block: "nearest" });
        });
        return true;
    }, [items, selectedItem, unioneDelSelezionato, unioneGruppi]);
    const uniscigruppiScelti = useCallback(() => {
        if (!selectedItem || gruppiDaUnire.length === 0) return;
        pushHistory();
        setItems(prev => unisciGruppi(prev, [selectedItem.groupId, ...gruppiDaUnire], nuovoUnioneId()));
        setGruppiDaUnire([]);
        markDirty();
    }, [gruppiDaUnire, markDirty, pushHistory, selectedItem]);
    const sciogliUnioneSelezionata = useCallback(() => {
        if (!unioneDelSelezionato) return;
        pushHistory();
        setItems(prev => sciogliUnione(prev, unioneDelSelezionato));
        markDirty();
    }, [markDirty, pushHistory, unioneDelSelezionato]);

    useEffect(() => {
        if (selectedId) setIsPreviewPanelOpen(true);
    }, [selectedId]);

    const notifyRemoved = useCallback(
        (removedRecords: CanvasRecordsPayload[]) => {
            const grouped = new Map<string, Set<string>>();
            removedRecords.forEach(({ sourceKey, recordKeys }) => {
                if (!sourceKey) return;
                const keys = grouped.get(sourceKey) ?? new Set<string>();
                recordKeys.forEach(key => {
                    if (key) keys.add(key);
                });
                if (keys.size > 0) grouped.set(sourceKey, keys);
            });

            const payload = Array.from(grouped.entries()).map(([sourceKey, keys]) => ({
                sourceKey,
                recordKeys: Array.from(keys),
            }));
            if (payload.length > 0) onCanvasItemsRemoved?.(payload);
        },
        [onCanvasItemsRemoved],
    );

    const removeRecordKeysFromItems = useCallback((recordKeys: Set<string>) => {
        if (recordKeys.size === 0) return;
        setItems(prev => prev.flatMap(item => {
            const nextRecords = item.records.filter((_, idx) => !recordKeys.has(item.recordKeys[idx]));
            const nextRecordKeys = item.recordKeys.filter(key => !recordKeys.has(key));
            if (nextRecordKeys.length === 0) return [];
            return [{
                ...item,
                records: nextRecords,
                recordKeys: nextRecordKeys,
            }];
        }));
    }, []);

    const removePageAtIndex = useCallback((pageIndex: number) => {
        pushHistory();
        const removedSlices = paginated[pageIndex] ?? [];
        const removedKeys = new Set(removedSlices.flatMap(item => item.recordKeys));

        notifyRemoved(removedSlices.map(item => ({
            sourceKey: item.sourceKey,
            recordKeys: item.recordKeys,
        })));
        removeRecordKeysFromItems(removedKeys);
        // Rinumera le pagine successive (speculare a insertPageAt): gli item che iniziano DOPO la
        // pagina rimossa scalano di 1. Senza questo, eliminando una pagina in mezzo a pagine piene,
        // gli item restano a pageIndex > rimosso → lastTouchedPage non scende → requiredPageCount
        // fa rimbalzare su il conteggio e la pagina non viene di fatto eliminata.
        setItems(prev => prev.map(item =>
            item.pageIndex > pageIndex ? { ...item, pageIndex: item.pageIndex - 1 } : item
        ));
        setPageLabels(prev => {
            const next: Record<number, PageLabel> = {};
            Object.entries(prev).forEach(([k, v]) => { const i = Number(k); if (i === pageIndex) return; next[i > pageIndex ? i - 1 : i] = v; });
            return next;
        });
        setHiddenRegoleLabelPages(prev => {
            const next: Record<number, true> = {};
            Object.entries(prev).forEach(([k, v]) => { const i = Number(k); if (i === pageIndex) return; next[i > pageIndex ? i - 1 : i] = v; });
            return next;
        });
        setPageMaxOverrides(prev => {
            const next: Record<number, number> = {};
            Object.entries(prev).forEach(([k, v]) => { const i = Number(k); if (i === pageIndex) return; next[i > pageIndex ? i - 1 : i] = v; });
            return next;
        });
        setPageNotes(prev => {
            const next: Record<number, PageNote[]> = {};
            Object.entries(prev).forEach(([k, v]) => { const i = Number(k); if (i === pageIndex) return; next[i > pageIndex ? i - 1 : i] = v; });
            return next;
        });
        setOpenNotesPage(null);
        setSelectedId(prev => {
            if (removedSlices.some(item => item.id === prev)) return null;
            return prev;
        });
        setPageCount(prev => Math.max(1, prev - 1));
        setPendingPageRemoval(null);
        markDirty();
    }, [markDirty, notifyRemoved, paginated, pushHistory, removeRecordKeysFromItems]);

    const decreasePageCount = useCallback(() => {
        if (effectivePageCount <= 1) return;

        const removedPageIndex = effectivePageCount - 1;
        const removedSlices = paginated[removedPageIndex] ?? [];
        const referenceCount = removedSlices.reduce((sum, item) => sum + item.records.length, 0);
        const hasLabel = !!mergedPageLabels[removedPageIndex];

        if (referenceCount > 0 || hasLabel) {
            setPendingPageRemoval({
                pageIndex: removedPageIndex,
                referenceCount,
                hasLabel,
            });
            return;
        }

        removePageAtIndex(removedPageIndex);
    }, [effectivePageCount, mergedPageLabels, paginated, removePageAtIndex]);

    // I20-1256: applica il numero di pagine scritto a mano. Togliendo, spariscono le ultime pagine
    // con referenze, etichette e note: le referenze tornano disponibili, le etichette delle regole
    // si nascondono (altrimenti le pagine si ricreerebbero da sole per tenerle).
    const applyPageCount = useCallback((nuove: number) => {
        if (nuove === effectivePageCount || nuove < 1) return;
        pushHistory();
        if (nuove > effectivePageCount) {
            setPageCount(nuove);
            markDirty();
            return;
        }

        const removedSlices = paginated.slice(nuove).flat();
        notifyRemoved(removedSlices.map(item => ({
            sourceKey: item.sourceKey,
            recordKeys: item.recordKeys,
        })));
        removeRecordKeysFromItems(new Set(removedSlices.flatMap(item => item.recordKeys)));
        setItems(prev => prev.filter(item => !(item.records.length === 0 && item.pageIndex >= nuove)));
        const soloPrima = <T,>(prev: Record<number, T>) =>
            Object.fromEntries(Object.entries(prev).filter(([k]) => Number(k) < nuove)) as Record<number, T>;
        setPageLabels(soloPrima);
        setPageMaxOverrides(soloPrima);
        setPageNotes(soloPrima);
        setHiddenRegoleLabelPages(prev => {
            const next = { ...prev };
            pagesFromRegole.forEach((p, idx) => { if (idx >= nuove && p.etichetta) next[idx] = true; });
            return next;
        });
        setOpenNotesPage(prev => (prev !== null && prev >= nuove ? null : prev));
        setSelectedId(prev => (removedSlices.some(item => item.id === prev) ? null : prev));
        setPageCount(nuove);
        markDirty();
    }, [effectivePageCount, markDirty, notifyRemoved, pagesFromRegole, paginated, pushHistory, removeRecordKeysFromItems]);

    const confermaTestoPagine = useCallback(() => {
        const scritto = testoPagine;
        const annullato = annullaTestoPagineRef.current;
        annullaTestoPagineRef.current = false;
        setTestoPagine(null);
        if (annullato || scritto === null || !pagineAMano) return;
        const cambio = cambioNumeroPagine(
            effectivePageCount, scritto, paginated, mergedPageLabels, pagineAMano.conferma_da_pagine_tolte);
        if (!cambio) return;
        if (cambio.chiediConferma) { setPendingPageCountChange(cambio); return; }
        applyPageCount(cambio.a);
    }, [applyPageCount, effectivePageCount, mergedPageLabels, pagineAMano, paginated, testoPagine]);

    const insertPageAt = useCallback((insertIdx: number) => {
        pushHistory();
        setItems(prev => prev.map(item =>
            item.pageIndex >= insertIdx ? { ...item, pageIndex: item.pageIndex + 1 } : item
        ));
        setPageLabels(prev => {
            const next: Record<number, PageLabel> = {};
            Object.entries(prev).forEach(([k, v]) => { const i = Number(k); next[i >= insertIdx ? i + 1 : i] = v; });
            return next;
        });
        setPageMaxOverrides(prev => {
            const next: Record<number, number> = {};
            Object.entries(prev).forEach(([k, v]) => { const i = Number(k); next[i >= insertIdx ? i + 1 : i] = v; });
            return next;
        });
        setHiddenRegoleLabelPages(prev => {
            const next: Record<number, true> = {};
            Object.entries(prev).forEach(([k, v]) => { const i = Number(k); next[i >= insertIdx ? i + 1 : i] = v; });
            return next;
        });
        setPageNotes(prev => {
            const next: Record<number, PageNote[]> = {};
            Object.entries(prev).forEach(([k, v]) => { const i = Number(k); next[i >= insertIdx ? i + 1 : i] = v; });
            return next;
        });
        setOpenNotesPage(null);
        setPageCount(prev => prev + 1);
        markDirty();
    }, [markDirty, pushHistory]);

    // ── Spostamento di un gruppo già collocato ───────────────────────────
    /** Come diventa la pagina se il gruppo ci si sposta: gli altri gruppi si contano senza di lui. */
    const previsioneSuPagina = useCallback((groupId: string, pageIndex: number) => {
        const altri = paginatePlacedItems(
            items.filter(item => item.groupId !== groupId), effectivePageCount || 1, mergedPageLabels, getMaxCellsForPage);
        return prevediSpostamento({
            usate: (altri.pages[pageIndex] ?? []).reduce((somma, item) => somma + item.records.length, 0),
            massimo: getMaxCellsForPage(pageIndex),
            referenze: items.reduce((somma, item) => item.groupId === groupId ? somma + item.records.length : somma, 0),
            restaSullaPagina: spostaOltreMassimo,
        });
    }, [effectivePageCount, getMaxCellsForPage, items, mergedPageLabels, spostaOltreMassimo]);

    /**
     * Il gruppo parte già da questa pagina e spostarcelo non ne porterebbe altre referenze. Se invece la
     * pagina ne ha solo una parte per mancanza di posto, dove si può superare il massimo ci torna intero.
     */
    const giaSullaPagina = useCallback((groupId: string, pageIndex: number) => {
        if (primaPaginaDelGruppo(paginated, groupId) !== pageIndex) return false;
        const presenti = (paginated[pageIndex] ?? [])
            .reduce((somma, porzione) => porzione.groupId === groupId ? somma + porzione.records.length : somma, 0);
        return presenti >= previsioneSuPagina(groupId, pageIndex).sullaPagina;
    }, [paginated, previsioneSuPagina]);

    const spostaGruppoSuPagina = useCallback((groupId: string, pageIndex: number) => {
        // Le pagine con etichetta sono bloccate, come per i gruppi trascinati dalla colonna
        if (mergedPageLabels[pageIndex]) return;
        if (giaSullaPagina(groupId, pageIndex)) return;
        const { diTroppo } = previsioneSuPagina(groupId, pageIndex);
        const spostati = spostaGruppo(items, groupId, pageIndex, diTroppo > 0);
        if (!spostati) return;
        const nuova = paginatePlacedItems(spostati, effectivePageCount || 1, mergedPageLabels, getMaxCellsForPage);
        const arrivo = pagineDelGruppo(nuova.pages, groupId);
        const primaPagina = arrivo.length > 0 ? arrivo[0] - 1 : pageIndex;

        pushHistory();
        setItems(spostati);
        // Subito le pagine che servono: il gruppo si deve poter portare in vista appena disegnato
        setPageCount(prev => Math.max(prev, nuova.requiredPageCount));
        // L'anteprima segue il gruppo selezionato sulla pagina nuova
        if (spostati.some(item => item.groupId === groupId && item.id === selectedId)) setSelectedPageIndex(primaPagina);
        setEsitoSpostamento({
            groupId,
            pageIndex: primaPagina,
            riscontro: messaggioSpostato({
                nome: spostati.find(item => item.groupId === groupId)?.label ?? "Gruppo",
                da: pagineDelGruppo(paginated, groupId),
                scelta: pageIndex + 1,
                a: arrivo,
                diTroppo,
            }),
        });
        markDirty();
    }, [effectivePageCount, getMaxCellsForPage, giaSullaPagina, items, markDirty, mergedPageLabels, paginated, previsioneSuPagina, pushHistory, selectedId]);

    const onPlacedDragStart = useCallback((e: React.DragEvent, payload: PlacedDragPayload) => {
        e.stopPropagation();
        e.dataTransfer.setData(DRAG_TYPE_PLACED, JSON.stringify(payload));
        e.dataTransfer.effectAllowed = "move";
        // Lo stato cambia al primo passaggio su una pagina: ridisegnare la scheda qui la mostrerebbe
        // già attenuata nell'immagine che segue il puntatore
        gruppoTrascinatoRef.current = payload.groupId;
    }, []);

    const fineTrascinamento = useCallback(() => {
        gruppoTrascinatoRef.current = null;
        setGruppoTrascinato(null);
        setPaginaDiArrivo(null);
    }, []);

    const riscontroTrascinamento = useMemo<Riscontro | null>(() => {
        const gruppo = items.find(item => item.groupId === gruppoTrascinato);
        if (!gruppo) return null;
        const trascinato = { nome: gruppo.label, referenze: gruppo.records.length };
        if (paginaDiArrivo === null) return messaggioTrascinamento(trascinato, null);
        const pagina = paginaDiArrivo + 1;
        const etichetta = mergedPageLabels[paginaDiArrivo]?.text;
        if (etichetta) return messaggioTrascinamento(trascinato, { pagina, etichetta });
        if (giaSullaPagina(gruppo.groupId, paginaDiArrivo)) return messaggioTrascinamento(trascinato, { pagina, giaQui: true });
        return messaggioTrascinamento(trascinato, { pagina, previsione: previsioneSuPagina(gruppo.groupId, paginaDiArrivo) });
    }, [giaSullaPagina, gruppoTrascinato, items, mergedPageLabels, paginaDiArrivo, previsioneSuPagina]);

    useEffect(() => {
        if (!esitoSpostamento) return;
        const area = workspaceRef.current;
        const scheda = Array.from(
            area?.querySelectorAll<HTMLElement>(`[data-pagina="${esitoSpostamento.pageIndex + 1}"] [data-gruppo]`) ?? [],
        ).find(elemento => elemento.dataset.gruppo === esitoSpostamento.groupId);
        if (area && scheda && !siVede(scheda, area)) portaInVista(scheda, "center");
        const timer = window.setTimeout(() => setEsitoSpostamento(null), DURATA_ESITO_MS);
        return () => window.clearTimeout(timer);
    }, [esitoSpostamento]);

    const vaiAllaPagina = useCallback((pageIndex: number) => {
        const foglio = workspaceRef.current?.querySelector<HTMLElement>(`[data-pagina="${pageIndex + 1}"]`);
        if (foglio) portaInVista(foglio, "start");
    }, []);

    const chiudiSpostamento = useCallback(() => {
        setGruppoDaSpostare(null);
        setPaginaScelta("");
    }, []);

    // Nella finestra, come diventa la pagina scelta: si legge prima di confermare
    const riscontroPaginaScelta = useMemo<Riscontro | null>(() => {
        const gruppo = items.find(item => item.groupId === gruppoDaSpostare?.groupId);
        if (!gruppo || paginaScelta === "") return null;
        return messaggioTrascinamento(
            { nome: gruppo.label, referenze: gruppo.records.length },
            { pagina: Number(paginaScelta) + 1, previsione: previsioneSuPagina(gruppo.groupId, Number(paginaScelta)) },
        );
    }, [gruppoDaSpostare, items, paginaScelta, previsioneSuPagina]);

    const confermaSpostamento = useCallback(() => {
        if (gruppoDaSpostare && paginaScelta !== "") spostaGruppoSuPagina(gruppoDaSpostare.groupId, Number(paginaScelta));
        chiudiSpostamento();
    }, [chiudiSpostamento, gruppoDaSpostare, paginaScelta, spostaGruppoSuPagina]);

    // ── Drop ─────────────────────────────────────────────────────────────
    const onPageDrop = useCallback(
        (e: React.DragEvent<HTMLDivElement>, pageIndex: number) => {
            e.preventDefault();
            // Il gruppo spostato si ridisegna sull'altra pagina: il suo onDragEnd può non arrivare
            fineTrascinamento();

            const placedRaw = e.dataTransfer.getData(DRAG_TYPE_PLACED);
            if (placedRaw) {
                try {
                    const p: PlacedDragPayload = JSON.parse(placedRaw);
                    if (p.pageIndex !== pageIndex) spostaGruppoSuPagina(p.groupId, pageIndex);
                } catch {
                    // Dati di trascinamento non leggibili: il gruppo resta dov'era
                }
                return;
            }

            const labelRaw = e.dataTransfer.getData(DRAG_TYPE_LABEL);
            if (labelRaw) {
                try {
                    pushHistory();
                    const p: LabelDragPayload = JSON.parse(labelRaw);
                    setPageLabels(prev => ({
                        ...prev,
                        [pageIndex]: { text: p.text.trim() || "Etichetta", colorIdx: p.colorIdx },
                    }));
                    markDirty();
                } catch { }
                return;
            }

            // Nota di pagina: promemoria, non contenuto stampabile. Ammessa anche su pagine
            // bloccate da etichetta (è solo un'annotazione). Ogni drop aggiunge una nuova nota
            // vuota e apre il pannello; il testo si scrive lì.
            if (e.dataTransfer.types.includes(DRAG_TYPE_NOTE)) {
                pushHistory();
                setPageNotes(prev => ({
                    ...prev,
                    [pageIndex]: [...(prev[pageIndex] ?? []), { id: makeNoteId(), text: "" }],
                }));
                setOpenNotesPage(pageIndex);
                markDirty();
                return;
            }

            // Le pagine con etichetta sono bloccate: non accettano nuovi gruppi
            if (mergedPageLabelsRef.current[pageIndex]) return;

            const sidebarRaw = e.dataTransfer.getData(DRAG_TYPE_SIDEBAR);
            if (sidebarRaw) {
                try {
                    pushHistory();
                    const p: SidebarDragPayload = JSON.parse(sidebarRaw);
                    const groupId = `group-${Date.now()}`;
                    const label = p.valore_campo || p.nome_campo || "-";
                    const payloadRecordKeys = p.recordKeys?.length === p.records.length
                        ? p.recordKeys
                        : p.records.map((_, idx) => JSON.stringify([p.sourceKey, idx]));

                    // Pre-calcola maxPageUsed usando itemsRef (non il prev dello setState)
                    // per espandere pageCount subito, evitando un flash visivo tra il render
                    // del nuovo item e l'effetto di auto-espansione a riga ~977.
                    // L'item viene salvato come singolo PlacedItem (non pre-splittato):
                    // paginatePlacedItems gestisce la distribuzione visiva su più pagine.
                    // Questo evita la desincronizzazione quando il max-per-pagina cambia.
                    const basePagination = paginatePlacedItems(
                        itemsRef.current,
                        effectivePageCount || 1,
                        mergedPageLabelsRef.current,
                        getMaxCellsForPage,
                    );
                    const usageMap = new Map<number, number>(
                        basePagination.pages.map((pageItems, idx) => [
                            idx,
                            pageItems.reduce((sum, item) => sum + item.records.length, 0),
                        ]),
                    );
                    let maxPageUsed = pageIndex;
                    let curPage = pageIndex;
                    let recordIdx = 0;
                    while (recordIdx < p.records.length) {
                        while (mergedPageLabelsRef.current[curPage]) curPage++;
                        const maxCells = getMaxCellsForPage(curPage);
                        const usedCells = usageMap.get(curPage) ?? 0;
                        if (usedCells >= maxCells) { curPage++; continue; }
                        const take = Math.min(maxCells - usedCells, p.records.length - recordIdx);
                        if (take <= 0) { curPage++; continue; }
                        usageMap.set(curPage, usedCells + take);
                        maxPageUsed = Math.max(maxPageUsed, curPage);
                        recordIdx += take;
                    }

                    setItems(prev => [...prev, {
                        id: `${groupId}-p${pageIndex}`,
                        groupId,
                        pageIndex,
                        label,
                        records: p.records,
                        recordKeys: payloadRecordKeys,
                        colorIdx: p.colorIdx,
                        sourceKey: p.sourceKey,
                    }]);
                    setPageCount(prev => Math.max(prev, maxPageUsed + 1));
                    markDirty();

                    onSidebarItemPlaced?.({
                        sourceKey: p.sourceKey,
                        recordKeys: payloadRecordKeys,
                    });
                    setSelectedId(null);
                } catch { }
                return;
            }
        },
        [effectivePageCount, fineTrascinamento, getMaxCellsForPage, markDirty, onSidebarItemPlaced, pushHistory, spostaGruppoSuPagina],
    );

    const onWorkspaceWheel = useCallback((e: React.WheelEvent) => {
        if (!e.ctrlKey && !e.metaKey) return;

        changeZoom(e.deltaY < 0 ? 0.08 : -0.08);
    }, [changeZoom]);

    const onWorkspacePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        if (toolMode !== "pan" || e.button !== 0) return;
        const target = e.target as HTMLElement;
        if (target.closest("button, input, textarea, select")) return;

        e.preventDefault();
        panStateRef.current = {
            active: true,
            startX: e.clientX,
            startY: e.clientY,
            scrollLeft: e.currentTarget.scrollLeft,
            scrollTop: e.currentTarget.scrollTop,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        setIsPanning(true);
        setSelectedId(null);
    }, [toolMode]);

    const onWorkspacePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        if (!panStateRef.current.active) return;
        const dx = e.clientX - panStateRef.current.startX;
        const dy = e.clientY - panStateRef.current.startY;
        e.currentTarget.scrollLeft = panStateRef.current.scrollLeft - dx;
        e.currentTarget.scrollTop = panStateRef.current.scrollTop - dy;
    }, []);

    const stopWorkspacePan = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
        if (!panStateRef.current.active) return;
        panStateRef.current.active = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
        }
        setIsPanning(false);
    }, []);

    // ── Keyboard shortcuts ────────────────────────────────────────────────
    const deleteSelected = useCallback(() => {
        if (!selectedId) return;
        pushHistory();
        markDirty();
        const removedItem = items.find(i => i.id === selectedId);
        notifyRemoved(removedItem ? [{
            sourceKey: removedItem.sourceKey,
            recordKeys: removedItem.recordKeys,
        }] : []);
        setItems(prev => prev.filter(i => i.id !== selectedId));
        setSelectedId(null);
    }, [items, markDirty, notifyRemoved, pushHistory, selectedId]);

    const removePageLabel = useCallback((pageIndex: number) => {
        pushHistory();
        markDirty();
        setPageLabels(prev => {
            const next = { ...prev };
            delete next[pageIndex];
            return next;
        });
        if (pagesFromRegole[pageIndex]?.etichetta) {
            setHiddenRegoleLabelPages(prev => ({
                ...prev,
                [pageIndex]: true,
            }));
        }
    }, [markDirty, pagesFromRegole, pushHistory]);



    // Aggiunge una nuova nota vuota alla pagina e apre il pannello (usato dal pulsante "+").
    const addPageNote = useCallback((pageIndex: number) => {
        pushHistory();
        setPageNotes(prev => ({
            ...prev,
            [pageIndex]: [...(prev[pageIndex] ?? []), { id: makeNoteId(), text: "" }],
        }));
        setOpenNotesPage(pageIndex);
        markDirty();
    }, [markDirty, pushHistory]);

    // Aggiorna il testo di una singola nota mentre l'utente scrive (undo già spinto alla creazione).
    const updatePageNote = useCallback((pageIndex: number, noteId: string, text: string) => {
        setPageNotes(prev => ({
            ...prev,
            [pageIndex]: (prev[pageIndex] ?? []).map(n => (n.id === noteId ? { ...n, text } : n)),
        }));
        markDirty();
    }, [markDirty]);

    // Nota di cui si sta chiedendo la conferma di eliminazione (una nota con testo non si toglie al primo clic).
    const [confermaEliminaNota, setConfermaEliminaNota] = useState<string | null>(null);
    const removePageNote = useCallback((pageIndex: number, noteId: string) => {
        pushHistory();
        setPageNotes(prev => {
            const arr = (prev[pageIndex] ?? []).filter(n => n.id !== noteId);
            const next = { ...prev };
            if (arr.length > 0) next[pageIndex] = arr;
            else delete next[pageIndex];
            return next;
        });
        markDirty();
    }, [markDirty, pushHistory]);

    // Chiude il pannello; scarta le note rimaste vuote (niente post-it senza testo).
    const closeNotesPanel = useCallback((pageIndex: number) => {
        setOpenNotesPage(prev => (prev === pageIndex ? null : prev));
        setPageNotes(prev => {
            const arr = (prev[pageIndex] ?? []).filter(notaConTesto);
            const next = { ...prev };
            if (arr.length > 0) next[pageIndex] = arr;
            else delete next[pageIndex];
            return next;
        });
    }, []);

    const removePlacedLabel = useCallback((itemId: string) => {
        pushHistory();
        markDirty();
        const removedItem = items.find(item => item.id === itemId);
        notifyRemoved(removedItem ? [{
            sourceKey: removedItem.sourceKey,
            recordKeys: removedItem.recordKeys,
        }] : []);
        setItems(prev => prev.filter(item => item.id !== itemId));
        setSelectedId(prev => (prev === itemId ? null : prev));
    }, [items, markDirty, notifyRemoved, pushHistory]);

    const handlePageMaxChange = useCallback((pageIndex: number, value: string) => {
        pushHistory();
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) return;
        const nextValue = Math.max(1, Math.floor(parsed));
        setPageMaxOverrides(prev => ({
            ...prev,
            [pageIndex]: nextValue,
        }));
        markDirty();
    }, [markDirty, pushHistory]);

    const clearAllContent = useCallback(() => {
        pushHistory();
        const removedFromItems = items.map(item => ({
            sourceKey: item.sourceKey,
            recordKeys: item.recordKeys,
        }));

        notifyRemoved(removedFromItems);
        setItems([]);
        setPageLabels({});
        setHiddenRegoleLabelPages(() => {
            const next: Record<number, true> = {};
            for (let idx = 0; idx < effectivePageCount; idx++) {
                if (pagesFromRegole[idx]?.etichetta) next[idx] = true;
            }
            return next;
        });
        setPageNotes({});
        setOpenNotesPage(null);
        setSelectedId(null);
        setPendingPageRemoval(null);
        setIsClearAllDialogOpen(false);
        markDirty();
    }, [effectivePageCount, items, markDirty, notifyRemoved, pagesFromRegole, pushHistory]);

    useEffect(() => {
        const fn = (e: KeyboardEvent) => {
            const attivo = document.activeElement;
            // Anche nella barra dell'editor delle note Canc e Annulla non toccano il canvas
            if (attivo?.closest("input, textarea, select, [contenteditable='true'], [role='toolbar']")) return;

            const isMod = e.metaKey || e.ctrlKey;
            const key = e.key.toLowerCase();

            if (isMod && e.key === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
            if (isMod && (e.key === "y" || (e.key === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }

            if (!isMod && key === "v") { e.preventDefault(); setToolMode("select"); return; }
            if (!isMod && key === "h") { e.preventDefault(); setToolMode("pan"); return; }

            if (e.key === "Escape") { setSelectedId(null); return; }
            if (e.key === "Delete" || e.key === "Backspace") deleteSelected();
        };
        window.addEventListener("keydown", fn);
        return () => window.removeEventListener("keydown", fn);
    }, [deleteSelected, redo, undo]);


    useEffect(() => {
        if (!canaleSelezionato) return;
        if (pagination.requiredPageCount <= effectivePageCount) return;
        setPageCount(prev => Math.max(prev, pagination.requiredPageCount));
    }, [canaleSelezionato, effectivePageCount, pagination.requiredPageCount]);

    const currentDivisionLayout = useMemo<MenaboLayoutDivisioneSalvata | null>(() => {
        if (!canaleSelezionato) return null;
        const now = new Date().toISOString();

        return {
            divisionId: canaleSelezionato.id,
            divisionLabel: canaleSelezionato.label,
            pageCount: effectivePageCount,
            updatedAt: now,
            pages: Array.from({ length: effectivePageCount }, (_, pageIndex) => {
                const pageItems = paginated[pageIndex] ?? [];
                const pageLabel = mergedPageLabels[pageIndex];
                const labelSource = pageLabels[pageIndex]
                    ? "manuale"
                    : pageLabelsFromRegole[pageIndex]
                        ? "regole"
                        : undefined;

                return {
                    pageIndex,
                    pageNumber: pageIndex + 1,
                    referenzePerPagina: getMaxCellsForPage(pageIndex),
                    regoleLabelHidden: !!hiddenRegoleLabelPages[pageIndex],
                    notes: (() => {
                        const valid = (pageNotes[pageIndex] ?? []).filter(notaConTesto);
                        return valid.length > 0 ? valid : undefined;
                    })(),
                    label: pageLabel && labelSource
                        ? {
                            text: pageLabel.text,
                            colorIdx: pageLabel.colorIdx,
                            source: labelSource,
                        }
                        : undefined,
                    groups: pageItems.map(item => ({
                        id: item.id,
                        groupId: item.groupId,
                        sourceKey: item.sourceKey,
                        label: item.label,
                        colorIdx: item.colorIdx,
                        recordKeys: item.recordKeys,
                        records: item.records,
                        recordCount: item.records.length,
                        ...(item.unioneId ? { unioneId: item.unioneId } : {}),
                        ...(item.oltreMassimo ? { oltreMassimo: true } : {}),
                    })),
                };
            }),
        };
    }, [canaleSelezionato, effectivePageCount, getMaxCellsForPage, hiddenRegoleLabelPages, mergedPageLabels, pageLabels, pageLabelsFromRegole, pageNotes, paginated]);

    const [isExportingExcel, setIsExportingExcel] = useState(false);
    const [isExportingIndesignJson, setIsExportingIndesignJson] = useState(false);

    const exportMenaboExcel = useCallback(async () => {
        if (!idPromo || !currentDivisionLayout) return;
        setIsExportingExcel(true);
        try {
            const response = await ServerCall.postRaw(`/promo/${idPromo}/export/xlsx`, {
                layout: currentDivisionLayout,
            });
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `menabo_${currentDivisionLayout.divisionLabel.replace(/\s+/g, "_").toLowerCase()}.xlsx`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } finally {
            setIsExportingExcel(false);
        }
    }, [idPromo, currentDivisionLayout]);

    const exportIndesignPluginJson = useCallback(async () => {
        if (!idPromo || !currentDivisionLayout) return;
        setIsExportingIndesignJson(true);
        try {
            const payload = await ServerCall.post<import("../../../lib/types").IndesignPluginExport>(
                `/promo/${idPromo}/export/indesign-json`,
                { layout: currentDivisionLayout },
            );
            downloadJson(payload, "Filtri.json");
        } finally {
            setIsExportingIndesignJson(false);
        }
    }, [currentDivisionLayout, idPromo]);

    const handleSaveLayout = useCallback(async () => {
        if (!currentDivisionLayout || !onSaveLayout) return;
        try {
            await onSaveLayout(currentDivisionLayout);
            setIsDirty(false);
        } catch {
            // La notifica di errore viene gestita dal parent.
        }
    }, [currentDivisionLayout, onSaveLayout]);

    useEffect(() => {
        const el = workspaceRef.current;
        if (!el) return;

        const handleWheel = (e: WheelEvent) => {
            if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
            }
        };

        el.addEventListener("wheel", handleWheel, { passive: false });

        return () => {
            el.removeEventListener("wheel", handleWheel);
        };
    }, []);

    useEffect(() => { onDirtyChange?.(isDirty); }, [isDirty, onDirtyChange]);

    useEffect(() => {
        const handler = (e: BeforeUnloadEvent) => {
            if (!isDirty) return;
            e.preventDefault();
        };
        window.addEventListener("beforeunload", handler);
        return () => window.removeEventListener("beforeunload", handler);
    }, [isDirty]);

    const lockedPageCount = Object.keys(mergedPageLabels).length;
    const hasClearableContent = items.length > 0 || lockedPageCount > 0;

    // ── Render ────────────────────────────────────────────────────────────
    return (
        <div
            className="box flex flex-col overflow-hidden border border-slate-200/80 bg-white"
            style={{ height: "100%" }}
        >
            {/* ── Toolbar ── */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-slate-50/80 px-4 py-3 select-none">
                {/* Base stretta: il titolo si accorcia con i puntini prima che la barra vada a capo */}
                <div className="flex min-w-0 flex-1 basis-40 items-center gap-2">
                    <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-control border border-slate-200 bg-white text-slate-500">
                        <Lucide icon="FileText" className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 leading-tight">
                        <div className="flex min-w-0 items-center gap-1.5">
                            <h1 className="title-card truncate">Gestione Menabò</h1>
                            {nomePromo && (
                                <>
                                    <span className="text-slate-300">, </span>
                                    <span className="min-w-0 max-w-64 truncate text-sm font-medium text-primary" title={nomePromo}>{nomePromo}</span>
                                </>
                            )}
                        </div>
                        <div className="truncate text-xs text-slate-400">
                            A4, {effectivePageCount} {effectivePageCount === 1 ? "pagina" : "pagine"}, {items.length} elementi
                            {lockedPageCount > 0 && (
                                <span className="ml-1">, <Lucide icon="Lock" className="inline h-2.5 w-2.5 mb-px" /> {lockedPageCount} {lockedPageCount === 1 ? "bloccata" : "bloccate"}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                {/* Tool mode */}
                <div className="flex h-8 items-center overflow-hidden rounded-control border border-slate-200 bg-white">
                    {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                    <button
                        type="button"
                        aria-pressed={toolMode === "select"}
                        onClick={() => setToolMode("select")}
                        className={clsx(
                            "flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium transition-colors active:scale-[0.98]",
                            toolMode === "select"
                                ? "bg-primary text-white"
                                : "text-slate-600 hover:bg-slate-50",
                        )}
                        title="Modalità cursore (V)"
                    >
                        <Lucide icon="MousePointer2" aria-hidden="true" className="h-3.5 w-3.5" />
                        <span className="sr-only 2xl:not-sr-only">Cursore</span>
                    </button>
                    {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                    <button
                        type="button"
                        aria-pressed={toolMode === "pan"}
                        onClick={() => setToolMode("pan")}
                        className={clsx(
                            "flex h-8 items-center gap-1.5 border-l border-slate-200 px-2.5 text-xs font-medium transition-colors active:scale-[0.98]",
                            toolMode === "pan"
                                ? "bg-primary text-white"
                                : "text-slate-600 hover:bg-slate-50",
                        )}
                        title="Modalità spostamento (H)"
                    >
                        <Lucide icon="Hand" aria-hidden="true" className="h-3.5 w-3.5" />
                        <span className="sr-only 2xl:not-sr-only">Mano</span>
                    </button>
                </div>

                {/* Undo / Redo */}
                <div className="flex h-8 items-center overflow-hidden rounded-control border border-slate-200 bg-white">
                    <IconButton
                        icona="Undo2"
                        etichetta="Annulla (Ctrl+Z)"
                        onClick={undo}
                        disabled={!canUndo}
                        className="rounded-none"
                    />
                    <IconButton
                        icona="Redo2"
                        etichetta="Ripristina (Ctrl+Y)"
                        onClick={redo}
                        disabled={!canRedo}
                        className="rounded-none border-0 border-l border-slate-200"
                    />
                </div>

                {/* Export */}
                <Menu>
                    <Menu.Button as={Button} type="button" size="sm" variant="outline-secondary" className="h-8" title="Esporta">
                        <Lucide icon="Download" aria-hidden="true" className="h-3.5 w-3.5 2xl:mr-1.5" />
                        <span className="sr-only 2xl:not-sr-only">Esporta</span>
                        <Lucide icon="ChevronDown" aria-hidden="true" className="ml-1 h-3 w-3 text-slate-400" />
                    </Menu.Button>
                    <Menu.Items className="w-44">
                        <Menu.Item
                            as="button"
                            onClick={exportMenaboExcel}
                            disabled={isExportingExcel || !idPromo || !currentDivisionLayout}
                            className="w-full gap-2 text-left text-xs text-slate-600 disabled:opacity-50"
                        >
                            <Lucide icon="FileSpreadsheet" aria-hidden="true" className="h-4 w-4 text-success" />
                            {isExportingExcel ? "Esportazione..." : "Excel"}
                        </Menu.Item>
                        {
                            user?.is_admin && (
                                <Menu.Item
                                    as="button"
                                    onClick={exportIndesignPluginJson}
                                    disabled={isExportingIndesignJson || !idPromo || !currentDivisionLayout}
                                    className="w-full gap-2 text-left text-xs text-slate-600 disabled:opacity-50"
                                >
                                    <Lucide icon="Braces" aria-hidden="true" className="h-4 w-4 text-info" />
                                    {isExportingIndesignJson ? "Esportazione..." : "InDesign JSON"}
                                </Menu.Item>
                            )
                        }
                    </Menu.Items>
                </Menu>

                {/* Save */}
                <Button
                    type="button"
                    size="sm"
                    variant={isDirty ? "primary" : "outline-secondary"}
                    className="h-8"
                    onClick={handleSaveLayout}
                    disabled={!onSaveLayout || !currentDivisionLayout}
                    loading={isSavingLayout}
                    title={isDirty ? "Salva il menabò costruito" : "Menabò allineato all'ultimo salvataggio"}
                >
                    {!isSavingLayout && <Lucide icon="Save" aria-hidden="true" className="h-3.5 w-3.5 2xl:mr-1.5" />}
                    <span className="sr-only 2xl:not-sr-only">{isSavingLayout ? "Salvataggio..." : isDirty ? "Salva*" : "Salva"}</span>
                </Button>

                {/* Zoom */}
                <div className="flex h-8 items-center overflow-hidden rounded-control border border-slate-200 bg-white">
                    <IconButton
                        icona="Minus"
                        etichetta="Riduci zoom (Ctrl+-)"
                        onClick={() => changeZoom(-0.1)}
                        className="rounded-none"
                    />
                    {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                    <button
                        type="button"
                        onClick={resetZoom}
                        className="h-8 min-w-12 border-x border-slate-200 px-2 text-center text-xs font-medium leading-8 text-slate-600 transition-colors hover:bg-slate-50"
                        title="Adatta allo spazio disponibile (Ctrl+0)"
                    >
                        {Math.round(scale * 100)}%
                    </button>
                    <IconButton
                        icona="Plus"
                        etichetta="Aumenta zoom (Ctrl++)"
                        onClick={() => changeZoom(0.1)}
                        className="rounded-none"
                    />
                </div>

                {/* Page controls */}
                <div className="flex h-8 items-center gap-1 rounded-control border border-slate-200 bg-white px-1.5">
                    <IconButton
                        icona="ChevronLeft"
                        etichetta="Rimuovi ultima pagina"
                        misura="sm"
                        disabled={effectivePageCount <= 1}
                        onClick={decreasePageCount}
                        className="h-6 w-6"
                    />
                    {pagineAMano ? (
                        // I20-1256: per i clienti che lo dichiarano il numero di pagine si scrive a mano
                        <label className="flex min-w-14 items-center justify-center gap-1 text-xs font-medium text-slate-600">
                            {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                            <input
                                type="text"
                                inputMode="numeric"
                                aria-label="Numero di pagine"
                                title="Scrivi il numero di pagine e premi Invio"
                                value={testoPagine ?? String(effectivePageCount)}
                                onFocus={e => { setTestoPagine(String(effectivePageCount)); e.currentTarget.select(); }}
                                onChange={e => setTestoPagine(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
                                    if (e.key === "Escape") { e.preventDefault(); annullaTestoPagineRef.current = true; e.currentTarget.blur(); }
                                }}
                                onBlur={confermaTestoPagine}
                                className="h-6 w-9 rounded-control border border-slate-200 bg-white px-1 text-center text-xs text-slate-700 focus:border-primary focus:outline-none"
                            />
                            {effectivePageCount === 1 ? "pagina" : "pagine"}
                        </label>
                    ) : (
                        <span className="min-w-14 text-center text-xs font-medium text-slate-600">
                            {effectivePageCount} {effectivePageCount === 1 ? "pagina" : "pagine"}
                        </span>
                    )}
                    <IconButton
                        icona="ChevronRight"
                        etichetta="Aggiungi pagina"
                        misura="sm"
                        onClick={() => {
                            pushHistory();
                            markDirty();
                            setPageCount(p => Math.max(p, effectivePageCount) + 1);
                        }}
                        className="h-6 w-6"
                    />
                </div>

                {/* Delete all */}
                <Button
                    type="button"
                    size="sm"
                    variant="outline-danger"
                    className="h-8"
                    onClick={() => setIsClearAllDialogOpen(true)}
                    disabled={!hasClearableContent}
                    title="Elimina tutte le referenze e le etichette del menabò corrente"
                >
                    <Lucide icon="Trash2" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                    Elimina tutto
                </Button>

                {/* Delete selected */}
                <IconButton
                    icona="Trash2"
                    etichetta="Elimina selezionato (Canc)"
                    variante="danger"
                    onClick={deleteSelected}
                    disabled={!selectedId}
                />

            </div>

            {/* Pagine oltre il massimo: fuori dall'area che scorre, così si legge da qualunque pagina */}
            {pagineOltre.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-red-200 bg-red-50 px-4 py-1.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                    <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                        <Lucide icon="TriangleAlert" aria-hidden="true" className="h-3.5 w-3.5 flex-shrink-0" />
                        {pagineOltre.length === 1 ? "1 pagina supera" : `${pagineOltre.length} pagine superano`} il massimo di referenze: {elencoPagine(pagineOltre.map(p => p.pageIndex + 1))}
                    </span>
                    <Button type="button" size="xs" variant="outline-danger" onClick={() => vaiAllaPagina(pagineOltre[0].pageIndex)}>
                        Vai a pagina {pagineOltre[0].pageIndex + 1}
                    </Button>
                </div>
            )}

            {/* ── Workspace ── */}
            <div className="relative flex min-h-0 flex-1">
                <div className="relative flex min-w-0 flex-1">
                <div
                    ref={workspaceRef}
                    className={clsx(
                        "min-w-0 flex-1 overflow-auto bg-slate-100/80 [scrollbar-gutter:stable]",
                        toolMode === "pan" && (isPanning ? "cursor-grabbing" : "cursor-grab"),
                    )}
                    onWheel={onWorkspaceWheel}
                    onPointerDown={onWorkspacePointerDown}
                    onPointerMove={onWorkspacePointerMove}
                    onPointerUp={stopWorkspacePan}
                    onPointerCancel={stopWorkspacePan}
                    onPointerLeave={stopWorkspacePan}
                    onClick={e => { if (e.target === e.currentTarget) setSelectedId(null); }}
                >
                    <div
                        className="flex min-w-max flex-col items-center"
                        style={{ padding: PAGE_GAP, gap: PAGE_GAP }}
                        onClick={e => { if (e.target === e.currentTarget) setSelectedId(null); }}
                    >
                        {pageRows.map((row, rowIdx) => {
                            return (
                                <div
                                    key={rowIdx}
                                    // In basso: con l'avviso sopra una sola delle due pagine, i fogli restano allineati
                                    className="flex flex-row items-end"
                                    style={{ gap: PAGE_GAP }}
                                >
                                    {row.map(pageIdx => {
                                        // Placeholder invisibile per tenere la prima pagina a destra
                                        if (pageIdx === -1) {
                                            return (
                                                <div
                                                    key="placeholder"
                                                    style={{ width: scaledW, flexShrink: 0 }}
                                                />
                                            );
                                        }

                                        const pageItems = paginated[pageIdx] ?? [];
                                        const pageLabel = mergedPageLabels[pageIdx];
                                        const isLocked = !!pageLabel;
                                        const pageLabelColor = pageLabel
                                            ? PALETTE[pageLabel.colorIdx % PALETTE.length]
                                            : PALETTE[0];
                                        const usedRefs = pageItems.reduce((s, i) => s + i.records.length, 0);
                                        const maxRefs = getMaxCellsForPage(pageIdx);
                                        const isOverLimit = isFinite(maxRefs) && usedRefs > maxRefs;
                                        const diTroppo = isOverLimit ? usedRefs - maxRefs : 0;
                                        const notes = pageNotes[pageIdx] ?? [];
                                        const hasNotes = notes.length > 0;
                                        const isNotesOpen = openNotesPage === pageIdx;

                                        return (
                                            <div key={pageIdx} className="group/page flex flex-col items-center gap-2">
                                                {/* Page header */}
                                                <div className="flex items-center gap-2 rounded-control border border-slate-200 bg-white px-2.5 py-1.5 shadow-sm">
                                                    <span className="select-none text-xs font-medium text-slate-500">
                                                        Pagina {pageIdx + 1} / {effectivePageCount}
                                                    </span>
                                                    <span className="h-4 w-px bg-slate-200" />
                                                    <span
                                                        className="select-none text-xs font-semibold tabular-nums"
                                                        style={{ color: isOverLimit ? "#ef4444" : usedRefs === maxRefs ? "#f59e0b" : "#64748b" }}
                                                        title={isFinite(maxRefs) ? `${usedRefs} referenze su ${maxRefs} massimo` : `${usedRefs} referenze`}
                                                    >
                                                        {usedRefs} /
                                                    </span>
                                                    {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        value={maxRefs}
                                                        onChange={e => handlePageMaxChange(pageIdx, e.target.value)}
                                                        onClick={e => e.stopPropagation()}
                                                        title="Massimo referenze in pagina"
                                                        className="h-6 w-14 rounded-control border border-slate-200 bg-white px-1.5 text-center text-xs font-semibold tabular-nums text-slate-600 outline-none transition-colors focus:border-primary/50"
                                                    />
                                                    {pageLabel && (
                                                        <>
                                                            <span className="h-4 w-px bg-slate-200" />
                                                            <Lucide icon="Lock" className="h-3 w-3 flex-shrink-0" style={{ color: pageLabelColor }} />
                                                            <span
                                                                className="select-none text-xs font-bold uppercase tracking-wide"
                                                                style={{ color: pageLabelColor }}
                                                            >
                                                                {pageLabel.text}
                                                            </span>
                                                            {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                                                            <button
                                                                type="button"
                                                                onClick={() => removePageLabel(pageIdx)}
                                                                title="Rimuovi etichetta e sblocca pagina"
                                                                aria-label="Rimuovi etichetta e sblocca pagina"
                                                                className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full transition-colors hover:bg-slate-100"
                                                                style={{ color: pageLabelColor }}
                                                            >
                                                                <Lucide aria-hidden="true" icon="X" className="h-2.5 w-2.5" />
                                                            </button>
                                                        </>
                                                    )}
                                                    {effectivePageCount > 1 && (
                                                        <>
                                                            <span className="h-4 w-px bg-slate-200" />
                                                            {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                                                            <button
                                                                type="button"
                                                                onClick={e => {
                                                                    e.stopPropagation();
                                                                    if (usedRefs > 0 || isLocked) {
                                                                        setPendingPageRemoval({ pageIndex: pageIdx, referenceCount: usedRefs, hasLabel: isLocked });
                                                                    } else {
                                                                        removePageAtIndex(pageIdx);
                                                                    }
                                                                }}
                                                                title="Elimina questa pagina"
                                                                aria-label="Elimina questa pagina"
                                                                className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-danger/10 hover:text-danger dark:hover:bg-danger/20"
                                                            >
                                                                <Lucide aria-hidden="true" icon="Trash2" className="h-2.5 w-2.5" />
                                                            </button>
                                                        </>
                                                    )}
                                                </div>

                                                {diTroppo > 0 && (
                                                    <p
                                                        data-eccedenza={diTroppo}
                                                        // Con le note, la loro linguetta sta sopra il bordo del foglio
                                                        className={clsx(
                                                            "flex items-center gap-2 rounded-control border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
                                                            hasNotes && "mb-4",
                                                        )}
                                                        style={{ maxWidth: scaledW }}
                                                    >
                                                        <Lucide icon="TriangleAlert" aria-hidden="true" className="h-3.5 w-3.5 flex-shrink-0" />
                                                        <span>
                                                            {diTroppo} {diTroppo === 1 ? "referenza" : "referenze"} di troppo: togli o sposta un gruppo, oppure alza il massimo
                                                        </span>
                                                    </p>
                                                )}

                                                {/* Page sheet + insert buttons */}
                                                <div className="relative flex items-center">
                                                    {/* Insert page left */}
                                                    {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                                                    <button
                                                        type="button"
                                                        onClick={e => { e.stopPropagation(); insertPageAt(pageIdx); }}
                                                        title="Inserisci pagina a sinistra"
                                                        aria-label="Inserisci pagina a sinistra"
                                                        className="absolute -left-5 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-400 shadow-md opacity-0 transition-all duration-150 hover:border-primary hover:text-primary hover:scale-110 hover:shadow-lg group-hover/page:opacity-100 dark:hover:border-primary dark:hover:text-primary"
                                                    >
                                                        <Lucide aria-hidden="true" icon="Plus" className="h-4 w-4" />
                                                    </button>

                                                <div
                                                    data-pagina={pageIdx + 1}
                                                    className="relative flex-shrink-0 bg-white"
                                                    style={{
                                                        width: scaledW,
                                                        minHeight: scaledH,
                                                        // Un «ring» di Tailwind qui non si vedrebbe: è un box-shadow, e vince questo
                                                        boxShadow: diTroppo > 0 ? `0 0 0 2px #ef4444, ${OMBRA_PAGINA}` : OMBRA_PAGINA,
                                                        // Portando in vista la pagina restano visibili testata e avviso
                                                        scrollMarginTop: 88,
                                                    }}
                                                    onDragOver={e => {
                                                        const isLabelDrop = e.dataTransfer.types.includes(DRAG_TYPE_LABEL);
                                                        const isNoteDrop = e.dataTransfer.types.includes(DRAG_TYPE_NOTE);
                                                        const isPlacedDrop = e.dataTransfer.types.includes(DRAG_TYPE_PLACED);
                                                        if (isPlacedDrop) {
                                                            // Anche su una pagina bloccata, per dire che il gruppo non ci può andare
                                                            setGruppoTrascinato(gruppoTrascinatoRef.current);
                                                            setPaginaDiArrivo(pageIdx);
                                                        }
                                                        if (isLocked && !isLabelDrop && !isNoteDrop) return;
                                                        e.preventDefault();
                                                        e.dataTransfer.dropEffect = isPlacedDrop ? "move" : "copy";
                                                    }}
                                                    onDragLeave={e => {
                                                        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                                                        setPaginaDiArrivo(prev => (prev === pageIdx ? null : prev));
                                                    }}
                                                    onDrop={e => onPageDrop(e, pageIdx)}
                                                    onClick={e => { if (e.target === e.currentTarget) setSelectedId(null); }}
                                                >
                                                    {paginaDiArrivo === pageIdx && riscontroTrascinamento && (
                                                        <div
                                                            aria-hidden="true"
                                                            data-pagina-di-arrivo={riscontroTrascinamento.tono}
                                                            className={clsx("pointer-events-none absolute inset-0 z-30 border-4", VELO_PAGINA_DI_ARRIVO[riscontroTrascinamento.tono])}
                                                        />
                                                    )}

                                                    {/* SVG overlay: margin guides */}
                                                    <svg
                                                        className="absolute inset-0 pointer-events-none"
                                                        width={scaledW}
                                                        height={scaledH}
                                                        style={{ zIndex: 0 }}
                                                    >
                                                        {/* Margin guide */}
                                                        <rect
                                                            x={MARGIN * scale}
                                                            y={MARGIN * scale}
                                                            width={(DOC_W - 2 * MARGIN) * scale}
                                                            height={(DOC_H - 2 * MARGIN) * scale}
                                                            fill="none"
                                                            stroke="#93c5fd"
                                                            strokeWidth="0.7"
                                                            strokeDasharray="4 3"
                                                            opacity="0.6"
                                                        />

                                                        {/* Corner registration marks */}
                                                        {(
                                                            [
                                                                [MARGIN * scale, MARGIN * scale],
                                                                [(DOC_W - MARGIN) * scale, MARGIN * scale],
                                                                [MARGIN * scale, (DOC_H - MARGIN) * scale],
                                                                [(DOC_W - MARGIN) * scale, (DOC_H - MARGIN) * scale],
                                                            ] as [number, number][]
                                                        ).map(([cx, cy], i) => (
                                                            <g key={i} opacity="0.55">
                                                                <line x1={cx - 6} y1={cy} x2={cx + 6} y2={cy} stroke="#93c5fd" strokeWidth="0.7" />
                                                                <line x1={cx} y1={cy - 6} x2={cx} y2={cy + 6} stroke="#93c5fd" strokeWidth="0.7" />
                                                            </g>
                                                        ))}
                                                    </svg>

                                                    {/* Items */}
                                                    <div
                                                        style={{
                                                            position: "absolute",
                                                            inset: 0,
                                                            display: "flex",
                                                            alignItems: "stretch",
                                                            padding: MARGIN * scale,
                                                            zIndex: 2,
                                                            pointerEvents: "none",
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                display: "flex",
                                                                flexDirection: "column",
                                                                alignItems: "stretch",
                                                                gap: 12 * scale,
                                                                width: "100%",
                                                                pointerEvents: "auto",
                                                            }}
                                                        >
                                                            {(() => {
                                                                // Oltre il massimo le schede si stringono, così stanno tutte nel foglio
                                                                const denominator = isFinite(maxRefs) ? Math.max(maxRefs, usedRefs) : (usedRefs > 0 ? usedRefs : 1);
                                                                const contentAreaH = (DOC_H - 2 * MARGIN) * scale;
                                                                // Le schede unite stanno in un unico riquadro con un'intestazione: tra le schede dentro il
                                                                // riquadro c'è meno spazio, e riquadro e intestazione tolgono altezza alle schede.
                                                                const blocchi = raggruppaPerUnione(pageItems);
                                                                const INTESTAZIONE_UNIONE = 22 * scale;
                                                                const CORNICE_UNIONE = 6 * scale;
                                                                const GAP_NELL_UNIONE = 4 * scale;
                                                                const totalGapH = Math.max(0, blocchi.length - 1) * 12 * scale
                                                                    + blocchi.reduce((somma, b) => b.unioneId
                                                                        ? somma + (b.indici.length - 1) * GAP_NELL_UNIONE + INTESTAZIONE_UNIONE + 2 * CORNICE_UNIONE + 2 * 1.5 * scale
                                                                        : somma, 0);
                                                                const itemBodyH = contentAreaH - totalGapH;

                                                                const schede = pageItems.map(item => {
                                                                    const color = PALETTE[item.colorIdx % PALETTE.length];
                                                                    const isSelectedGroup = selectedId === item.id;
                                                                    const isSelected = isSelectedGroup && (selectedPageIndex === null || selectedPageIndex === item.pageIndex);
                                                                    const referenceCount = item.records.length;
                                                                    const isTrascinato = gruppoTrascinato === item.groupId;
                                                                    const isAppenaSpostato = esitoSpostamento?.groupId === item.groupId;
                                                                    const itemH = Math.max(48 * scale, (referenceCount / denominator) * itemBodyH);

                                                                    return (
                                                                        <ContextMenu key={item.id}>
                                                                            <ContextMenuTrigger>
                                                                                <div
                                                                                    data-gruppo={item.groupId}
                                                                                    data-appena-spostato={isAppenaSpostato || undefined}
                                                                                    draggable={!isLocked && toolMode === "select"}
                                                                                    onDragStart={e => onPlacedDragStart(e, { groupId: item.groupId, pageIndex: item.pageIndex })}
                                                                                    onDragEnd={fineTrascinamento}
                                                                                    onClick={e => {
                                                                                        e.stopPropagation();
                                                                                        if (!isLocked && (e.ctrlKey || e.metaKey) && spuntaPerUnione(item.groupId)) return;
                                                                                        if (!isLocked) {
                                                                                            setSelectedId(item.id);
                                                                                            setSelectedPageIndex(item.pageIndex);
                                                                                        }
                                                                                    }}
                                                                                    style={{
                                                                                        position: "relative",
                                                                                        display: "flex",
                                                                                        alignItems: "center",
                                                                                        justifyContent: "space-between",
                                                                                        gap: 10 * scale,
                                                                                        width: "100%",
                                                                                        height: itemH,
                                                                                        padding: `${9 * scale}px ${10 * scale}px ${9 * scale}px ${12 * scale}px`,
                                                                                        border: `${(isSelected ? 1.4 : 1) * scale}px solid ${hexToRgba(color, isSelected ? 0.62 : isSelectedGroup ? 0.45 : 0.28)}`,
                                                                                        borderRadius: 6 * scale,
                                                                                        background: `linear-gradient(90deg, ${hexToRgba(color, 0.12)} 0 ${4 * scale}px, rgba(255,255,255,0.96) ${4 * scale}px 100%)`,
                                                                                        boxShadow: isSelected
                                                                                            ? `0 ${9 * scale}px ${22 * scale}px ${hexToRgba(color, 0.18)}, inset 0 0 0 ${1 * scale}px rgba(255,255,255,0.72)`
                                                                                            : `0 ${6 * scale}px ${16 * scale}px rgba(15,23,42,0.09), inset 0 0 0 ${1 * scale}px rgba(255,255,255,0.72)`,
                                                                                        outline: isAppenaSpostato ? "3px solid rgb(var(--color-primary-testo) / 1)" : undefined,
                                                                                        outlineOffset: isAppenaSpostato ? 2 : undefined,
                                                                                        opacity: isTrascinato ? 0.35 : referenceCount === 0 ? 0.46 : 1,
                                                                                        transform: isSelected ? `translateY(${-1 * scale}px)` : "translateY(0)",
                                                                                        transition: "transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease, opacity 160ms ease",
                                                                                        cursor: isLocked ? "default" : toolMode === "select" ? "grab" : "pointer",
                                                                                    }}
                                                                                >
                                                                                    <div
                                                                                        style={{
                                                                                            display: "flex",
                                                                                            minWidth: 0,
                                                                                            flexDirection: "column",
                                                                                            alignItems: "flex-start",
                                                                                            gap: 3 * scale,
                                                                                        }}
                                                                                    >
                                                                                        <span
                                                                                            style={{
                                                                                                color: "#64748b",
                                                                                                fontSize: 6.8 * scale,
                                                                                                lineHeight: 1,
                                                                                                fontWeight: 800,
                                                                                                letterSpacing: 0.4 * scale,
                                                                                                textTransform: "uppercase",
                                                                                            }}
                                                                                        >
                                                                                            Gruppo scelto
                                                                                        </span>

                                                                                        <span
                                                                                            style={{
                                                                                                color: "#1f2937",
                                                                                                fontSize: (isSelected ? 23 : 22) * scale,
                                                                                                lineHeight: 1.12,
                                                                                                fontWeight: isSelected ? 800 : 760,
                                                                                                textAlign: "left",
                                                                                                overflowWrap: "anywhere",
                                                                                            }}
                                                                                        >
                                                                                            {(() => {
                                                                                                // Gruppo e reparto: ", " nelle etichette nuove, " · " in quelle salvate prima
                                                                                                // eslint-disable-next-line no-restricted-syntax -- riconosce il separatore delle etichette già salvate
                                                                                                const separatore = [" · ", ", "].find(s => item.label.includes(s));
                                                                                                if (!separatore) return item.label;
                                                                                                const inizioSeparatore = item.label.indexOf(separatore);
                                                                                                const gruppo = item.label.slice(0, inizioSeparatore);
                                                                                                const reparto = item.label.slice(inizioSeparatore + separatore.length);
                                                                                                return (
                                                                                                    <>
                                                                                                        {gruppo}
                                                                                                        <span style={{ color: "#94a3b8", fontWeight: 500 }}>, </span>
                                                                                                        <span style={{ color }}>{reparto}</span>
                                                                                                    </>
                                                                                                );
                                                                                            })()}
                                                                                        </span>

                                                                                        <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 * scale }}>
                                                                                            <span
                                                                                                style={{
                                                                                                    color,
                                                                                                    fontSize: 16 * scale,
                                                                                                    lineHeight: 1,
                                                                                                    fontWeight: 700,
                                                                                                }}
                                                                                            >
                                                                                                {referenceCount} {referenceCount === 1 ? "referenza" : "referenze"}
                                                                                            </span>
                                                                                        </span>
                                                                                    </div>

                                                                                    {!isLocked && (
                                                                                        // eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={e => {
                                                                                                e.stopPropagation();
                                                                                                removePlacedLabel(item.id);
                                                                                            }}
                                                                                            title="Rimuovi"
                                                                                            aria-label="Rimuovi"
                                                                                            style={{
                                                                                                display: "flex",
                                                                                                alignItems: "center",
                                                                                                justifyContent: "center",
                                                                                                width: 20 * scale,
                                                                                                height: 20 * scale,
                                                                                                flexShrink: 0,
                                                                                                background: hexToRgba(color, 0.08),
                                                                                                border: `${1 * scale}px solid ${hexToRgba(color, 0.22)}`,
                                                                                                borderRadius: 4 * scale,
                                                                                                color,
                                                                                                cursor: "pointer",
                                                                                                padding: 0,
                                                                                            }}
                                                                                        >
                                                                                            <Lucide aria-hidden="true" icon="X" className="h-3 w-3" />
                                                                                        </button>
                                                                                    )}
                                                                                </div>
                                                                            </ContextMenuTrigger>

                                                                            {!isLocked && (
                                                                                <ContextMenuContent className="z-[999999] bg-white text-slate-700 border border-slate-200 shadow-xl">
                                                                                    <ContextMenuItem
                                                                                        onClick={() => {
                                                                                            setSelectedId(item.id);
                                                                                            setSelectedPageIndex(item.pageIndex);
                                                                                        }}
                                                                                    >
                                                                                        <Lucide icon="MousePointer2" className="h-3.5 w-3.5" />
                                                                                        Seleziona
                                                                                    </ContextMenuItem>
                                                                                    <ContextMenuItem
                                                                                        disabled={effectivePageCount < 2}
                                                                                        onClick={() => setGruppoDaSpostare({ groupId: item.groupId, label: item.label })}
                                                                                    >
                                                                                        <Lucide icon="ArrowRight" className="h-3.5 w-3.5" />
                                                                                        Sposta in un'altra pagina...
                                                                                    </ContextMenuItem>
                                                                                    <ContextMenuSeparator />
                                                                                    <ContextMenuItem
                                                                                        onClick={() => removePlacedLabel(item.id)}
                                                                                        className="text-red-500"
                                                                                    >
                                                                                        <Lucide icon="Trash" className="h-3.5 w-3.5" />
                                                                                        Elimina
                                                                                    </ContextMenuItem>
                                                                                </ContextMenuContent>
                                                                            )}
                                                                        </ContextMenu>
                                                                    );
                                                                });

                                                                return blocchi.map(blocco => {
                                                                    if (!blocco.unioneId) return schede[blocco.indici[0]];
                                                                    const numeroUnione = numeriUnione.get(blocco.unioneId);
                                                                    const rimando = rimandoAltrePagine(altrePagineDellUnione(items, blocco.unioneId, pageIdx), pageIdx);
                                                                    // Attenuati i riquadri delle altre unioni mentre una è in evidenza.
                                                                    const fuoriEvidenza = unioneInEvidenza !== null && blocco.unioneId !== unioneInEvidenza;
                                                                    return (
                                                                        <div
                                                                            key={`unione-${blocco.unioneId}-${blocco.indici[0]}`}
                                                                            data-unione={numeroUnione}
                                                                            onMouseEnter={() => setUnioneSottoIlPuntatore(blocco.unioneId ?? null)}
                                                                            onMouseLeave={() => setUnioneSottoIlPuntatore(null)}
                                                                            style={{
                                                                                display: "flex",
                                                                                flexDirection: "column",
                                                                                gap: GAP_NELL_UNIONE,
                                                                                padding: CORNICE_UNIONE,
                                                                                border: `${1.5 * scale}px solid rgb(var(--color-primary) / 0.5)`,
                                                                                borderRadius: 9 * scale,
                                                                                background: "rgb(var(--color-primary) / 0.05)",
                                                                                opacity: fuoriEvidenza ? 0.4 : 1,
                                                                                transition: "opacity 160ms ease",
                                                                            }}
                                                                        >
                                                                            <div
                                                                                style={{
                                                                                    display: "flex",
                                                                                    alignItems: "center",
                                                                                    gap: 5 * scale,
                                                                                    height: INTESTAZIONE_UNIONE,
                                                                                    padding: `0 ${4 * scale}px`,
                                                                                    color: "rgb(var(--color-primary) / 1)",
                                                                                    fontSize: 10.5 * scale,
                                                                                    lineHeight: 1,
                                                                                    fontWeight: 700,
                                                                                }}
                                                                            >
                                                                                <Lucide aria-hidden="true" icon="Link" style={{ width: 11 * scale, height: 11 * scale, flexShrink: 0 }} />
                                                                                <span>Unione {numeroUnione}</span>
                                                                                <span style={{ fontWeight: 500, opacity: 0.8 }}>, un solo ordine merceologico</span>
                                                                                {rimando && <span style={{ marginLeft: "auto", fontWeight: 600 }}>{rimando}</span>}
                                                                            </div>
                                                                            {blocco.indici.map(i => schede[i])}
                                                                        </div>
                                                                    );
                                                                });
                                                            })()}
                                                        </div>
                                                    </div>

                                                    {/* Lock overlay — cattura tutti i pointer events quando la pagina è bloccata */}
                                                    {isLocked && (
                                                        <div
                                                            style={{
                                                                position: "absolute",
                                                                inset: 0,
                                                                zIndex: 10,
                                                                background: hexToRgba(pageLabelColor, 0.05),
                                                                display: "flex",
                                                                alignItems: "center",
                                                                justifyContent: "center",
                                                                pointerEvents: "all",
                                                                cursor: "default",
                                                                userSelect: "none",
                                                            }}
                                                            onClick={e => e.stopPropagation()}
                                                            onPointerDown={e => e.stopPropagation()}
                                                        >
                                                            <span
                                                                style={{
                                                                    fontSize: 58 * scale,
                                                                    fontWeight: 900,
                                                                    color: hexToRgba(pageLabelColor, 0.14),
                                                                    textTransform: "uppercase",
                                                                    letterSpacing: 4 * scale,
                                                                    textAlign: "center",
                                                                    lineHeight: 1.1,
                                                                    maxWidth: "82%",
                                                                    overflowWrap: "break-word",
                                                                    pointerEvents: "none",
                                                                }}
                                                            >
                                                                {pageLabel.text}
                                                            </span>
                                                        </div>
                                                    )}

                                                    {/* Empty page hint */}
                                                    {pageItems.length === 0 && !isLocked && (
                                                        <div
                                                            className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
                                                            style={{ zIndex: 0 }}
                                                        >
                                                            <span
                                                                className="font-black select-none"
                                                                style={{ fontSize: 100 * scale, color: "#edf2f7", lineHeight: 1 }}
                                                            >
                                                                {pageIdx + 1}
                                                            </span>
                                                            <span
                                                                className="select-none mt-1"
                                                                style={{ fontSize: 11 * scale, color: "#c8d2dd", letterSpacing: 0.2 }}
                                                            >
                                                                Trascina i contenuti dalla lista
                                                            </span>
                                                        </div>
                                                    )}

                                                    {/* Note di pagina — annotazioni, NON contenuto stampabile.
                                                        Linguetta compatta attaccata al BORDO SUPERIORE, fuori dall'area di
                                                        contenuto (translateY -100%), così non copre nulla. È SEMPRE visibile
                                                        quando ci sono note (anche col pannello aperto: stanno in punti diversi),
                                                        quindi compare subito al drop. Click = apri/chiudi il pannello.
                                                        Colori del badge «attenzione» del progetto, senza gradienti. */}
                                                    {hasNotes && (
                                                        // eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è
                                                        <button
                                                            type="button"
                                                            onClick={e => { e.stopPropagation(); if (isNotesOpen) closeNotesPanel(pageIdx); else setOpenNotesPage(pageIdx); }}
                                                            onPointerDown={e => e.stopPropagation()}
                                                            title={isNotesOpen ? "Chiudi note" : anteprimaNote(notes)}
                                                            aria-label={isNotesOpen ? "Chiudi note" : `Apri ${notes.length} ${notes.length === 1 ? "nota" : "note"} della pagina`}
                                                            aria-expanded={isNotesOpen}
                                                            className={clsx(
                                                                "absolute z-40 flex items-center gap-1.5 rounded-t-control border border-b-0 px-2.5 py-1 shadow-sm transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                                                                isNotesOpen
                                                                    ? "border-slate-300 bg-slate-100 text-slate-700"
                                                                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50",
                                                            )}
                                                            style={{ right: 12, top: 0, transform: "translateY(-100%)" }}
                                                        >
                                                            <Lucide icon="StickyNote" className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                                                            <span className="text-2xs font-bold leading-none tabular-nums">
                                                                {notes.length}
                                                            </span>
                                                        </button>
                                                    )}

                                                    {isNotesOpen && (
                                                        <div
                                                            className="absolute z-40 flex max-h-full w-72 max-w-full flex-col overflow-hidden rounded-card border border-slate-200 bg-white shadow-lg"
                                                            style={isSingleColumn
                                                                // In colonna singola la pagina occupa tutta la larghezza:
                                                                // il pannello si apre dentro il foglio per non creare overflow
                                                                ? { right: 8, top: 8 }
                                                                : { left: "100%", top: 0, marginLeft: 8 }}
                                                            onClick={e => e.stopPropagation()}
                                                            onPointerDown={e => e.stopPropagation()}
                                                        >
                                                            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 px-3.5 py-2.5">
                                                                <div className="flex min-w-0 items-center gap-2">
                                                                    <Lucide icon="StickyNote" className="h-4 w-4 flex-shrink-0 text-amber-600 dark:text-amber-300" />
                                                                    <span className="truncate text-xs font-semibold text-slate-700">
                                                                        Note pagina {pageIdx + 1}
                                                                    </span>
                                                                    {notes.length > 0 && (
                                                                        <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-3xs font-bold leading-none tabular-nums text-slate-600">
                                                                            {notes.length}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <IconButton
                                                                    icona="X"
                                                                    etichetta="Chiudi"
                                                                    misura="sm"
                                                                    onClick={() => closeNotesPanel(pageIdx)}
                                                                />
                                                            </div>
                                                            <p className="border-b border-slate-100 px-3.5 py-1.5 text-3xs leading-snug text-slate-500">
                                                                Promemoria interni, esclusi dagli export.
                                                            </p>
                                                            <div className="flex-1 overflow-y-auto bg-slate-50/60 p-3">
                                                                {notes.length === 0 ? (
                                                                    <div className="rounded-card border border-dashed border-slate-300 px-3 py-5 text-center">
                                                                        <Lucide icon="PencilLine" className="mx-auto mb-2 h-4 w-4 text-slate-400" />
                                                                        <p className="text-2xs font-medium text-slate-600">
                                                                            Nessuna nota per questa pagina.
                                                                        </p>
                                                                        <p className="mt-0.5 text-3xs text-slate-500">
                                                                            Aggiungi un promemoria operativo.
                                                                        </p>
                                                                    </div>
                                                                ) : (
                                                                    <div className="flex flex-col gap-2">
                                                                        {notes.map((note, noteIdx) => (
                                                                            <div key={note.id} className="rounded-card border border-slate-200 bg-white p-2.5 transition-colors focus-within:border-primary/40 hover:border-slate-300">
                                                                                <div className="mb-1.5 flex items-center justify-between gap-2">
                                                                                    <span className="flex items-center gap-1.5 text-3xs font-semibold text-slate-600">
                                                                                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400 dark:bg-amber-300" />
                                                                                        Nota {noteIdx + 1}
                                                                                    </span>
                                                                                    {confermaEliminaNota === note.id ? (
                                                                                        <span className="flex items-center gap-1 text-3xs" role="group" aria-label="Conferma eliminazione">
                                                                                            <span className="text-slate-500">Eliminare?</span>
                                                                                            {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => { setConfermaEliminaNota(null); removePageNote(pageIdx, note.id); }}
                                                                                                className="rounded-control bg-red-50 px-1.5 py-0.5 font-semibold text-red-700 hover:bg-red-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-200 dark:bg-red-500/10 dark:text-red-300"
                                                                                            >
                                                                                                Sì
                                                                                            </button>
                                                                                            {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                                                                                            <button
                                                                                                type="button"
                                                                                                autoFocus
                                                                                                onClick={() => setConfermaEliminaNota(null)}
                                                                                                className="rounded-control bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600 hover:bg-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                                                                                            >
                                                                                                No
                                                                                            </button>
                                                                                        </span>
                                                                                    ) : (
                                                                                        <IconButton
                                                                                            icona="Trash2"
                                                                                            etichetta="Elimina nota"
                                                                                            variante="danger"
                                                                                            misura="sm"
                                                                                            onClick={() => {
                                                                                                // Una nota vuota si toglie subito: non c'è niente da perdere.
                                                                                                if (!notaConTesto(note)) removePageNote(pageIdx, note.id);
                                                                                                else setConfermaEliminaNota(note.id);
                                                                                            }}
                                                                                        />
                                                                                    )}
                                                                                </div>
                                                                                <EditorCompatto
                                                                                    etichetta={`Testo della nota ${noteIdx + 1}`}
                                                                                    autoFocus={noteIdx === notes.length - 1}
                                                                                    value={note.text}
                                                                                    onChange={testo => updatePageNote(pageIdx, note.id, testo)}
                                                                                    placeholder="Scrivi un promemoria..."
                                                                                />
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <div className="border-t border-slate-200/80 bg-white p-2.5">
                                                                {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => addPageNote(pageIdx)}
                                                                    className="flex w-full items-center justify-center gap-1.5 rounded-control border border-slate-200 bg-white py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                                                                >
                                                                    <Lucide icon="Plus" className="h-3.5 w-3.5" /> Aggiungi nota
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}

                                                </div>

                                                    {/* Insert page right */}
                                                    {/* eslint-disable-next-line no-restricted-syntax -- controllo del canvas del menabò, resta com'è */}
                                                    <button
                                                        type="button"
                                                        onClick={e => { e.stopPropagation(); insertPageAt(pageIdx + 1); }}
                                                        title="Inserisci pagina a destra"
                                                        aria-label="Inserisci pagina a destra"
                                                        className="absolute -right-5 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-400 shadow-md opacity-0 transition-all duration-150 hover:border-primary hover:text-primary hover:scale-110 hover:shadow-lg group-hover/page:opacity-100 dark:hover:border-primary dark:hover:text-primary"
                                                    >
                                                        <Lucide aria-hidden="true" icon="Plus" className="h-4 w-4" />
                                                    </button>
                                                </div>

                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>
                </div>

                    <RiscontroSpostamento
                        riscontro={riscontroTrascinamento ?? esitoSpostamento?.riscontro ?? null}
                        onAnnulla={!riscontroTrascinamento && esitoSpostamento ? undo : undefined}
                        onChiudi={!riscontroTrascinamento && esitoSpostamento ? () => setEsitoSpostamento(null) : undefined}
                    />
                </div>

                {selectedItem && (
                    isPreviewPanelOpen ? (
                        <AnteprimaReferenze
                            titolo={selectedItem.label}
                            colore={selectedColor}
                            referenze={selectedPreviewItems}
                            pagine={selectedGroupPagesLabel}
                            campiAnteprima={campiAnteprima}
                            codiciCopiati={codiciCopiati}
                            onCopiaCodici={handleCopiaCodici}
                            onChiudi={() => setIsPreviewPanelOpen(false)}
                            scheda={schedaAnteprima}
                            onScheda={setSchedaAnteprima}
                            unione={unioneGruppi ? {
                                numero: unioneDelSelezionato ? numeriUnione.get(unioneDelSelezionato) : undefined,
                                gruppiUniti: gruppiUnitiAlSelezionato.map(groupId => ({
                                    groupId,
                                    label: items.find(item => item.groupId === groupId)?.label ?? groupId,
                                    pagine: pagineDelGruppo(paginated, groupId),
                                })),
                                nessunAltroGruppo: gruppiUnibili.length === 0,
                                gruppi: gruppiUnibiliVisibili.map(item => {
                                    const giaUnito = !!unioneDelSelezionato && item.unioneId === unioneDelSelezionato;
                                    return {
                                        groupId: item.groupId,
                                        label: item.label,
                                        pagine: pagineDelGruppo(paginated, item.groupId),
                                        giaUnito,
                                        spuntato: giaUnito || gruppiDaUnire.includes(item.groupId),
                                    };
                                }),
                                scelti: gruppiDaUnire.length,
                                ricerca: ricercaUnione,
                                onRicerca: setRicercaUnione,
                                onAlterna: groupId => setGruppiDaUnire(prev => alternaGruppoDaUnire(prev, groupId)),
                                onUnisci: uniscigruppiScelti,
                                onSciogli: sciogliUnioneSelezionata,
                                elencoRef: unioneRef,
                            } : undefined}
                        />
                    ) : (
                        <div className="flex w-9 flex-shrink-0 flex-col items-center border-l border-slate-200/80 bg-slate-50/80 pt-3">
                            <IconButton
                                icona="PanelRightOpen"
                                etichetta="Mostra anteprima"
                                misura="sm"
                                suggerimento="left"
                                onClick={() => setIsPreviewPanelOpen(true)}
                            />
                            <div
                                className="mt-3 h-8 w-1 rounded-full"
                                style={{ background: selectedColor }}
                            />
                        </div>
                    )
                )}
            </div>

            {/* ── Status bar ── */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 bg-white px-4 py-2 text-xs text-slate-500 select-none">
                <span>A4, {DOC_W}x{DOC_H}pt</span>
                <span className="text-slate-300">, </span>
                <span>{pageRows.length} {pageRows.length === 1 ? "riga" : "righe"}</span>
                <span className="text-slate-300">, </span>
                <span>{items.length} elementi</span>
                {lockedPageCount > 0 && (
                    <>
                        <span className="text-slate-300">, </span>
                        <span>{lockedPageCount} {lockedPageCount === 1 ? "pagina bloccata" : "pagine bloccate"}</span>
                    </>
                )}
                <span className="text-slate-300">, </span>
                <span>{toolMode === "pan" ? "Mano" : "Cursore"}, Ctrl+rotella zoom, V/H modalità</span>
                {selectedId && (
                    <>
                        <span className="text-slate-300">, </span>
                        <span className="font-medium text-primary">1 selezionato</span>
                        <span className="ml-auto text-slate-400">Canc, Esc</span>
                    </>
                )}
            </div>

            <Dialog
                open={!!gruppoDaSpostare}
                onClose={chiudiSpostamento}
                className="z-[100000]"
                centered
            >
                <Dialog.Panel>
                    <Dialog.Title>Sposta in un'altra pagina</Dialog.Title>
                    <Dialog.Description>
                        <p className="mb-4 text-sm leading-relaxed text-slate-600">
                            {gruppoDaSpostare?.label}: il gruppo si sposta intero.{" "}
                            {spostaOltreMassimo
                                ? "Resta sulla pagina scelta anche se non c'è posto: poi dovrai togliere o spostare qualcosa."
                                : "Le referenze che non ci stanno proseguono sulle pagine successive."}
                        </p>
                        <FormLabel htmlFor="menabo-pagina-di-arrivo">Pagina</FormLabel>
                        <FormSelect
                            id="menabo-pagina-di-arrivo"
                            value={paginaScelta}
                            onChange={e => setPaginaScelta(e.target.value)}
                        >
                            <option value="" disabled>Scegli la pagina</option>
                            {gruppoDaSpostare && Array.from({ length: effectivePageCount }, (_, pageIdx) => {
                                const etichetta = mergedPageLabels[pageIdx]?.text;
                                const attuale = giaSullaPagina(gruppoDaSpostare.groupId, pageIdx);
                                const referenze = (paginated[pageIdx] ?? []).reduce((somma, i) => somma + i.records.length, 0);
                                return (
                                    <option key={pageIdx} value={pageIdx} disabled={!!etichetta || attuale}>
                                        Pagina {pageIdx + 1}, {etichetta
                                            ? `bloccata da ${etichetta}`
                                            : attuale
                                                ? "pagina attuale"
                                                : `${referenze} ${referenze === 1 ? "referenza" : "referenze"} su ${getMaxCellsForPage(pageIdx)}`}
                                    </option>
                                );
                            })}
                        </FormSelect>
                        {riscontroPaginaScelta && (
                            <p
                                role="status"
                                className={clsx(
                                    "mt-3 text-sm",
                                    riscontroPaginaScelta.tono === "info" ? "text-slate-600" : "font-medium text-amber-700 dark:text-amber-300",
                                )}
                            >
                                {[riscontroPaginaScelta.titolo, riscontroPaginaScelta.dettaglio].filter(Boolean).join(". ")}.
                            </p>
                        )}
                    </Dialog.Description>
                    <Dialog.Footer>
                        <Button type="button" variant="outline-secondary" onClick={chiudiSpostamento}>
                            Annulla
                        </Button>
                        <Button type="button" variant="primary" disabled={paginaScelta === ""} onClick={confermaSpostamento}>
                            Sposta
                        </Button>
                    </Dialog.Footer>
                </Dialog.Panel>
            </Dialog>

            <Dialog
                open={!!pendingPageRemoval}
                onClose={() => setPendingPageRemoval(null)}
                className="z-[100000]"
                centered
            >
                <Dialog.Panel>
                    <Dialog.Title>Rimuovi pagina</Dialog.Title>
                    <Dialog.Description>
                        <p className="text-sm leading-relaxed text-slate-600">
                            La pagina {pendingPageRemoval ? pendingPageRemoval.pageIndex + 1 : ""} contiene{" "}
                            {pendingPageRemoval?.referenceCount ?? 0}{" "}
                            {(pendingPageRemoval?.referenceCount ?? 0) === 1 ? "referenza" : "referenze"}
                            {pendingPageRemoval?.hasLabel ? " e un'etichetta" : ""}. Vuoi rimuoverla comunque?
                        </p>
                    </Dialog.Description>
                    <Dialog.Footer>
                        <Button type="button" variant="outline-secondary" onClick={() => setPendingPageRemoval(null)}>
                            Annulla
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            onClick={() => {
                                if (!pendingPageRemoval) return;
                                removePageAtIndex(pendingPageRemoval.pageIndex);
                            }}
                        >
                            Rimuovi
                        </Button>
                    </Dialog.Footer>
                </Dialog.Panel>
            </Dialog>

            {/* I20-1256: conferma del numero di pagine scritto a mano */}
            <Dialog
                open={!!pendingPageCountChange}
                onClose={() => setPendingPageCountChange(null)}
                className="z-[100000]"
                centered
            >
                <Dialog.Panel>
                    <Dialog.Title>Elimina pagine</Dialog.Title>
                    <Dialog.Description>
                        {pendingPageCountChange && (
                            <p className="text-sm leading-relaxed text-slate-600">
                                Stai passando da {pendingPageCountChange.da} a {pendingPageCountChange.a}{" "}
                                {pendingPageCountChange.a === 1 ? "pagina" : "pagine"}: si eliminano{" "}
                                {pendingPageCountChange.tolte === 1 ? "l'ultima pagina" : `le ultime ${pendingPageCountChange.tolte} pagine`}
                                {pendingPageCountChange.etichette > 0
                                    ? `, con ${pendingPageCountChange.etichette} ${pendingPageCountChange.etichette === 1 ? "etichetta" : "etichette"}`
                                    : ""}
                                {pendingPageCountChange.referenze > 0
                                    ? `, e ${pendingPageCountChange.referenze} ${pendingPageCountChange.referenze === 1 ? "referenza torna disponibile" : "referenze tornano disponibili"} nell'elenco dei gruppi`
                                    : ""}
                                . Confermi?
                            </p>
                        )}
                    </Dialog.Description>
                    <Dialog.Footer>
                        <Button type="button" variant="outline-secondary" onClick={() => setPendingPageCountChange(null)}>
                            Annulla
                        </Button>
                        <Button
                            type="button"
                            variant="danger"
                            onClick={() => {
                                if (!pendingPageCountChange) return;
                                applyPageCount(pendingPageCountChange.a);
                                setPendingPageCountChange(null);
                            }}
                        >
                            Elimina pagine
                        </Button>
                    </Dialog.Footer>
                </Dialog.Panel>
            </Dialog>

            <Dialog
                open={isClearAllDialogOpen}
                onClose={() => setIsClearAllDialogOpen(false)}
                className="z-[100000]"
                centered
            >
                <Dialog.Panel>
                    <Dialog.Title>Elimina tutto</Dialog.Title>
                    <Dialog.Description>
                        <p className="text-sm leading-relaxed text-slate-600">
                            Verranno rimosse tutte le referenze e le etichette del menabò corrente.
                        </p>
                    </Dialog.Description>
                    <Dialog.Footer>
                        <Button type="button" variant="outline-secondary" onClick={() => setIsClearAllDialogOpen(false)}>
                            Annulla
                        </Button>
                        <Button type="button" variant="danger" onClick={clearAllContent}>
                            Elimina tutto
                        </Button>
                    </Dialog.Footer>
                </Dialog.Panel>
            </Dialog>
        </div>
    );
}
