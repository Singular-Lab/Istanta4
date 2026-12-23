import { createContext, useContext } from "react";
import type { Config } from "../../../lib/types";

/** Ciò che serve a ogni blocco del canvas, a qualunque profondità stia. */
export interface ContestoCanvas {
  config: Config | undefined;
  idArea: string;
  idCanale: string;
  idBloccoSelezionato: string | null;
  nomeUtente: (id: string) => string | undefined;
  onSeleziona: (id: string) => void;
  onElimina: (id: string) => void;
  onPolicy: (id: string) => void;
  onBlocca: (id: string) => void;
  onInserisci: (tipo: string, idContenitore: string, indice: number) => void;
  onSposta: (id: string, idVicino: string) => void;
  onSpostaNelContenitore: (id: string, idContenitore: string, indice: number) => void;
}

const Contesto = createContext<ContestoCanvas | null>(null);

export const CanvasProvider = Contesto.Provider;

export function useCanvas(): ContestoCanvas {
  const contesto = useContext(Contesto);
  if (!contesto) throw new Error("useCanvas va usato dentro CanvasProvider");
  return contesto;
}
