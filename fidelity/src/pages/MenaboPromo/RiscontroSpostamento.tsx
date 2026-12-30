import Button from "@/components/Base/Button";
import IconButton, { type NomeIcona } from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import clsx from "clsx";
import type { Riscontro, TonoRiscontro } from "./menaboSpostamento";

const TONI: Record<TonoRiscontro, { icona: NomeIcona; bordo: string; colore: string }> = {
    info: { icona: "Move", bordo: "border-primary", colore: "text-primary" },
    attenzione: { icona: "TriangleAlert", bordo: "border-amber-500", colore: "text-amber-600 dark:text-amber-300" },
    errore: { icona: "Lock", bordo: "border-danger", colore: "text-danger dark:text-red-300" },
};

interface RiscontroSpostamentoProps {
    riscontro: Riscontro | null;
    /** Presenti solo a spostamento fatto: durante il trascinamento la striscia non ha comandi. */
    onAnnulla?: () => void;
    onChiudi?: () => void;
}

/**
 * Riscontro dello spostamento di un gruppo nel menabò (spec fidelity/menabo-promo, proposta
 * SGP-32FA06D4CA57). Sta fermo in basso nell'area di lavoro, quindi si vede a qualunque zoom e
 * scorrimento. Lascia passare il puntatore: durante il trascinamento il rilascio arriva alla pagina.
 */
export default function RiscontroSpostamento({ riscontro, onAnnulla, onChiudi }: RiscontroSpostamentoProps) {
    const tono = riscontro ? TONI[riscontro.tono] : null;

    return (
        <div
            role="status"
            aria-label="Spostamento del gruppo"
            className="pointer-events-none absolute inset-x-0 bottom-4 z-50 flex justify-center px-4"
        >
            {riscontro && tono && (
                <div
                    data-tono={riscontro.tono}
                    className={clsx("flex max-w-2xl items-center gap-3 rounded-card border-2 bg-white px-4 py-3 shadow-lg", tono.bordo)}
                >
                    <Lucide icon={tono.icona} aria-hidden="true" className={clsx("h-5 w-5 flex-shrink-0", tono.colore)} />
                    <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-slate-800">{riscontro.titolo}</p>
                        {riscontro.dettaglio && (
                            <p className="mt-0.5 break-words text-xs text-slate-600">{riscontro.dettaglio}</p>
                        )}
                    </div>
                    {onAnnulla && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline-secondary"
                            className="pointer-events-auto flex-shrink-0"
                            onClick={onAnnulla}
                        >
                            Annulla
                        </Button>
                    )}
                    {onChiudi && (
                        <IconButton
                            icona="X"
                            etichetta="Chiudi il messaggio"
                            misura="sm"
                            suggerimento={false}
                            className="pointer-events-auto flex-shrink-0"
                            onClick={onChiudi}
                        />
                    )}
                </div>
            )}
        </div>
    );
}
