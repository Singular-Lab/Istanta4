import MaintenanceBanner from "@/components/MaintenanceBanner";
import { SocketProvider } from "@/hooks/useSocket";
import { useFetchAvvisoManutenzione } from "@/query/query";
import { twMerge } from "@/utils/twMerge";
import { useEffect, type ReactNode } from "react";

/**
 * Il guscio dell'ambiente del sito web: prende tutta la finestra, senza il menu del gestionale. La finestra
 * non scorre: sotto la barra ogni scheda scorre per conto suo, e la Regia riempie l'altezza che c'è.
 */
export function Ambiente({ children }: { children: ReactNode }) {
  const avviso = useFetchAvvisoManutenzione();

  // Sta in una scheda del browser accanto a quella del gestionale: il titolo le distingue
  useEffect(() => {
    const prima = document.title;
    document.title = prima ? `Sito web, ${prima}` : "Sito web";
    return () => {
      document.title = prima;
    };
  }, []);

  return (
    <SocketProvider>
      <MaintenanceBanner />
      {/* L'avviso di manutenzione è fisso in alto, alto 40 px: la barra comincia sotto */}
      <div className={twMerge("flex h-dvh flex-col bg-slate-100", avviso.data?.attivo && "pt-10")}>{children}</div>
    </SocketProvider>
  );
}

/** Il contenuto di una scheda che si legge dall'alto in basso: centrato, senza diventare troppo largo. */
export const Colonna = ({ children }: { children: ReactNode }) => (
  <div className="mx-auto flex w-full max-w-[80rem] flex-col gap-6 px-4 py-6 sm:px-6">{children}</div>
);
