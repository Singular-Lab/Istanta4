export type TipoCampo = "testo" | "numero" | "booleano" | "data" | "oggetto" | "url" | "elenco";
export type TipoParametro = "testo" | "intero" | "booleano" | "elenco" | "filtri" | "data";
export type NomeFunzione = "percentuale_sconto" | "concat" | "se_vuoto" | "arrotonda" | "data" | "url" | "maiuscolo" | "minuscolo";

export interface CampoCatalogo {
  /** Percorso nella riga annidata: "promozione.nome" è il campo nome dell'oggetto promozione. */
  campo: string;
  tipo: TipoCampo;
  etichetta: string;
  /** Come Fidelity ricava il valore (conteggi, quote, medie...); assente per un dato scritto. */
  calcolo?: string;
  /** Per un elenco: il tipo delle voci o i campi di ogni voce. Per un oggetto: i suoi campi (esce intero, o null). */
  voci?: TipoCampo | CampoCatalogo[];
  /** Esce solo se indicato fra i campi. */
  suRichiesta?: boolean;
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

export interface ArgomentoFunzione {
  nome: string;
  aiuto: string;
}

export interface FunzioneCalcolata {
  nome: NomeFunzione;
  titolo: string;
  descrizione: string;
  minArgomenti: number;
  maxArgomenti: number | null;
  /** Gli argomenti in ordine; l'ultimo vale anche per quelli in più (unisci testi). */
  argomenti: ArgomentoFunzione[];
  /** Che cosa esce ("Un numero con un decimale."). */
  risultato: string;
  /** Quando esce null, dopo "Vale null se". */
  nullo: string;
  /** Una riga, gli argomenti e il risultato: il server lo calcola davvero nei test. */
  esempio: { riga: Record<string, unknown>; argomenti: ArgomentoCalcolato[]; risultato: string | number | null };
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
  /** Esempi pronti di dati collegati; parametri sono altri parametri del modello, come le date ("{valida_dal}" o "oggi"). */
  collegamenti?: { dato: string; parametro: string; daCampo: string; titolo: string; parametri?: Record<string, string> }[];
  /** Il dato ha una pagina dimostrativa, che si vede solo nella prova con la sessione: l'API risponde sempre in JSON. */
  interfaccia?: boolean;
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

export interface RigaCampo {
  percorso: string;
  tipo: string;
  etichetta: string;
  calcolo?: string;
  suRichiesta: boolean;
}

/**
 * I campi come righe di una tabella: le voci di un elenco di oggetti come referenze[].nome, i campi di un
 * oggetto descritto come private_labels.quota_spazio.
 */
export const righeDeiCampi = (campi: CampoCatalogo[]): RigaCampo[] =>
  campi.flatMap((c) => {
    const riga: RigaCampo = {
      percorso: c.campo,
      tipo: typeof c.voci === "string" ? `elenco di ${c.voci}` : c.tipo,
      etichetta: c.etichetta,
      ...(c.calcolo ? { calcolo: c.calcolo } : {}),
      suRichiesta: !!c.suRichiesta,
    };
    if (!Array.isArray(c.voci)) return [riga];
    const separatore = c.tipo === "elenco" ? "[]." : ".";
    return [riga, ...righeDeiCampi(c.voci).map((v) => ({ ...v, percorso: `${c.campo}${separatore}${v.percorso}`, suRichiesta: !!c.suRichiesta }))];
  });

/**
 * I campi che un campo calcolato può usare come argomento, con la loro etichetta: quelli della riga e i
 * campi degli oggetti descritti, non le voci degli elenchi (un elenco non ha un valore solo).
 */
export const campiPerArgomenti = (campi: CampoCatalogo[]): { percorso: string; etichetta: string }[] =>
  righeDeiCampi(campi)
    .filter((r) => !r.percorso.includes("[]"))
    .map((r) => ({ percorso: r.percorso, etichetta: r.etichetta }));

/**
 * Il dato ha il campo che un argomento indica? Vale anche un oggetto intero (promozione) e, se il dato ha i
 * campi dell'installazione, un nome che non è di un campo del catalogo (sezione), perché il catalogo non li elenca.
 */
export const campoDelDato = (dato: Pick<DatoCatalogo, "campi" | "campiLiberi">, percorso: string): boolean => {
  const p = percorso.trim();
  if (!p) return true;
  if (campiPerArgomenti(dato.campi).some((c) => c.percorso === p) || oggettiDi(dato.campi).includes(p)) return true;
  const primo = p.split(".")[0];
  return dato.campiLiberi && !dato.campi.some((c) => c.campo.split(".")[0] === primo);
};

/** Un esempio pronto di campo calcolato: compare solo se il dato ha tutti i campi che usa. */
export interface EsempioPronto {
  titolo: string;
  calcolato: CampoCalcolato;
}

const campo = (percorso: string): ArgomentoCalcolato => ({ campo: percorso });

export const ESEMPI_PRONTI: readonly EsempioPronto[] = [
  { titolo: "Nome e marca insieme", calcolato: { come: "nome_e_marca", funzione: "concat", argomenti: [campo("nome"), { valore: " " }, campo("marca")] } },
  { titolo: "Marca, o \"Senza marca\"", calcolato: { come: "marca_o_senza", funzione: "se_vuoto", argomenti: [campo("marca"), { valore: "Senza marca" }] } },
  { titolo: "Sconto senza decimali", calcolato: { come: "sconto_intero", funzione: "arrotonda", argomenti: [campo("sconto_percentuale"), { valore: 0 }] } },
  { titolo: "Quota prezzo fedeltà senza decimali", calcolato: { come: "quota_fidelity_intera", funzione: "arrotonda", argomenti: [campo("quota_fidelity"), { valore: 0 }] } },
  { titolo: "Inizio validità gg/mm/aaaa", calcolato: { come: "valida_dal_gg_mm_aaaa", funzione: "data", argomenti: [campo("promozione.valida_dal")] } },
  { titolo: "Inizio validità gg/mm/aaaa", calcolato: { come: "valida_dal_gg_mm_aaaa", funzione: "data", argomenti: [campo("valida_dal")] } },
  { titolo: "Indirizzo e città", calcolato: { come: "indirizzo_e_citta", funzione: "concat", argomenti: [campo("indirizzo"), { valore: ", " }, campo("citta")] } },
  { titolo: "Insegna in maiuscolo", calcolato: { come: "insegna_maiuscolo", funzione: "maiuscolo", argomenti: [campo("canale.nome")] } },
];

/** Gli esempi pronti che valgono per il dato: al più `quanti`, quelli i cui campi ci sono tutti, uno per nome. */
export const esempiPerDato = (campi: CampoCatalogo[], quanti = 4): EsempioPronto[] => {
  const noti = new Set(campiPerArgomenti(campi).map((c) => c.percorso));
  return ESEMPI_PRONTI
    .filter((e) => e.calcolato.argomenti.every((a) => !("campo" in a) || noti.has(a.campo)))
    .filter((e, i, tutti) => tutti.findIndex((x) => x.calcolato.come === e.calcolato.come) === i)
    .slice(0, quanti);
};

/** Un valore dell'esempio come lo scrive il JSON: testi fra virgolette, numeri e null così come sono. */
export const valoreJson = (valore: unknown): string => (valore === undefined ? "null" : JSON.stringify(valore));
