import { RigaEspandibile, useEspandibile } from "@/components/Base/Espandibile";
import type { CSSProperties, ReactNode } from "react";

/** Una cosa letta dal volantino: com'è adesso, e aprendola come si cambia. */
export function RigaAspetto({
  titolo,
  descrizione,
  immagine,
  fondo,
  children,
}: {
  titolo: string;
  descrizione: ReactNode;
  /** L'indirizzo della miniatura. */
  immagine: string | null;
  /** Il colore dietro la miniatura. */
  fondo?: CSSProperties;
  children: ReactNode;
}) {
  const { aperto, setAperto, idContenuto } = useEspandibile();
  return (
    <li>
      <RigaEspandibile aperto={aperto} onCambia={setAperto} controlla={idContenuto} freccia="fine" className="gap-3 px-4 py-3">
        <span className="flex h-14 w-24 flex-none items-center justify-center overflow-hidden rounded-control bg-slate-100 bg-cover bg-center p-1.5" style={fondo}>
          {immagine && <img src={immagine} alt="" className="max-h-full max-w-full object-contain" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-slate-800">{titolo}</span>
          <span className="line-clamp-2 text-sm text-slate-600">{descrizione}</span>
        </span>
      </RigaEspandibile>
      {aperto && (
        <div id={idContenuto} className="flex flex-col gap-4 px-4 pb-5 pt-1">
          {children}
        </div>
      )}
    </li>
  );
}
