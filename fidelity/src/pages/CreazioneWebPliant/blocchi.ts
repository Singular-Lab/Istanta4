import { v4 as uuidv4 } from "uuid";
import type { NomeIcona } from "@/components/Base/IconButton";
import { TIPO_PAGINA } from "../../../lib/enums";
import type { PageLayoutItem } from "../../../lib/types";

export type TipoBlocco = PageLayoutItem["type"];

interface DefinizioneBlocco {
  tipo: string;
  nome: string;
  icona: NomeIcona;
}

/** I blocchi che si possono mettere in una pagina, nei gruppi del pannello "Blocchi". */
export const GRUPPI_BLOCCHI: { titolo: string; blocchi: DefinizioneBlocco[] }[] = [
  {
    titolo: "Struttura",
    blocchi: [
      { tipo: "row", nome: "Riga", icona: "Rows2" },
      { tipo: "col", nome: "Colonna", icona: "Columns2" },
      { tipo: "space", nome: "Spazio", icona: "RectangleHorizontal" },
    ],
  },
  {
    titolo: "Volantino",
    blocchi: [
      { tipo: "carousel", nome: "Carosello", icona: "GalleryHorizontal" },
      { tipo: "griglia_referenze", nome: "Griglia referenze", icona: "LayoutGrid" },
      { tipo: "pdf_volantino", nome: "PDF volantino", icona: "FileText" },
      { tipo: "ricetta_ai", nome: "Ricetta AI", icona: "BrainCircuit" },
    ],
  },
  {
    titolo: "Contenuti",
    blocchi: [
      { tipo: "banner", nome: "Banner", icona: "PictureInPicture" },
      { tipo: "image", nome: "Immagine", icona: "Image" },
      { tipo: "video", nome: "Video", icona: "Video" },
      { tipo: "text", nome: "Testo", icona: "Type" },
      { tipo: "html", nome: "HTML", icona: "Code" },
      { tipo: "ruota_della_fortuna", nome: "Ruota della fortuna", icona: "CircleDashed" },
    ],
  },
];

const PER_TIPO = new Map(GRUPPI_BLOCCHI.flatMap((gruppo) => gruppo.blocchi).map((blocco) => [blocco.tipo, blocco]));

export const definizioneBlocco = (tipo: string): DefinizioneBlocco =>
  PER_TIPO.get(tipo) ?? { tipo, nome: "Blocco", icona: "Square" };

export const tipoBloccoValido = (tipo: unknown): tipo is string => typeof tipo === "string" && PER_TIPO.has(tipo);

/** Righe e colonne: gli unici blocchi che ne contengono altri. */
export const eContenitore = (tipo: string) => tipo === "row" || tipo === "col";

export const NOME_TIPO_PAGINA: Record<TIPO_PAGINA, string> = {
  [TIPO_PAGINA.HOMEPAGE]: "Homepage",
  [TIPO_PAGINA.CATEGORIA]: "Categoria",
  [TIPO_PAGINA.PRODOTTO]: "Prodotto",
  [TIPO_PAGINA.RICETTA]: "Ricetta",
  [TIPO_PAGINA.RICETTA_AI]: "Ricetta AI",
  [TIPO_PAGINA.PROMOZIONE]: "Promozione",
  [TIPO_PAGINA.WISHLIST]: "Wishlist",
};

/** Un blocco vuoto del tipo scelto. */
export const nuovoBlocco = (tipo: string, idContenitore: string): PageLayoutItem =>
  ({
    id: uuidv4(),
    user_locked: { locked: false, user_id: "" },
    type: tipo,
    content: {},
    parentId: idContenitore,
    children: eContenitore(tipo) ? [] : undefined,
    policy: { locked: false, visualizzazione: [], filtri_contenuto: [] },
  }) as unknown as PageLayoutItem;

/** Copia di un blocco con id nuovi, anche per i blocchi che contiene e per i suoi keyframe. */
export const copiaBlocco = (blocco: PageLayoutItem, idContenitore: string): PageLayoutItem => {
  const id = uuidv4();
  return {
    ...blocco,
    id,
    parentId: idContenitore,
    user_locked: { locked: false, user_id: "" },
    children: blocco.children?.map((figlio) => copiaBlocco(figlio, id)),
    keyframes: blocco.keyframes?.map((keyframe) => ({
      ...keyframe,
      id: `keyframe-${uuidv4()}`,
      targetComponentId: id,
      modification: keyframe.modification && { ...keyframe.modification, elementId: id },
    })),
  } as PageLayoutItem;
};
