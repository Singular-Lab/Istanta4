import Button from "@/components/Base/Button";
import { FormCheck, FormInput } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import Segmenti from "@/components/Base/Segmenti";
import clsx from "clsx";
import type { Ref } from "react";
import type { MenaboCampoAnteprima } from "../../../lib/types";

export interface RecordPreviewItem {
    descrizione: string;
    codice: string;
    foto_url?: string;
    /** Record grezzo: l'anteprima ne mostra i campi scelti dall'agenzia lib (campi_anteprima). */
    record: Record<string, string>;
}

export function hexToRgba(hex: string, a: number) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${a})`;
}

export function cleanRecordText(value: unknown) {
    return String(value ?? "").trim();
}

/** Le due schede del pannello quando il cliente ha l'unione dei gruppi. */
export type SchedaAnteprima = "referenze" | "unione";

export interface GruppoDellUnione {
    groupId: string;
    label: string;
    /** Pagine (da 1) su cui il gruppo è collocato; vuoto = non collocato. */
    pagine: number[];
}

export interface GruppoUnibile extends GruppoDellUnione {
    /** Già nell'unione del gruppo selezionato: spuntato e non modificabile. */
    giaUnito: boolean;
    spuntato: boolean;
}

export interface UnioneAnteprima {
    /** Numero dell'unione del gruppo selezionato («Unione n»); assente se il gruppo non è unito. */
    numero?: number;
    /** Gruppi dell'unione del gruppo selezionato, lui compreso. */
    gruppiUniti: GruppoDellUnione[];
    /** true se nel menabò non c'è nessun altro gruppo da unire. */
    nessunAltroGruppo: boolean;
    /** Gruppi da mostrare nell'elenco, già filtrati dalla ricerca. */
    gruppi: GruppoUnibile[];
    /** Quanti gruppi sono spuntati per l'unione: con nessuno, «Unisci» resta spento. */
    scelti: number;
    ricerca: string;
    onRicerca: (testo: string) => void;
    onAlterna: (groupId: string) => void;
    onUnisci: () => void;
    onSciogli: () => void;
    /** Elenco dei gruppi: il Ctrl+clic in pagina ci porta in vista il gruppo spuntato. */
    elencoRef?: Ref<HTMLDivElement>;
}

export interface AnteprimaReferenzeProps {
    /** Etichetta del gruppo selezionato. */
    titolo: string;
    /** Colore del gruppo, esadecimale #rrggbb. */
    colore: string;
    referenze: RecordPreviewItem[];
    /** Pagine del gruppo, per esempio «3 di 3-4». */
    pagine: string;
    campiAnteprima: MenaboCampoAnteprima[];
    codiciCopiati: boolean;
    onCopiaCodici: () => void;
    onChiudi: () => void;
    /** Presente solo per i clienti con l'unione dei gruppi: il pannello si divide in due schede. */
    unione?: UnioneAnteprima;
    scheda: SchedaAnteprima;
    onScheda: (scheda: SchedaAnteprima) => void;
}

/**
 * Pannello di anteprima del gruppo selezionato nel menabò. Le referenze hanno tutta l'altezza sotto
 * l'intestazione e scorrono dentro il pannello; con l'unione dei gruppi l'unione sta in una scheda
 * a parte, così su uno schermo basso non toglie spazio alle referenze.
 */
export default function AnteprimaReferenze({
    titolo,
    colore,
    referenze,
    pagine,
    campiAnteprima,
    codiciCopiati,
    onCopiaCodici,
    onChiudi,
    unione,
    scheda,
    onScheda,
}: AnteprimaReferenzeProps) {
    const schedaAperta: SchedaAnteprima = unione ? scheda : "referenze";
    const senzaCodici = referenze.every(item => !item.codice || item.codice === "—");

    return (
        <aside
            aria-label="Anteprima referenze"
            className="absolute inset-y-0 right-0 z-30 flex w-full max-w-lg flex-shrink-0 flex-col overflow-hidden border-l border-slate-200/80 bg-white shadow-2xl dark:border-darkmode-400 dark:bg-darkmode-600 lg:static lg:z-auto lg:w-[clamp(20rem,30vw,32rem)] lg:max-w-none lg:shadow-none"
        >
            <div className="flex flex-shrink-0 items-start justify-between gap-3 border-b border-slate-200/80 bg-slate-50/80 px-4 py-3 dark:border-darkmode-400 dark:bg-darkmode-700/40">
                <div className="flex min-w-0 items-start gap-2.5">
                    <span
                        className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-control border"
                        style={{
                            color: colore,
                            borderColor: hexToRgba(colore, 0.28),
                            background: hexToRgba(colore, 0.08),
                        }}
                    >
                        <Lucide icon="List" className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                        <p className="title-eyebrow">Anteprima referenze</p>
                        <h2 className="title-card truncate dark:text-slate-100" title={titolo}>{titolo}</h2>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-300" data-testid="menabo-anteprima-riepilogo">
                            <span className="tabular-nums">{referenze.length}</span> {referenze.length === 1 ? "referenza" : "referenze"}
                            {" "}<span className="text-slate-300 dark:text-darkmode-400">·</span>{" "}
                            pagina <span className="tabular-nums">{pagine}</span>
                        </p>
                    </div>
                </div>
                <div className="flex flex-shrink-0 items-center gap-1">
                    <IconButton
                        icona={codiciCopiati ? "Check" : "Copy"}
                        etichetta={codiciCopiati ? "Codici copiati" : "Copia tutti i codici"}
                        variante="outline"
                        misura="sm"
                        onClick={onCopiaCodici}
                        disabled={senzaCodici}
                        className={clsx(codiciCopiati && "text-success")}
                    />
                    <IconButton
                        icona="PanelRightClose"
                        etichetta="Nascondi anteprima"
                        misura="sm"
                        onClick={onChiudi}
                    />
                </div>
            </div>

            {unione && (
                <div className="flex-shrink-0 border-b border-slate-200/80 px-4 py-2 dark:border-darkmode-400">
                    <Segmenti<SchedaAnteprima>
                        etichetta="Contenuto del pannello"
                        valore={schedaAperta}
                        onChange={onScheda}
                        className="w-full text-xs"
                        opzioni={[
                            { valore: "referenze", etichetta: "Referenze", conteggio: referenze.length },
                            { valore: "unione", etichetta: "Unione di gruppi" },
                        ]}
                    />
                </div>
            )}

            {unione && schedaAperta === "unione"
                ? <SchedaUnione unione={unione} />
                : <ElencoReferenze referenze={referenze} colore={colore} campiAnteprima={campiAnteprima} />}
        </aside>
    );
}

function ElencoReferenze({
    referenze,
    colore,
    campiAnteprima,
}: {
    referenze: RecordPreviewItem[];
    colore: string;
    campiAnteprima: MenaboCampoAnteprima[];
}) {
    return (
        <div className="min-h-0 flex-1 overflow-y-auto p-3" data-testid="menabo-anteprima-referenze">
            {referenze.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-5 text-center text-sm text-slate-400">
                    <Lucide icon="ImageOff" className="h-6 w-6 text-slate-300" />
                    Nessuna referenza disponibile per il gruppo selezionato.
                </div>
            ) : (
                <ul className="flex flex-col gap-2">
                    {referenze.map((preview, index) => (
                        <li
                            key={`${preview.codice}-${index}`}
                            className="flex gap-3 rounded-control border border-slate-200/80 bg-slate-50/70 p-2.5 transition-colors hover:border-slate-300 hover:bg-white dark:border-darkmode-400 dark:bg-darkmode-700/30 dark:hover:bg-darkmode-700/60"
                        >
                            <div className="relative flex h-24 w-24 flex-shrink-0 items-center justify-center overflow-hidden rounded-control border border-slate-200 bg-white dark:border-darkmode-400 dark:bg-darkmode-600">
                                <Lucide icon="Image" className="h-6 w-6 text-slate-300" />
                                {preview.foto_url && (
                                    <img
                                        src={preview.foto_url}
                                        alt=""
                                        className="absolute inset-0 h-full w-full object-contain p-1"
                                        loading="lazy"
                                        onError={e => {
                                            e.currentTarget.style.display = "none";
                                        }}
                                    />
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                    <span
                                        className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
                                        style={{ background: colore }}
                                    />
                                    <span className="truncate text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-100">
                                        {preview.codice}
                                    </span>
                                </div>
                                <div
                                    className="mt-1 text-xs leading-snug text-slate-500 dark:text-slate-300"
                                    style={{
                                        display: "-webkit-box",
                                        WebkitLineClamp: 2,
                                        WebkitBoxOrient: "vertical",
                                        overflow: "hidden",
                                    }}
                                    title={preview.descrizione}
                                >
                                    {preview.descrizione}
                                </div>
                                {campiAnteprima.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-1">
                                        {campiAnteprima.map(campo => {
                                            const valore = cleanRecordText(preview.record[campo.nome_campo]);
                                            if (!valore) return null;

                                            return (
                                                <span
                                                    key={campo.nome_campo}
                                                    className="inline-flex max-w-full items-center gap-1 rounded-control border border-slate-200 bg-white px-2 py-1 text-2xs font-medium text-slate-500 dark:border-darkmode-400 dark:bg-darkmode-600 dark:text-slate-300"
                                                    title={`${campo.label}: ${valore}`}
                                                >
                                                    <span className="text-slate-400">{campo.label}</span>
                                                    <span className="truncate text-slate-700 dark:text-slate-100">{valore}</span>
                                                </span>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function SchedaUnione({ unione }: { unione: UnioneAnteprima }) {
    return (
        <div className="flex min-h-0 flex-1 flex-col px-4 py-3 text-xs" data-testid="menabo-unione">
            {unione.numero ? (
                // Con tanti gruppi uniti la descrizione scorre da sola e lascia spazio all'elenco
                <div className="max-h-40 flex-shrink-0 overflow-y-auto">
                    <p className="mb-2 text-slate-500">
                        <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full bg-primary align-middle" />
                        Unione {unione.numero}: le referenze di questi gruppi seguono un solo ordine merceologico.
                    </p>
                    <ul className="mb-2 list-disc pl-4 text-slate-500" data-testid="menabo-unione-pagine">
                        {unione.gruppiUniti.map(gruppo => (
                            <li key={gruppo.groupId}>
                                {gruppo.label}
                                <span className="ml-1 text-slate-400">{gruppo.pagine.length > 0 ? `· pag. ${gruppo.pagine.join(", ")}` : "· non collocato"}</span>
                            </li>
                        ))}
                    </ul>
                    <Button type="button" size="xs" variant="outline-secondary" onClick={unione.onSciogli}>
                        Sciogli unione
                    </Button>
                </div>
            ) : (
                <p className="flex-shrink-0 text-slate-500">
                    Scegli i gruppi da unire a questo: le loro referenze seguono un solo ordine merceologico, anche su pagine diverse.
                </p>
            )}
            <FormInput
                type="search"
                value={unione.ricerca}
                onChange={e => unione.onRicerca(e.target.value)}
                placeholder="Cerca un tema o un gruppo…"
                aria-label="Cerca fra i gruppi da unire"
                className="mt-2 flex-shrink-0 !py-1.5 text-xs"
                data-testid="menabo-unione-ricerca"
            />
            <p className="mt-1 flex-shrink-0 text-2xs text-slate-400">Ctrl/Cmd + clic su un gruppo in pagina lo spunta qui.</p>
            <div
                ref={unione.elencoRef}
                className="mt-1.5 min-h-0 flex-1 overflow-y-auto rounded-control border border-slate-200/80 dark:border-darkmode-400"
                data-testid="menabo-unione-elenco"
            >
                {unione.nessunAltroGruppo ? (
                    <div className="px-2.5 py-2 text-slate-400">Nessun altro gruppo nel menabò.</div>
                ) : unione.gruppi.length === 0 ? (
                    <div className="px-2.5 py-2 text-slate-400">Nessun gruppo corrisponde alla ricerca.</div>
                ) : unione.gruppi.map(gruppo => {
                    const idCheck = `unione-gruppo-${gruppo.groupId}`;
                    return (
                        <FormCheck
                            key={gruppo.groupId}
                            data-gruppo-unibile={gruppo.groupId}
                            className="items-start px-2.5 py-1.5 hover:bg-slate-50 dark:hover:bg-darkmode-700/40"
                        >
                            <FormCheck.Input
                                id={idCheck}
                                type="checkbox"
                                className="mt-0.5 shrink-0"
                                checked={gruppo.giaUnito || gruppo.spuntato}
                                disabled={gruppo.giaUnito}
                                onChange={() => unione.onAlterna(gruppo.groupId)}
                            />
                            <FormCheck.Label htmlFor={idCheck} className="min-w-0 flex-1 break-words">
                                {gruppo.label}
                                <span className="ml-1 text-slate-400">
                                    {gruppo.pagine.length > 0 ? `· pag. ${gruppo.pagine.join(", ")}` : ""}
                                </span>
                            </FormCheck.Label>
                        </FormCheck>
                    );
                })}
            </div>
            <Button
                type="button"
                size="xs"
                variant="primary"
                className="mt-2 flex-shrink-0 self-start"
                disabled={unione.scelti === 0}
                onClick={unione.onUnisci}
            >
                {unione.numero ? "Aggiungi all'unione" : "Unisci"}
            </Button>
        </div>
    );
}
