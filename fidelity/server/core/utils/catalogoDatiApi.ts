import { intervalloRichiesto, oggiARoma, validitaNellIntervallo, ANCORE_DATA, RELAZIONI_VALIDITA } from './dateDinamicheApi';
import { leggiPercorso } from './apiQuery';
import type { ParametroDato } from './parametriApi';
import { nomeVolantino } from '../../../lib/insightVolantino/nome';
import { periodoConsultazioneDellaPromo } from '../../../lib/consultazione/periodi';

/**
 * Catalogo dei dati che una GDO può chiamare dalle API (spec fidelity/api-per-gdo): quelli che le pagine
 * di visualizzazione già leggono, dei soli volantini pubblicati della GDO. Ogni dato dichiara i suoi
 * parametri e i campi che offre; la lettura usa gli stessi servizi delle pagine, sullo stato di adesso.
 *
 * Forma comune di tutti i dati: nomi in snake_case, il linguaggio della GDO (volantino, promozione, punto
 * vendita) e non quello interno (kit, promo), righe annidate, date AAAA-MM-GG, prezzi e percentuali come
 * numeri, null per un valore assente. Le sorgenti restituiscono la loro forma interna: qui la si traduce.
 */

/** `url`: un indirizzo che Fidelity restituisce completo (con l'origine del server), mai relativo. `elenco`: un array. */
export type TipoCampo = 'testo' | 'numero' | 'booleano' | 'data' | 'oggetto' | 'url' | 'elenco';

export interface CampoCatalogo {
  /** Percorso del campo nella riga, con i punti per gli oggetti annidati ("promozione.nome"). */
  campo: string;
  tipo: TipoCampo;
  etichetta: string;
  /** Come Fidelity ricava il valore, per i campi che non sono un dato scritto (conteggi, quote, medie...). */
  calcolo?: string;
  /**
   * Per un elenco: il tipo delle voci (url per le foto) o i campi di ogni voce. Per un oggetto: i suoi
   * campi; l'oggetto esce intero, o null quando manca (private_labels).
   */
  voci?: TipoCampo | readonly CampoCatalogo[];
  /** Esce solo se chi chiama lo indica fra i campi: non fa parte della riga di default. */
  suRichiesta?: boolean;
  /** Oggetto con campi che dipendono dall'installazione: si può chiedere anche un suo sotto-campo non elencato. */
  liberi?: boolean;
}

export interface AmbitoLettura {
  idGdo: string;
}

/** Quello che serve ai dati dai servizi dell'applicazione: piccolo, così si prova senza database. */
export interface SorgentiDati {
  consultazione: {
    getVolantini(filtri: Record<string, unknown>, ambito: AmbitoLettura): Promise<{ kit: unknown[]; totale: number }>;
    /** Senza filtri, negli Attivi e nei Prossimi, la promozione in vetrina sta fuori da promozioni e dal totale. */
    getPromozioniVolantini(filtri: Record<string, unknown>, ambito: AmbitoLettura): Promise<{ promozioni: unknown[]; totale: number; vetrina?: { promozione?: unknown } | null }>;
    /** Il volantino pubblicato della GDO con i suoi file; risorsa non trovata per ogni altro volantino. */
    getVolantino(idVolantino: string, ambito: AmbitoLettura): Promise<Record<string, unknown>>;
    /** Il contenuto di un file pubblicato della GDO; risorsa non trovata per ogni altro file. */
    scaricaFile(idFile: string, ambito: AmbitoLettura): Promise<FileScaricatoApi>;
  };
  puntiVendita: {
    elenca(idGdo: string): Promise<Record<string, unknown>[]>;
    /**
     * I volantini della combinazione canale/area del punto vendita, di ogni promozione non eliminata la cui
     * validità tocca l'intervallo (giorni AAAA-MM-GG, un estremo può mancare). Risorsa non trovata per un PV
     * di un'altra GDO. Il filtro esatto sulla validità lo fa il catalogo.
     */
    volantiniNellIntervallo(idGdo: string, idPuntoVendita: string, intervallo: IntervalloDate): Promise<unknown[]>;
  };
  insight: {
    getFlyerInsights(idVolantino: string, ambito: AmbitoLettura): Promise<Record<string, unknown>>;
    edizionePrecedente(idVolantino: string, ambito: AmbitoLettura): Promise<Record<string, unknown> | null>;
    /** I campi originali dell'installazione delle referenze del volantino, per id della referenza. */
    datiInstallazione(idVolantino: string): Promise<Map<string, unknown>>;
  };
  /** Codice dell'iniziativa dal nome della promozione, come lo legge la libreria dell'agenzia; null se non c'è. */
  codiceIniziativa(nomePromozione: string): string | null;
}

/** Un file da restituire come allegato: nome leggibile, tipo e contenuto. */
export interface FileScaricatoApi {
  nome: string;
  mime: string;
  contenuto: Buffer;
}

/** Il percorso del download di un file del volantino, con la chiave della GDO (si completa con l'origine del server). */
export const percorsoDownloadFile = (idFile: string): string => `/api/v1/q/file_volantino/${encodeURIComponent(idFile)}/download`;

/** Un intervallo di giorni AAAA-MM-GG; un estremo null è aperto da quel lato. */
export interface IntervalloDate {
  dal: string | null;
  al: string | null;
}

/** Un dato che si collega a questo: il suo parametro si riempie con un campo della riga. Serve alle scorciatoie del costruttore. */
export interface CollegamentoApi {
  dato: string;
  parametro: string;
  daCampo: string;
  titolo: string;
  /** Altri parametri del dato collegato, fissi o con segnaposto {campo}: le date, per un dato con validità. */
  parametri?: Readonly<Record<string, string>>;
}

export interface OpzioniLettura {
  /** Il campo (o un suo sotto-campo) è chiesto dalla chiamata? Serve a non leggere i campi a richiesta che nessuno vuole. */
  chiesto(campo: string): boolean;
}

export interface DatoApi {
  codice: string;
  titolo: string;
  descrizione: string;
  parametri: readonly ParametroDato[];
  campi: readonly CampoCatalogo[];
  collegamenti?: readonly CollegamentoApi[];
  /** Il dato ha campi che dipendono dall'installazione: si può scrivere anche un percorso non elencato sotto di loro. */
  campiLiberi: boolean;
  /** Il dato ha al più una riga: collegato a un altro dato esce come oggetto. */
  rigaUnica?: boolean;
  /**
   * Percorsi della validità di una riga: il dato si legge solo per date, con valida_dal e/o valida_al (almeno
   * uno) e valida_come. `chiave` toglie i doppioni fra periodi.
   */
  validita?: { dal: string; al: string; chiave: string };
  leggi(sorgenti: SorgentiDati, parametri: Record<string, unknown>, idGdo: string, opzioni?: OpzioniLettura): Promise<unknown[]>;
}

/** Tetto di righe lette per una chiamata: oltre, il dato va ristretto con i parametri. */
export const MAX_RIGHE_LETTE = 5000;

const TUTTO_CHIESTO: OpzioniLettura = { chiesto: () => true };

// ─── Parametri ───────────────────────────────────────────────────────────

const CERCA: ParametroDato = { nome: 'cerca', tipo: 'testo', titolo: 'Cerca', descrizione: 'Testo da cercare nel titolo o nel nome.' };
const ID_PROMOZIONE: ParametroDato = { nome: 'id_promozione', tipo: 'testo', titolo: 'Promozione', descrizione: 'Identificativo della promozione.' };
const ID_AREA: ParametroDato = { nome: 'id_area', tipo: 'testo', titolo: 'Area', descrizione: 'Identificativo dell\'area.' };
const ID_CANALE: ParametroDato = { nome: 'id_canale', tipo: 'testo', titolo: 'Canale', descrizione: 'Identificativo del canale (l\'insegna).' };
const ID_VOLANTINO: ParametroDato = { nome: 'id_volantino', tipo: 'testo', titolo: 'Volantino', obbligatorio: true, descrizione: 'Identificativo del volantino.' };

const PARAMETRI_VALIDITA: readonly ParametroDato[] = [
  {
    nome: 'valida_dal', tipo: 'data', titolo: 'Valida dal',
    descrizione: `Inizio dell'intervallo di validità: una data AAAA-MM-GG o un'espressione calcolata alla chiamata (${ANCORE_DATA.join(', ')}, con scostamento +7g, -1m, +2s, +1a). Serve almeno una fra valida_dal e valida_al.`,
  },
  {
    nome: 'valida_al', tipo: 'data', titolo: 'Valida al',
    descrizione: 'Fine dell\'intervallo di validità, stesse forme di valida_dal. Serve almeno una fra valida_dal e valida_al: con una sola l\'intervallo è aperto dall\'altro lato.',
  },
  {
    nome: 'valida_come', tipo: 'testo', titolo: 'Relazione con l\'intervallo', valori: RELAZIONI_VALIDITA,
    descrizione: 'Senza: sovrapposta. sovrapposta: valida in un giorno qualsiasi dell\'intervallo; contenuta: tutta dentro; contiene: copre tutto l\'intervallo; inizia o finisce: l\'inizio o la fine cadono dentro.',
  },
];

/** I periodi della consultazione: l'API li legge tutti e sceglie le righe con le date. */
const PERIODI = ['attivi', 'prossimi', 'storico'] as const;
type Periodo = (typeof PERIODI)[number];

/** Legge un dato in ogni periodo (attivi, prossimi, storico) e unisce le righe: il periodo non è un parametro dell'API. */
const inTuttiIPeriodi = async (leggiPeriodo: (periodo: Periodo) => Promise<unknown[]>): Promise<unknown[]> =>
  (await Promise.all(PERIODI.map(leggiPeriodo))).flat();

/** La riga che comincia più tardi prima; senza data di inizio in fondo. A parità resta l'ordine di lettura. */
const piuRecentePrima = (percorsoDal: string) => (a: unknown, b: unknown): number => {
  const da = leggiPercorso(a, percorsoDal);
  const db = leggiPercorso(b, percorsoDal);
  const ga = typeof da === 'string' ? da : '';
  const gb = typeof db === 'string' ? db : '';
  return ga === gb ? 0 : ga < gb ? 1 : -1;
};

/**
 * Aggiunge a un dato con validità i parametri valida_dal, valida_al e valida_come, e lo legge solo per date
 * (spec "Filtro per validità con date dinamiche"): almeno un estremo, le righe di ogni periodo la cui validità
 * sta nell'intervallo, senza doppioni, dalla validità che comincia più tardi.
 */
const conValidita = (dato: DatoApi): DatoApi => {
  const v = dato.validita;
  if (!v) return dato;
  return {
    ...dato,
    parametri: [...dato.parametri, ...PARAMETRI_VALIDITA],
    leggi: async (s, p, idGdo, opzioni) => {
      const intervallo = intervalloRichiesto(p);
      const viste = new Set<unknown>();
      return (await dato.leggi(s, p, idGdo, opzioni))
        .filter(r => {
          const chiave = leggiPercorso(r, v.chiave);
          if (chiave === undefined) return true;
          if (viste.has(chiave)) return false;
          viste.add(chiave);
          return true;
        })
        .filter(r => validitaNellIntervallo(leggiPercorso(r, v.dal), leggiPercorso(r, v.al), intervallo))
        .sort(piuRecentePrima(v.dal))
        .slice(0, MAX_RIGHE_LETTE);
    },
  };
};

/** L'intervallo di giorni chiesto, per il filtro delle sorgenti: le date sono già risolte (AAAA-MM-GG). */
const intervalloDate = (p: Record<string, unknown>): IntervalloDate => {
  const { dal, al } = intervalloRichiesto(p);
  return { dal, al };
};

const definito = (filtri: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(filtri).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** Legge tutte le pagine di un elenco impaginato, fino a MAX_RIGHE_LETTE righe. */
const tutteLePagine = async (
  dimensione: number,
  leggiPagina: (pagina: number) => Promise<{ righe: unknown[]; totale: number }>
): Promise<unknown[]> => {
  const righe: unknown[] = [];
  for (let pagina = 1; righe.length < MAX_RIGHE_LETTE; pagina += 1) {
    const esito = await leggiPagina(pagina);
    righe.push(...esito.righe);
    if (esito.righe.length === 0 || pagina * dimensione >= esito.totale) break;
  }
  return righe.slice(0, MAX_RIGHE_LETTE);
};

// ─── Traduzione nella forma comune ───────────────────────────────────────

type Oggetto = Record<string, unknown>;

const oggetto = (v: unknown): Oggetto | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Oggetto : null);
const elenco = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Un testo, o null se manca o è vuoto: un valore assente non è mai "". */
export const testo = (v: unknown): string | null => {
  if (v === null || v === undefined || typeof v === 'object') return null;
  const t = String(v).trim();
  return t === '' ? null : t;
};

/** Un numero, anche scritto all'italiana ("1,99"); altro valore: null. */
export const numero = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const arrotonda = (v: unknown, decimali: number): number | null => {
  const n = numero(v);
  if (n === null) return null;
  const f = 10 ** decimali;
  return Math.round(n * f) / f;
};

/** Percentuale con al più due decimali. */
export const percentuale = (v: unknown): number | null => arrotonda(v, 2);

const intero = (v: unknown): number | null => {
  const n = numero(v);
  return n === null ? null : Math.trunc(n);
};

const ISO_GIORNO = /^\d{4}-\d{2}-\d{2}$/;

/** Una data come AAAA-MM-GG, il giorno a Roma; null se non è una data. */
export const giorno = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string' && ISO_GIORNO.test(v.trim())) return v.trim();
  const d = v instanceof Date ? v : typeof v === 'string' || typeof v === 'number' ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return oggiARoma(d);
};

const riferimento = (v: unknown): { id: string | null; nome: string | null } | null => {
  const o = oggetto(v);
  if (!o) return null;
  return { id: testo(o.id), nome: testo(o.nome) };
};

/** La promozione, sempre con gli stessi campi. Il codice dell'iniziativa, se la sorgente non lo dà, viene dal nome. */
const promozione = (s: SorgentiDati, p: {
  id?: unknown; nome?: unknown; codiceIniziativa?: unknown; dal?: unknown; al?: unknown;
}) => {
  const nome = testo(p.nome);
  return {
    id: testo(p.id),
    nome,
    codice_iniziativa: testo(p.codiceIniziativa) ?? (nome ? testo(s.codiceIniziativa(nome)) : null),
    valida_dal: giorno(p.dal),
    valida_al: giorno(p.al),
  };
};

const promozioneDaConsultazione = (s: SorgentiDati, v: unknown) => {
  const p = oggetto(v) ?? {};
  return promozione(s, { id: p.id, nome: p.nome, codiceIniziativa: p.codiceIniziativa, dal: p.validitaDal, al: p.validitaAl });
};

const copertina = (v: unknown) => {
  const c = oggetto(v);
  return c ? { id_file: testo(c.id), nome: testo(c.nome), anteprima: testo(c.anteprima) } : null;
};

const volantino = (s: SorgentiDati, v: unknown, periodo: unknown) => {
  const k = oggetto(v) ?? {};
  const c = oggetto(k.copertina);
  return {
    id: testo(k.id),
    codice: testo(k.titolo),
    periodo: testo(periodo),
    pagine: intero(c?.pagine) || null,
    numero_file: intero(k.numeroFile) ?? 0,
    promozione: promozioneDaConsultazione(s, k.promo),
    area: riferimento(k.area),
    canale: riferimento(k.canale),
    copertina: copertina(c),
  };
};

/** La copertina di un volantino della promozione: una voce per volantino, con i campi del file null senza PDF. */
const copertinaDelVolantino = (v: unknown) => {
  const k = oggetto(v) ?? {};
  const c = copertina(k.copertina);
  return {
    id_volantino: testo(k.id),
    codice_volantino: testo(k.titolo),
    area: riferimento(k.area),
    canale: riferimento(k.canale),
    id_file: c?.id_file ?? null,
    nome: c?.nome ?? null,
    anteprima: c?.anteprima ?? null,
  };
};

const promozioneConVolantini = (s: SorgentiDati, v: unknown, periodo: unknown) => {
  const r = oggetto(v) ?? {};
  return {
    ...promozioneDaConsultazione(s, r.promo),
    periodo: testo(periodo),
    numero_volantini: intero(r.numeroKit) ?? 0,
    numero_punti_vendita: intero(r.numeroPuntiVendita) ?? 0,
    // I volantini che corrispondono ai filtri, nell'ordine della pagina: ognuno ha la sua copertina
    copertine: elenco(r.kit).map(copertinaDelVolantino),
  };
};

/** Un prodotto del volantino: un box degli insight, come la GDO lo legge stampato. */
const prodotto = (v: unknown, datiInstallazione: Map<string, unknown> | null) => {
  const box = oggetto(v) ?? {};
  const reparto = oggetto(box.reparto);
  const linea = oggetto(box.linea);
  const g = oggetto(box.geometria);
  const idReferenze = elenco(box.idReferenze).map(testo).filter((id): id is string => id !== null);
  return {
    id: testo(box.id),
    codice_box: testo(box.codiceBox),
    pagina: intero(box.pagina),
    nome: testo(box.nome),
    marca: testo(box.marca),
    formato: testo(box.formato),
    prezzo: numero(box.prezzo),
    prezzo_barrato: numero(box.barrato),
    sconto_percentuale: percentuale(box.sconto),
    prezzo_al_kg: testo(box.prezzoAlKg),
    punti: testo(box.punti),
    sottocosto: box.sottocosto === true,
    meccanica: testo(box.meccanica),
    reparto: reparto ? { codice: testo(reparto.codice), nome: testo(reparto.descrizione) } : null,
    linea: linea ? { codice: testo(linea.sigla), nome: testo(linea.nome) } : null,
    spazio_percentuale: percentuale(box.spazio),
    posizione: g ? { x: arrotonda(g.x, 4), y: arrotonda(g.y, 4), larghezza: arrotonda(g.w, 4), altezza: arrotonda(g.h, 4) } : null,
    foto: elenco(box.foto).map(testo).filter((f): f is string => f !== null),
    referenze: elenco(box.dettaglioProdotti).map(r => {
      const d = oggetto(r) ?? {};
      return {
        nome: testo(d.nome),
        marca: testo(d.marca),
        formato: testo(d.formato),
        gusto: testo(d.gusto),
        codice: testo(d.codice),
        ean: elenco(d.ean).map(testo).filter((e): e is string => e !== null),
      };
    }),
    ...(datiInstallazione ? { dati_installazione: idReferenze.map(id => oggetto(datiInstallazione.get(id)) ?? {}) } : {}),
  };
};

/** Gruppi della sintesi (reparti, meccaniche, marche): lo spazio dagli insight, con lo sconto medio dove c'è. */
const gruppi = (spazio: unknown, sconti: unknown) => {
  const scontoPer = new Map(elenco(sconti).map(x => {
    const o = oggetto(x) ?? {};
    return [String(o.chiave ?? ''), o.scontoMedio] as const;
  }));
  return elenco(spazio).map(x => {
    const o = oggetto(x) ?? {};
    return {
      codice: testo(o.chiave),
      nome: testo(o.etichetta),
      referenze: intero(o.referenze) ?? 0,
      quota_referenze: percentuale(o.quotaReferenze),
      quota_spazio: percentuale(o.quotaSpazio),
      sconto_medio: percentuale(scontoPer.get(String(o.chiave ?? ''))),
    };
  });
};

const sintesi = (s: SorgentiDati, idVolantino: string, letto: Oggetto, insight: Oggetto) => {
  const numeri = oggetto(insight.sintesi) ?? {};
  const copertura = oggetto(numeri.copertura) ?? {};
  const spazio = oggetto(insight.spazio) ?? {};
  const prezziSconti = oggetto(insight.prezziSconti) ?? {};
  const marche = oggetto(insight.marche) ?? {};
  const box = elenco(insight.box).map(v => oggetto(v) ?? {});
  // Le pagine della pagina degli insight: quelle della sintesi (PDF, o fino all'ultimo box), poi quelle del kit
  const pagine = intero(numeri.pagine ?? insight.totalePagine);
  const prodotti = intero(numeri.box) ?? 0;
  const quotaFidelity = percentuale(numeri.quotaFidelity);
  const area = riferimento(letto.area);
  const canale = riferimento(letto.canale);
  const promozioneDelVolantino = promozioneDaConsultazione(s, letto.promo);
  return {
    id_volantino: testo(insight.guidIdKitRuntime) ?? idVolantino,
    codice: testo(letto.titolo),
    nome: nomeVolantino({ insegna: canale?.nome, area: area?.nome, promo: promozioneDelVolantino.nome }),
    promozione: promozioneDelVolantino,
    area,
    canale,
    pagine,
    prodotti,
    prodotti_per_pagina: pagine ? arrotonda(prodotti / pagine, 1) : null,
    referenze: intero(numeri.referenze ?? insight.totaleReferenze) ?? 0,
    // Contati sui box come nel riquadro Prezzo Fidelity; senza box, dalla quota
    prodotti_fidelity: Array.isArray(insight.box)
      ? box.filter(b => b.meccanica === 'fidelity').length
      : Math.round(((quotaFidelity ?? 0) / 100) * prodotti),
    quota_fidelity: quotaFidelity,
    sconto_medio: percentuale(numeri.scontoMedio),
    prodotti_con_sconto: intero(numeri.boxConSconto) ?? 0,
    sottocosto: intero(numeri.sottocosto) ?? 0,
    marche: intero(numeri.marche) ?? 0,
    copertura: {
      prezzo: percentuale(copertura.prezzo),
      marca: percentuale(copertura.marca),
      reparto: percentuale(copertura.reparto),
      posizione: percentuale(copertura.geometria),
    },
    private_labels: privateLabels(insight.lineeDistributore),
    reparti: gruppi(spazio.perReparto, prezziSconti.perReparto),
    meccaniche: gruppi(spazio.perMeccanica, prezziSconti.perMeccanica),
    elenco_marche: gruppi(spazio.perMarca, elenco(marche.elenco)),
    elenco_pagine: pagineDellaSintesi(box, pagine ?? 0, insight.menabo),
    menabo: sezioniDelMenabo(insight.menabo),
    elenco_sottocosto: box
      .filter(b => b.sottocosto === true)
      .map(b => ({ id: testo(b.id), nome: testo(b.nome), marca: testo(b.marca), formato: testo(b.formato), pagina: intero(b.pagina), prezzo: numero(b.prezzo) }))
      .sort((x, y) => (x.pagina ?? Number.MAX_SAFE_INTEGER) - (y.pagina ?? Number.MAX_SAFE_INTEGER)),
  };
};

/** Le Private Labels della pagina degli insight: linee e bolli con i loghi; null se il cliente non dichiara linee. */
const privateLabels = (v: unknown) => {
  const l = oggetto(v);
  if (!l) return null;
  return {
    quota_spazio: percentuale(l.quotaSpazio),
    quota_prodotti: percentuale(l.quotaBox),
    prodotti: intero(l.box) ?? 0,
    linee: elenco(l.linee).map(x => {
      const linea = oggetto(x) ?? {};
      return {
        codice: testo(linea.sigla), nome: testo(linea.nome), logo: testo(linea.logo), prodotti: intero(linea.box) ?? 0,
        referenze: intero(linea.referenze) ?? 0, quota_spazio: percentuale(linea.quotaSpazio), sconto_medio: percentuale(linea.scontoMedio),
      };
    }),
    bolli: elenco(l.bolli).map(x => {
      const bollo = oggetto(x) ?? {};
      return { codice: testo(bollo.sigla), nome: testo(bollo.nome), logo: testo(bollo.logo), prodotti: intero(bollo.box) ?? 0 };
    }),
  };
};

/** La sezione di ogni pagina del menabò, per numero di pagina: { nome leggibile, valore della fonte }. */
const sezioniPerPagina = (menabo: unknown): Map<number, { nome: string | null; valore: string | null }> => new Map(
  elenco(oggetto(menabo)?.pagine).flatMap(x => {
    const p = oggetto(x) ?? {};
    const pagina = intero(p.pagina);
    return pagina === null ? [] : [[pagina, { nome: testo(p.nome), valore: testo(p.sezione) }] as const];
  })
);

/** Il menabò: ogni sezione, per nome, con le sue pagine, nell'ordine della prima pagina. Null senza menabò. */
const sezioniDelMenabo = (menabo: unknown) => {
  const perPagina = sezioniPerPagina(menabo);
  if (perPagina.size === 0) return null;
  const sezioni = new Map<string, number[]>();
  for (const [pagina, { nome }] of [...perPagina].sort(([a], [b]) => a - b)) {
    if (!nome) continue;
    sezioni.set(nome, [...(sezioni.get(nome) ?? []), pagina]);
  }
  return [...sezioni].map(([nome, pagine]) => ({ nome, pagine }));
};

const SENZA_REPARTO = 'Reparto non indicato';

/**
 * Le pagine come nella distribuzione della pagina degli insight: prodotti, referenze, parte della pagina
 * coperta dai prodotti (al più 100) e referenze per reparto, dal reparto con più referenze nel volantino;
 * con la sezione del menabò, null se la pagina non ne ha una.
 */
const pagineDellaSintesi = (box: readonly Oggetto[], totale: number, menabo: unknown) => {
  const sezioni = sezioniPerPagina(menabo);
  const referenzeDi = (b: Oggetto) => elenco(b.idReferenze).length;
  const repartoDi = (b: Oggetto) => {
    const r = oggetto(b.reparto);
    const codice = r ? testo(r.codice) : null;
    return { codice, nome: (r ? testo(r.descrizione) : null) ?? codice ?? SENZA_REPARTO };
  };
  // L'ordine dei reparti in tutte le pagine: per referenze nel volantino, poi per nome; quelli senza reparto in fondo
  const totaliReparto = new Map<string, number>();
  for (const b of box) {
    const { codice } = repartoDi(b);
    totaliReparto.set(codice ?? '', (totaliReparto.get(codice ?? '') ?? 0) + referenzeDi(b));
  }
  const ultima = Math.max(totale, ...box.map(b => intero(b.pagina) ?? 0));
  return Array.from({ length: Math.max(0, ultima) }, (_, posto) => {
    const pagina = posto + 1;
    const nellaPagina = box.filter(b => intero(b.pagina) === pagina);
    const reparti = new Map<string, { codice: string | null; nome: string; prodotti: number; referenze: number }>();
    for (const b of nellaPagina) {
      const { codice, nome } = repartoDi(b);
      const voce = reparti.get(codice ?? '') ?? { codice, nome, prodotti: 0, referenze: 0 };
      voce.prodotti += 1;
      voce.referenze += referenzeDi(b);
      reparti.set(codice ?? '', voce);
    }
    const spazio = nellaPagina.reduce((somma, b) => somma + (numero(b.spazio) ?? 0), 0);
    const sezione = sezioni.get(pagina);
    return {
      pagina,
      prodotti: nellaPagina.length,
      referenze: nellaPagina.reduce((somma, b) => somma + referenzeDi(b), 0),
      spazio_occupato: percentuale(Math.min(100, spazio)),
      sezione: sezione?.nome ? sezione : null,
      reparti: [...reparti.values()].sort((a, b) =>
        Number(a.codice === null) - Number(b.codice === null)
        || (totaliReparto.get(b.codice ?? '') ?? 0) - (totaliReparto.get(a.codice ?? '') ?? 0)
        || a.nome.localeCompare(b.nome, 'it')),
    };
  });
};

const fileDelVolantino = (v: unknown) => {
  const f = oggetto(v) ?? {};
  const id = testo(f.id);
  return {
    id, nome: testo(f.nome), tipo_export: testo(f.tipoExport), mime: testo(f.mime), pagine: intero(f.pagine) || null, anteprima: testo(f.anteprima),
    download: id ? percorsoDownloadFile(id) : null,
  };
};

const puntoVendita = (v: Oggetto, conDati: boolean) => {
  const canale = oggetto(v.canale);
  const area = oggetto(v.area);
  const coordinate = oggetto(v.coordinate);
  return {
    id: testo(v.id),
    nome: testo(v.nome),
    ragione_sociale: testo(v.ragioneSociale),
    indirizzo: testo(v.indirizzo),
    cap: testo(v.cap),
    citta: testo(v.citta),
    provincia: testo(v.provincia),
    regione: testo(v.regione),
    telefono: testo(v.telefono),
    canale: canale ? { id: testo(canale.id), nome: testo(canale.nome), codice: testo(canale.codice) } : null,
    area: area ? { id: testo(area.id), nome: testo(area.nome), codice: testo(area.codice) } : null,
    coordinate: coordinate && numero(coordinate.lat) !== null && numero(coordinate.lon) !== null ? { lat: numero(coordinate.lat), lon: numero(coordinate.lon) } : null,
    ...(conDati ? { dati_installazione: oggetto(v.meta) ?? {} } : {}),
  };
};

const confronto = (s: SorgentiDati, c: Oggetto) => {
  const e = oggetto(c.edizione) ?? {};
  const sint = oggetto(c.sintesi) ?? {};
  const voce = (nome: string) => {
    const x = oggetto(sint[nome]) ?? {};
    return { attuale: numero(x.attuale), precedente: numero(x.precedente), differenza: numero(x.differenza) };
  };
  const prodotti = (v: unknown) => elenco(v).map(x => {
    const p = oggetto(x) ?? {};
    return { chiave: testo(p.chiave), nome: testo(p.nome), marca: testo(p.marca), prezzo: numero(p.prezzo), sconto_percentuale: percentuale(p.sconto) };
  });
  return {
    edizione_precedente: {
      id_volantino: testo(e.idKit),
      codice: testo(e.titolo),
      storico: e.storico === true,
      promozione: promozione(s, { id: e.idPromo, nome: e.nomePromo, dal: e.validitaDal, al: e.validitaAl }),
      // Il confronto conosce area e canale dell'edizione precedente solo per nome
      area: { id: null, nome: testo(e.area) },
      canale: { id: null, nome: testo(e.canale) },
    },
    sintesi: {
      referenze: voce('referenze'), prodotti: voce('box'), pagine: voce('pagine'), sconto_medio: voce('scontoMedio'),
      quota_fidelity: voce('quotaFidelity'), sottocosto: voce('sottocosto'), marche: voce('marche'),
    },
    spazio_per_reparto: elenco(c.spazioPerReparto).map(x => {
      const r = oggetto(x) ?? {};
      return { codice: testo(r.chiave), nome: testo(r.etichetta), attuale: percentuale(r.attuale), precedente: percentuale(r.precedente) };
    }),
    prodotti_entrati: prodotti(c.prodottiEntrati),
    prodotti_usciti: prodotti(c.prodottiUsciti),
  };
};

// ─── Campi ───────────────────────────────────────────────────────────────

const campo = (tipo: TipoCampo) => (c: string, etichetta: string, extra: Partial<CampoCatalogo> = {}): CampoCatalogo => ({ campo: c, tipo, etichetta, ...extra });
const t = campo('testo');
const n = campo('numero');
const b = campo('booleano');
const d = campo('data');
const u = campo('url');
const e = campo('elenco');
const o = campo('oggetto');

const campiPromozione = (prefisso: string): CampoCatalogo[] => [
  t(`${prefisso}id`, 'Promozione (id)'), t(`${prefisso}nome`, 'Promozione'), t(`${prefisso}codice_iniziativa`, 'Codice iniziativa'),
  d(`${prefisso}valida_dal`, 'Valida dal'), d(`${prefisso}valida_al`, 'Valida al'),
];
const campiRiferimento = (prefisso: string, cosa: string): CampoCatalogo[] => [t(`${prefisso}.id`, `${cosa} (id)`), t(`${prefisso}.nome`, cosa)];
/** Come si calcolano le quote di spazio: la stessa regola in tutti i gruppi della sintesi. */
const CALCOLO_QUOTA_SPAZIO = 'Lo spazio occupato dai prodotti del gruppo (somma delle parti di pagina che coprono) sullo spazio di tutti i prodotti del volantino, in %.';
const CALCOLO_SCONTO_MEDIO = 'Media degli sconti dei prodotti del gruppo che ne hanno uno, in %; null se nessuno ha uno sconto.';

const campiGruppo: readonly CampoCatalogo[] = [
  t('codice', 'Codice'), t('nome', 'Nome'), n('referenze', 'Referenze'),
  n('quota_referenze', 'Quota delle referenze in %', { calcolo: 'Le referenze del gruppo sulle referenze del volantino, in %.' }),
  n('quota_spazio', 'Quota dello spazio in %', { calcolo: CALCOLO_QUOTA_SPAZIO }),
  n('sconto_medio', 'Sconto medio in %', { calcolo: CALCOLO_SCONTO_MEDIO }),
];
const campiProdottoConfronto: readonly CampoCatalogo[] = [t('chiave', 'Chiave del prodotto'), t('nome', 'Nome'), t('marca', 'Marca'), n('prezzo', 'Prezzo'), n('sconto_percentuale', 'Sconto in %')];
const campiVoceConfronto = (prefisso: string, cosa: string): CampoCatalogo[] => [
  n(`${prefisso}.attuale`, `${cosa} ora`), n(`${prefisso}.precedente`, `${cosa} prima`), n(`${prefisso}.differenza`, `${cosa}: differenza`),
];

/** Il volantino deve essere pubblicato e della GDO: altrimenti la sorgente risponde risorsa non trovata. */
const volantinoDellaGdo = (s: SorgentiDati, idVolantino: unknown, idGdo: string) => s.consultazione.getVolantino(String(idVolantino), { idGdo });

const COLLEGAMENTI_VOLANTINO: readonly CollegamentoApi[] = [
  { dato: 'prodotti_volantino', parametro: 'id_volantino', daCampo: 'id', titolo: 'Con i prodotti' },
  { dato: 'sintesi_volantino', parametro: 'id_volantino', daCampo: 'id', titolo: 'Con la sintesi' },
  { dato: 'file_volantino', parametro: 'id_volantino', daCampo: 'id', titolo: 'Con i file' },
  { dato: 'confronto_edizione', parametro: 'id_volantino', daCampo: 'id', titolo: 'Con il confronto con l\'edizione precedente' },
];

const DATI_BASE: readonly DatoApi[] = [
  {
    codice: 'volantini',
    titolo: 'Volantini',
    collegamenti: COLLEGAMENTI_VOLANTINO,
    descrizione: 'I volantini pubblicati la cui promozione è valida nell\'intervallo di date chiesto, attivi, prossimi o dello storico: promozione, area, canale e copertina.',
    parametri: [CERCA, ID_PROMOZIONE, ID_AREA, ID_CANALE],
    campiLiberi: false,
    validita: { dal: 'promozione.valida_dal', al: 'promozione.valida_al', chiave: 'id' },
    campi: [
      t('id', 'Identificativo del volantino'), t('codice', 'Codice del volantino'), t('periodo', 'Periodo (attivi, prossimi, storico)'),
      n('pagine', 'Pagine'), n('numero_file', 'Numero di file'),
      ...campiPromozione('promozione.'), ...campiRiferimento('area', 'Area'), ...campiRiferimento('canale', 'Canale'),
      t('copertina.id_file', 'Copertina (id file)'), t('copertina.nome', 'Copertina (nome file)'), u('copertina.anteprima', 'Copertina (miniatura)'),
    ],
    leggi: (s, p, idGdo) => {
      const { dal, al } = intervalloDate(p);
      return inTuttiIPeriodi(periodo => tutteLePagine(200, async pagina => {
        const esito = await s.consultazione.getVolantini(definito({
          periodo, cerca: p.cerca, idPromo: p.id_promozione, idArea: p.id_area, idCanale: p.id_canale, validaDal: dal, validaAl: al, pagina, dimensione: 200,
        }), { idGdo });
        return { righe: esito.kit.map(k => volantino(s, k, periodo)), totale: esito.totale };
      }));
    },
  },
  {
    codice: 'promozioni',
    titolo: 'Promozioni',
    collegamenti: [{
      dato: 'volantini', parametro: 'id_promozione', daCampo: 'id', titolo: 'Con i loro volantini',
      // I volantini di una promozione hanno la sua validità: le stesse date li comprendono tutti
      parametri: { valida_dal: '{valida_dal}', valida_al: '{valida_al}' },
    }],
    descrizione: 'Le promozioni con volantini pubblicati valide nell\'intervallo di date chiesto, dalla più recente: quanti volantini e punti vendita, e la copertina di ogni volantino che corrisponde ai filtri.',
    parametri: [CERCA, ID_PROMOZIONE, ID_AREA, ID_CANALE],
    campiLiberi: false,
    validita: { dal: 'valida_dal', al: 'valida_al', chiave: 'id' },
    campi: [
      ...campiPromozione(''), t('periodo', 'Periodo (attivi, prossimi, storico)'),
      n('numero_volantini', 'Numero di volantini'), n('numero_punti_vendita', 'Punti vendita stampati'),
      e('copertine', 'Copertine dei volantini, una per volantino', {
        voci: [
          t('id_volantino', 'Volantino (id)'), t('codice_volantino', 'Codice del volantino'),
          ...campiRiferimento('area', 'Area'), ...campiRiferimento('canale', 'Canale'),
          t('id_file', 'Copertina (id file)'), t('nome', 'Copertina (nome file)'), u('anteprima', 'Copertina (miniatura)'),
        ],
      }),
    ],
    leggi: (s, p, idGdo) => {
      const { dal, al } = intervalloDate(p);
      // Con le date la consultazione non mette in vetrina nessuna promozione: l'ordine è solo per data
      return inTuttiIPeriodi(periodo => tutteLePagine(48, async pagina => {
        const esito = await s.consultazione.getPromozioniVolantini(definito({
          periodo, cerca: p.cerca, idPromo: p.id_promozione, idArea: p.id_area, idCanale: p.id_canale, validaDal: dal, validaAl: al, pagina, dimensione: 48,
        }), { idGdo });
        return { righe: esito.promozioni.map(r => promozioneConVolantini(s, r, periodo)), totale: esito.totale };
      }));
    },
  },
  {
    codice: 'prodotti_volantino',
    titolo: 'Prodotti di un volantino',
    descrizione: 'I prodotti (box) di un volantino, nell\'ordine delle pagine: nome, marca, formato, prezzi, sconto, meccanica, reparto, posizione sulla pagina e foto. I campi originali dell\'installazione solo se chiesti (dati_installazione).',
    parametri: [ID_VOLANTINO],
    campiLiberi: false,
    campi: [
      t('id', 'Identificativo del prodotto'), t('codice_box', 'Codice del box'), n('pagina', 'Pagina'),
      t('nome', 'Nome'), t('marca', 'Marca'), t('formato', 'Formato'),
      n('prezzo', 'Prezzo in euro', { calcolo: 'Il prezzo stampato nel box; se il box stampa solo il prezzo barrato e lo sconto, quello che ne risulta, arrotondato al centesimo.' }),
      n('prezzo_barrato', 'Prezzo barrato in euro'),
      n('sconto_percentuale', 'Sconto in %', { calcolo: 'Lo sconto stampato nel box; se manca, quello fra prezzo e prezzo barrato, o quello dei dati della referenza.' }),
      t('prezzo_al_kg', 'Prezzo al kg o al litro, come stampato'), t('punti', 'Punti o bollini, come stampati'), b('sottocosto', 'Sottocosto'),
      t('meccanica', 'Meccanica (sconto, fidelity, punti…)'),
      t('reparto.codice', 'Reparto (codice)'), t('reparto.nome', 'Reparto (il nome per il marketing, se impostato)'),
      t('linea.codice', 'Private Label (codice)'), t('linea.nome', 'Private Label'),
      n('spazio_percentuale', 'Spazio occupato sulla pagina in %', { calcolo: 'Larghezza per altezza del riquadro del box, in % della pagina.' }),
      n('posizione.x', 'Posizione: x da 0 a 1'), n('posizione.y', 'Posizione: y da 0 a 1'), n('posizione.larghezza', 'Larghezza da 0 a 1'), n('posizione.altezza', 'Altezza da 0 a 1'),
      e('foto', 'Foto', { voci: 'url' }),
      e('referenze', 'Referenze del box', { voci: [t('nome', 'Nome'), t('marca', 'Marca'), t('formato', 'Formato'), t('gusto', 'Gusto'), t('codice', 'Codice'), e('ean', 'EAN', { voci: 'testo' })] }),
      e('dati_installazione', 'Campi originali dell\'installazione, uno per referenza (a richiesta)', { voci: 'oggetto', suRichiesta: true }),
    ],
    leggi: async (s, p, idGdo, opzioni = TUTTO_CHIESTO) => {
      await volantinoDellaGdo(s, p.id_volantino, idGdo);
      const idVolantino = String(p.id_volantino);
      const [insight, dati] = await Promise.all([
        s.insight.getFlyerInsights(idVolantino, { idGdo }),
        opzioni.chiesto('dati_installazione') ? s.insight.datiInstallazione(idVolantino) : Promise.resolve(null),
      ]);
      // Ordinati per pagina; nella stessa pagina restano nell'ordine degli insight
      return elenco(insight.box)
        .map(voce => prodotto(voce, dati))
        .sort((x, y) => (x.pagina ?? Number.MAX_SAFE_INTEGER) - (y.pagina ?? Number.MAX_SAFE_INTEGER))
        .slice(0, MAX_RIGHE_LETTE);
    },
  },
  {
    codice: 'sintesi_volantino',
    titolo: 'Sintesi di un volantino',
    descrizione: 'I dati della pagina del volantino in una riga: volantino e promozione, i numeri (pagine, prodotti, Prezzo Fidelity…), le Private Labels con linee e bolli, le pagine con il menabò e i reparti, i prodotti in sottocosto, e spazio e sconto per reparto, meccanica e marca.',
    parametri: [ID_VOLANTINO],
    campiLiberi: false,
    rigaUnica: true,
    campi: [
      t('id_volantino', 'Volantino (id)'), t('codice', 'Codice del volantino'),
      t('nome', 'Nome del volantino', { calcolo: 'Insegna e area ("Superstore · Liguria"); senza nessuna delle due, il nome della promozione.' }),
      ...campiPromozione('promozione.'), ...campiRiferimento('area', 'Area'), ...campiRiferimento('canale', 'Canale'),
      n('pagine', 'Pagine', { calcolo: 'Le pagine del PDF del volantino, o fino all\'ultima pagina con un prodotto se sono di più.' }),
      n('prodotti', 'Prodotti (box)', { calcolo: 'I box impaginati: un box può contenere più referenze.' }),
      n('prodotti_per_pagina', 'Prodotti per pagina', { calcolo: 'Prodotti diviso pagine, con un decimale.' }),
      n('referenze', 'Referenze', { calcolo: 'Le referenze di tutti i box, contate una per una.' }),
      n('prodotti_fidelity', 'Prodotti con Prezzo Fidelity', { calcolo: 'I prodotti con la meccanica Prezzo Fidelity.' }),
      n('quota_fidelity', 'Quota Prezzo Fidelity in %', { calcolo: 'I prodotti con la meccanica Prezzo Fidelity sul totale dei prodotti del volantino, in %.' }),
      n('sconto_medio', 'Sconto medio in %', { calcolo: 'Media degli sconti dei prodotti che ne hanno uno, in %: i prodotti senza sconto non contano.' }),
      n('prodotti_con_sconto', 'Prodotti con sconto', { calcolo: 'I prodotti con uno sconto stampato o ricavato dai prezzi.' }),
      n('sottocosto', 'Prodotti sottocosto'),
      n('marche', 'Marche', { calcolo: 'Le marche diverse dei prodotti, senza distinguere maiuscole e spazi.' }),
      n('copertura.prezzo', 'Prodotti con il prezzo, in %', { calcolo: 'Quanti prodotti hanno il dato, in %: sotto il 100% sconti, marche, reparti e spazi valgono solo sui prodotti che lo hanno.' }),
      n('copertura.marca', 'Prodotti con la marca, in %'),
      n('copertura.reparto', 'Prodotti con il reparto, in %'), n('copertura.posizione', 'Prodotti con la posizione, in %'),
      o('private_labels', 'Private Labels: linee del distributore e bolli', {
        calcolo: 'Null quando la libreria agenzia del cliente non dichiara linee del distributore.',
        voci: [
          n('quota_spazio', 'Spazio delle Private Labels in %', { calcolo: 'Lo spazio dei prodotti di tutte le linee sullo spazio dei prodotti del volantino, in %.' }),
          n('quota_prodotti', 'Prodotti delle Private Labels in %', { calcolo: 'I prodotti di tutte le linee sui prodotti del volantino, in %.' }),
          n('prodotti', 'Prodotti delle Private Labels'),
          e('linee', 'Le linee presenti, nell\'ordine dichiarato dal cliente', {
            voci: [
              t('codice', 'Codice della linea'), t('nome', 'Nome'), u('logo', 'Logo'), n('prodotti', 'Prodotti'), n('referenze', 'Referenze'),
              n('quota_spazio', 'Quota dello spazio in %', { calcolo: 'Lo spazio dei prodotti della linea sullo spazio dei prodotti del volantino, in %.' }),
              n('sconto_medio', 'Sconto medio in %', { calcolo: CALCOLO_SCONTO_MEDIO }),
            ],
          }),
          e('bolli', 'I bolli stampati (DOP, Filiera controllata…), per numero di prodotti', {
            voci: [t('codice', 'Codice del bollo'), t('nome', 'Nome'), u('logo', 'Logo'), n('prodotti', 'Prodotti')],
          }),
        ],
      }),
      e('reparti', 'Per reparto', { voci: campiGruppo }), e('meccaniche', 'Per meccanica', { voci: campiGruppo }), e('elenco_marche', 'Per marca', { voci: campiGruppo }),
      e('elenco_pagine', 'Le pagine, dalla prima all\'ultima', {
        voci: [
          n('pagina', 'Pagina'), n('prodotti', 'Prodotti'), n('referenze', 'Referenze'),
          n('spazio_occupato', 'Parte della pagina coperta dai prodotti, in %', { calcolo: 'Somma delle parti di pagina dei suoi prodotti, al più 100.' }),
          o('sezione', 'Sezione del menabò', { calcolo: 'Null quando la pagina non ha una sezione o il cliente non ha il menabò.', voci: [t('nome', 'Nome leggibile'), t('valore', 'Valore della fonte (per Conad CNO la mastro)')] }),
          e('reparti', 'Referenze della pagina per reparto', {
            voci: [t('codice', 'Codice del reparto'), t('nome', 'Reparto'), n('prodotti', 'Prodotti'), n('referenze', 'Referenze')],
          }),
        ],
      }),
      e('menabo', 'Le sezioni del menabò con le loro pagine', {
        calcolo: 'La sezione di una pagina è quella del maggior numero dei suoi prodotti. Null quando la libreria agenzia del cliente non dichiara il menabò o nessuna pagina ha una sezione.',
        voci: [t('nome', 'Sezione'), e('pagine', 'Pagine', { voci: 'numero' })],
      }),
      e('elenco_sottocosto', 'Prodotti in sottocosto, per pagina', {
        voci: [t('id', 'Prodotto (lo stesso id di prodotti_volantino)'), t('nome', 'Nome'), t('marca', 'Marca'), t('formato', 'Formato'), n('pagina', 'Pagina'), n('prezzo', 'Prezzo in euro')],
      }),
    ],
    leggi: async (s, p, idGdo) => {
      const letto = await volantinoDellaGdo(s, p.id_volantino, idGdo);
      return [sintesi(s, String(p.id_volantino), letto, await s.insight.getFlyerInsights(String(p.id_volantino), { idGdo }))];
    },
  },
  {
    codice: 'file_volantino',
    titolo: 'File di un volantino',
    descrizione: 'I file pubblicati di un volantino (PDF, immagini…) con tipo di export, pagine, anteprima e indirizzo di download (si chiama con la stessa chiave).',
    parametri: [ID_VOLANTINO],
    campiLiberi: false,
    campi: [t('id', 'Identificativo del file'), t('nome', 'Nome del file'), t('tipo_export', 'Tipo di export'), t('mime', 'Tipo di file'), n('pagine', 'Pagine'), u('anteprima', 'Anteprima'), u('download', 'Download del file, con la stessa chiave')],
    leggi: async (s, p, idGdo) => elenco((await volantinoDellaGdo(s, p.id_volantino, idGdo)).file).map(fileDelVolantino).slice(0, MAX_RIGHE_LETTE),
  },
  {
    codice: 'punti_vendita',
    titolo: 'Punti vendita',
    collegamenti: [{
      dato: 'volantini_punto_vendita', parametro: 'id_punto_vendita', daCampo: 'id', titolo: 'Con i volantini di oggi',
      parametri: { valida_dal: 'oggi', valida_al: 'oggi' },
    }],
    descrizione: 'L\'anagrafica dei punti vendita della GDO, come nella consultazione. I campi dell\'installazione solo se chiesti (dati_installazione).',
    parametri: [
      CERCA,
      { nome: 'regione', tipo: 'testo', titolo: 'Regione', descrizione: 'Nome della regione.' },
      { nome: 'provincia', tipo: 'testo', titolo: 'Provincia', descrizione: 'Sigla o nome della provincia.' },
      { nome: 'citta', tipo: 'testo', titolo: 'Città', descrizione: 'Nome della città.' },
      ID_CANALE, ID_AREA,
    ],
    campiLiberi: true,
    campi: [
      t('id', 'Identificativo'), t('nome', 'Nome'), t('ragione_sociale', 'Ragione sociale'), t('indirizzo', 'Indirizzo'), t('cap', 'CAP'),
      t('citta', 'Città'), t('provincia', 'Provincia'), t('regione', 'Regione'), t('telefono', 'Telefono'),
      t('canale.id', 'Canale (id)'), t('canale.nome', 'Canale'), t('canale.codice', 'Canale (codice)'),
      t('area.id', 'Area (id)'), t('area.nome', 'Area'), t('area.codice', 'Area (codice)'),
      n('coordinate.lat', 'Latitudine'), n('coordinate.lon', 'Longitudine'),
      o('dati_installazione', 'Campi dell\'installazione (a richiesta)', { suRichiesta: true, liberi: true }),
    ],
    leggi: async (s, p, idGdo, opzioni = TUTTO_CHIESTO) => {
      const ricerca = typeof p.cerca === 'string' ? p.cerca.toLowerCase() : '';
      const uguale = (valore: unknown, voluto: unknown) => typeof voluto !== 'string' || voluto === '' || String(valore ?? '').toLowerCase() === voluto.toLowerCase();
      const conDati = opzioni.chiesto('dati_installazione');
      return (await s.puntiVendita.elenca(idGdo))
        .map(pv => puntoVendita(pv, conDati))
        .filter(pv => uguale(pv.regione, p.regione) && uguale(pv.provincia, p.provincia) && uguale(pv.citta, p.citta)
          && (typeof p.id_canale !== 'string' || pv.canale?.id === p.id_canale) && (typeof p.id_area !== 'string' || pv.area?.id === p.id_area)
          && (ricerca === '' || [pv.nome, pv.citta, pv.indirizzo, pv.ragione_sociale].some(v => String(v ?? '').toLowerCase().includes(ricerca))))
        .slice(0, MAX_RIGHE_LETTE);
    },
  },
  {
    codice: 'volantini_punto_vendita',
    titolo: 'Volantini di un punto vendita',
    collegamenti: [{ dato: 'file_volantino', parametro: 'id_volantino', daCampo: 'id', titolo: 'Con i file' }],
    descrizione: 'I volantini della combinazione canale/area di un punto vendita la cui promozione è valida nell\'intervallo di date chiesto, attivi, prossimi o dello storico, con la loro promozione.',
    parametri: [{ nome: 'id_punto_vendita', tipo: 'testo', titolo: 'Punto vendita', obbligatorio: true, descrizione: 'Identificativo del punto vendita.' }],
    campiLiberi: false,
    validita: { dal: 'promozione.valida_dal', al: 'promozione.valida_al', chiave: 'id' },
    campi: [t('id', 'Identificativo del volantino'), t('codice', 'Codice del volantino'), t('periodo', 'Periodo (attivi, prossimi, storico)'), ...campiPromozione('promozione.')],
    leggi: async (s, p, idGdo) => (await s.puntiVendita.volantiniNellIntervallo(idGdo, p.id_punto_vendita as string, intervalloDate(p))).map(v => {
      const k = oggetto(v) ?? {};
      const pr = oggetto(k.promo) ?? {};
      return {
        id: testo(k.id_kit),
        codice: testo(k.titolo_kit),
        periodo: periodoConsultazioneDellaPromo(testo(pr.stato)) ?? null,
        promozione: promozione(s, { id: pr.id, nome: pr.nome, dal: pr.validita_dal, al: pr.validita_al }),
      };
    }).slice(0, MAX_RIGHE_LETTE),
  },
  {
    codice: 'confronto_edizione',
    titolo: 'Confronto con l\'edizione precedente',
    descrizione: 'Il confronto di un volantino con la sua edizione precedente: sintesi, spazio per reparto, prodotti entrati e usciti. Una riga sola, o nessuna se manca l\'edizione precedente.',
    parametri: [ID_VOLANTINO],
    campiLiberi: false,
    rigaUnica: true,
    campi: [
      t('edizione_precedente.id_volantino', 'Edizione precedente (id)'), t('edizione_precedente.codice', 'Edizione precedente (codice)'),
      b('edizione_precedente.storico', 'Edizione dello storico'), ...campiPromozione('edizione_precedente.promozione.'),
      ...campiRiferimento('edizione_precedente.area', 'Area'), ...campiRiferimento('edizione_precedente.canale', 'Canale'),
      ...campiVoceConfronto('sintesi.referenze', 'Referenze'), ...campiVoceConfronto('sintesi.prodotti', 'Prodotti'),
      ...campiVoceConfronto('sintesi.pagine', 'Pagine'), ...campiVoceConfronto('sintesi.sconto_medio', 'Sconto medio'),
      ...campiVoceConfronto('sintesi.quota_fidelity', 'Quota fidelity'), ...campiVoceConfronto('sintesi.sottocosto', 'Sottocosto'),
      ...campiVoceConfronto('sintesi.marche', 'Marche'),
      e('spazio_per_reparto', 'Spazio per reparto in %', { voci: [t('codice', 'Codice'), t('nome', 'Reparto'), n('attuale', 'Ora'), n('precedente', 'Prima')] }),
      e('prodotti_entrati', 'Prodotti entrati', { voci: campiProdottoConfronto }), e('prodotti_usciti', 'Prodotti usciti', { voci: campiProdottoConfronto }),
    ],
    leggi: async (s, p, idGdo) => {
      await volantinoDellaGdo(s, p.id_volantino, idGdo);
      const c = await s.insight.edizionePrecedente(String(p.id_volantino), { idGdo });
      return c ? [confronto(s, c)] : [];
    },
  },
];

export const CATALOGO_DATI_API: readonly DatoApi[] = DATI_BASE.map(conValidita);

export const datoDelCatalogo = (codice: string): DatoApi | undefined => CATALOGO_DATI_API.find(d => d.codice === codice);

/**
 * Percorsi dei campi `url` del dato, anche elenchi di url e campi url delle voci di un elenco di oggetti
 * (copertine.anteprima): i valori relativi (/olimpo/...) escono con l'origine del server.
 */
const percorsiUrl = (campi: readonly CampoCatalogo[]): string[] => campi.flatMap(c => {
  if (c.tipo === 'url' || (c.tipo === 'elenco' && c.voci === 'url')) return [c.campo];
  if ((c.tipo === 'elenco' || c.tipo === 'oggetto') && Array.isArray(c.voci)) return percorsiUrl(c.voci).map(p => `${c.campo}.${p}`);
  return [];
});

export const campiUrlDi = (dato: DatoApi): Set<string> => new Set(percorsiUrl(dato.campi));

/** Rende completo un indirizzo relativo; uno già completo, o un valore che non è un percorso, resta com'è. */
export const urlCompleto = (valore: unknown, origine: string): unknown =>
  typeof valore === 'string' && valore.startsWith('/') && !valore.startsWith('//') ? `${origine.replace(/\/+$/, '')}${valore}` : valore;

/** Descrizione del dato senza la lettura: è quello che vede l'interfaccia. */
export const descrivi = ({ leggi: _leggi, ...resto }: DatoApi) => resto;
