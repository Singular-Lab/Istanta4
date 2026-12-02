export type TipoCampo = "testo" | "numero" | "booleano" | "data" | "oggetto" | "url" | "elenco";
export type TipoParametro = "testo" | "intero" | "booleano" | "elenco" | "filtri" | "data";
export type NomeFunzione = "percentuale_sconto" | "concat" | "se_vuoto" | "arrotonda" | "data" | "url" | "maiuscolo" | "minuscolo";

export interface CampoCatalogo {
  /** Percorso nella riga annidata: "promozione.nome" è il campo nome dell'oggetto promozione. */
  campo: string;
  tipo: TipoCampo;
  etichetta: string;
  /** Per un elenco: il tipo delle voci o i campi di ogni voce. */
  voci?: TipoCampo | CampoCatalogo[];
  /** Esce solo se indicato fra i campi. */
  suRichiesta?: boolean;
  /** Oggetto con campi dell'installazione: si può chiedere anche un suo sotto-campo non elencato. */
  liberi?: boolean;
}

export interface ParametroDato {
  nome: string;
  tipo: TipoParametro;
  titolo: string;
  descrizione: string;
  obbligatorio?: boolean;
  valori?: string[];
  predefinito?: unknown;
}

/** Un campo scelto: senza `come` esce nella sua posizione annidata, con `come` esce piatto con quel nome. */
export interface CampoScelto {
  campo: string;
  come: string;
}

export type ArgomentoCalcolato = { campo: string } | { valore: string | number };

export interface CampoCalcolato {
  come: string;
  funzione: NomeFunzione;
  argomenti: ArgomentoCalcolato[];
}

export interface FunzioneCalcolata {
  nome: NomeFunzione;
  titolo: string;
  descrizione: string;
  minArgomenti: number;
  maxArgomenti: number | null;
  argomenti: string[];
}

export interface DatoCatalogo {
  codice: string;
  titolo: string;
  descrizione: string;
  parametri: ParametroDato[];
  campi: CampoCatalogo[];
  campiLiberi: boolean;
  /** Al più una riga: collegato a un altro dato esce come oggetto. */
  rigaUnica?: boolean;
  collegamenti?: { dato: string; parametro: string; daCampo: string; titolo: string }[];
}

export interface Catalogo {
  dati: DatoCatalogo[];
  funzioni: FunzioneCalcolata[];
}

export interface ChiaveGdo {
  id_chiave: string;
  etichetta: string;
  prefisso: string;
  creata_il: string;
  revocata_il: string | null;
  ultimo_uso: string | null;
  scade_il: string;
  dati_ammessi: string[];
  ip_ammessi: string[];
  limite_minuto: number | null;
  prova: boolean;
  scaduta: boolean;
  in_scadenza: boolean;
}

/** Come si crea una chiave: tutto facoltativo tranne la scadenza, che ha un valore di partenza. */
export interface OpzioniNuovaChiave {
  etichetta: string;
  scadenza_giorni: number;
  dati_ammessi: string[];
  ip_ammessi: string[];
  limite_minuto?: number;
  prova: boolean;
}

export const SCADENZE_CHIAVE_GIORNI = [30, 90, 180, 365] as const;

export interface UsoChiave {
  ultime_24h: number;
  ultimi_7g: number;
  errori: number;
  percentuale_errori: number;
  limitate: number;
  mediana_ms: number | null;
  p95_ms: number | null;
  ultimo_uso: string | null;
  dati_piu_chiamati: { dato: string; richieste: number }[];
}

export interface ChiaveGenerata {
  id_chiave: string;
  etichetta: string;
  prefisso: string;
  creata_il: string;
  scade_il: string;
  prova: boolean;
  chiave: string;
}

export interface RispostaDato {
  pagina: number;
  righe_per_pagina: number;
  totale: number;
  totale_pagine: number;
  dati: Record<string, unknown>[];
  aggiornato_il: string;
}

export interface OpzioniSorgenti {
  templates: { guidId: string; titolo: string }[];
  tipiExport: { codice: string; nome: string }[];
  campiReferenze: { expected_input: string; expected_output: string }[] | unknown;
  campiFile: string[];
}

/** Indirizzo di un dato, come lo chiama chi usa la chiave. */
export const indirizzoDato = (codice: string): string => `/api/v1/q/${codice}`;

/** Gli oggetti del dato (promozione, area…): si possono chiedere interi. */
export const oggettiDi = (campi: CampoCatalogo[]): string[] =>
  [...new Set(campi.flatMap((c) => c.campo.split(".").slice(0, -1).map((_, i, segmenti) => segmenti.slice(0, i + 1).join("."))))];

/** I campi come righe di una tabella: le voci di un elenco di oggetti come referenze[].nome. */
export const righeDeiCampi = (campi: CampoCatalogo[]): { percorso: string; tipo: string; etichetta: string; suRichiesta: boolean }[] =>
  campi.flatMap((c) => {
    const riga = { percorso: c.campo, tipo: typeof c.voci === "string" ? `elenco di ${c.voci}` : c.tipo, etichetta: c.etichetta, suRichiesta: !!c.suRichiesta };
    if (!Array.isArray(c.voci)) return [riga];
    return [riga, ...righeDeiCampi(c.voci).map((v) => ({ ...v, percorso: `${c.campo}[].${v.percorso}`, suRichiesta: !!c.suRichiesta }))];
  });
