import Notifica, {
  isContenutoNotifica,
  type ContenutoNotifica,
  type TonoNotifica,
  type VoceNotifica,
} from "@/components/Base/Notifica";
import { ascoltaDissincronia, registraNotifica } from "@/utils/erroriServizi";
import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type { ContenutoNotifica, TonoNotifica } from "@/components/Base/Notifica";

export interface OpzioniNotifica {
    variant?: TonoNotifica;
    /** Millisecondi prima della chiusura automatica; 0 = resta finché non la si chiude. */
    duration?: number;
    /**
     * Notifiche con la stessa chiave non si accumulano. Per i contenuti strutturati e per i testi la
     * chiave si ricava da tipo e testo; serve passarla solo per un contenuto JSX libero.
     */
    chiave?: string;
    /** @deprecated Le notifiche compaiono sempre in alto a destra: l'opzione è ignorata. */
    position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'top-center' | 'bottom-center';
    /** @deprecated Le notifiche hanno una sola animazione: l'opzione è ignorata. */
    animation?: 'slide' | 'fade' | 'scale';
}

type Mostra = (titolo: string, dettaglio?: ReactNode, opzioni?: Omit<OpzioniNotifica, "variant"> & Pick<ContenutoNotifica, "azione">) => void;

interface NotificationContextProps {
    /** Mostra una notifica: un contenuto strutturato ({ titolo, dettaglio }), un testo o, per compatibilità, del JSX. */
    showNotification: (content: ReactNode | ContenutoNotifica, options?: OpzioniNotifica) => void;
    /** Scorciatoie con il contenuto strutturato: notifica.errore("Salvataggio non riuscito", motivo). */
    notifica: { successo: Mostra; errore: Mostra; avviso: Mostra; info: Mostra };
}

/** Notifiche visibili insieme: le altre aspettano che se ne chiuda una. */
export const MASSIMO_NOTIFICHE_VISIBILI = 3;

const DURATE: Record<TonoNotifica, number> = {
    success: 4000,
    info: 5000,
    warning: 8000,
    error: 8000,
};
const DURATA_SENZA_TONO = 5000;

const NotificationContext = createContext<NotificationContextProps | undefined>(undefined);

/** Chiave di deduplica: tipo più testo per i contenuti strutturati e per le stringhe; niente per il JSX libero. */
function chiaveDi(contenuto: ReactNode | ContenutoNotifica, tono: TonoNotifica | undefined, chiave?: string): string | undefined {
    if (chiave) return chiave;
    if (isContenutoNotifica(contenuto)) {
        const dettaglio = typeof contenuto.dettaglio === "string" ? contenuto.dettaglio : "";
        return `${tono ?? ""}|${contenuto.titolo}|${dettaglio}`;
    }
    if (typeof contenuto === "string" || typeof contenuto === "number") return `${tono ?? ""}|${contenuto}`;
    return undefined;
}

let progressivo = 0;

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [voci, setVoci] = useState<VoceNotifica[]>([]);

    const rimuovi = useCallback((id: string) => {
        setVoci((prima) => prima.filter((voce) => voce.id !== id));
    }, []);

    const showNotification = useCallback((content: ReactNode | ContenutoNotifica, options?: OpzioniNotifica) => {
        const tono = options?.variant;
        const chiave = chiaveDi(content, tono, options?.chiave);
        setVoci((prima) => {
            // La stessa notifica già presente (visibile o in coda) conta una ripetizione invece di duplicarsi
            if (chiave) {
                const indice = prima.findIndex((voce) => voce.chiave === chiave);
                if (indice >= 0) {
                    const aggiornate = [...prima];
                    aggiornate[indice] = { ...prima[indice], ripetizioni: prima[indice].ripetizioni + 1 };
                    return aggiornate;
                }
            }
            progressivo += 1;
            return [
                ...prima,
                {
                    id: `notifica-${progressivo}`,
                    chiave,
                    contenuto: content,
                    tono,
                    durata: options?.duration ?? (tono ? DURATE[tono] : DURATA_SENZA_TONO),
                    ripetizioni: 1,
                },
            ];
        });
    }, []);

    const notifica = useMemo(() => {
        const crea = (tono: TonoNotifica): Mostra => (titolo, dettaglio, opzioni) => {
            const { azione, ...resto } = opzioni ?? {};
            showNotification({ titolo, dettaglio, azione }, { ...resto, variant: tono });
        };
        return { successo: crea("success"), errore: crea("error"), avviso: crea("warning"), info: crea("info") };
    }, [showNotification]);

    // Rende showNotification disponibile ai gestori globali di React Query (errori Istanta/Correggo)
    useEffect(() => {
        registraNotifica(showNotification);
        return () => registraNotifica(null);
    }, [showNotification]);

    // In development Istanta puo non rispondere: il server salva solo in FP e qui lo si dice
    useEffect(() => ascoltaDissincronia(), []);

    // Valore stabile: aggiungere o togliere una notifica non deve far ridisegnare chi usa useNotification
    const value = useMemo(() => ({ showNotification, notifica }), [showNotification, notifica]);

    return (
        <NotificationContext.Provider value={value}>
            {children}
            <div
                role="status"
                aria-live="polite"
                className="pointer-events-none fixed right-4 top-4 z-[100000] flex flex-col items-end gap-2"
            >
                {voci.slice(0, MASSIMO_NOTIFICHE_VISIBILI).map((voce) => (
                    <Notifica key={voce.id} voce={voce} onChiudi={rimuovi} />
                ))}
            </div>
        </NotificationContext.Provider>
    );
};

export const useNotification = () => {
    const context = useContext(NotificationContext);
    if (context === undefined) {
        throw new Error("useNotification must be used within a NotificationProvider");
    }
    return context;
};
