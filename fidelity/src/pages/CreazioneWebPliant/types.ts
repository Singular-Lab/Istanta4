export const ItemTypes = {
  ELEMENT: "element",
} as const;

/** Un blocco del pannello "Blocchi", da creare dove viene lasciato. */
interface BloccoNuovo {
  isNew: true;
  type: string;
}

/** Un blocco già nella pagina, preso dalla sua maniglia. */
interface BloccoEsistente {
  isNew: false;
  id: string;
  index: number;
  parentId: string;
}

export type BloccoTrascinato = BloccoNuovo | BloccoEsistente;
