import Button from "@/components/Base/Button";
import Lucide from "@/components/Base/Lucide";
import type { ReactNode } from "react";

/** Quello che serve alla finestra del QR. */
export interface ConQr {
  nome: string;
  url: string | null;
}

interface RigaIndirizzoProps {
  nome: string;
  /** Quello che lo distingue: l'indirizzo sul sito, o la via di un punto vendita. */
  dettaglio: string;
  /** L'indirizzo completo; null finché quello pubblico del sito non è confermato. */
  url: string | null;
  onQr: (conQr: ConQr) => void;
  /** Altri comandi, prima del QR. */
  children?: ReactNode;
}

/** Un indirizzo del sito con il suo QR. */
export const RigaIndirizzo = ({ nome, dettaglio, url, onQr, children }: RigaIndirizzoProps) => (
  <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
    <div className="min-w-0">
      <p className="font-medium text-slate-800">{nome}</p>
      <p className="text-sm text-slate-500 [overflow-wrap:anywhere]">{dettaglio}</p>
    </div>
    <div className="flex flex-none gap-2">
      {children}
      <Button type="button" variant="outline-secondary" size="sm" aria-label={`QR di ${nome}`} onClick={() => onQr({ nome, url })}>
        <Lucide icon="QrCode" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
        QR
      </Button>
    </div>
  </li>
);
