import { intervalloRichiesto, oggiARoma, validitaNellIntervallo, ANCORE_DATA, RELAZIONI_VALIDITA } from './dateDinamicheApi';
import { NOMI_LIBERI, SEGMENTI_VIETATI, leggiPercorso } from './apiQuery';
import type { RispostaInterfaccia } from './paginaInterfacciaApi';
import type { ParametroDato } from './parametriApi';
import type { RichiestaRitaglio } from './ritaglioBox';

/**
 * Catalogo dei dati che una GDO può chiamare dalle API (spec fidelity/api-per-gdo). I dati non sono più gli
 * stessi per tutti: li dichiara la libreria agenzia dell'installazione (IAgenziaLib.datiApi), e
 * un'installazione che non ne dichiara ha il catalogo vuoto. Qui restano le regole comuni: come si descrive
 * un dato, come si legge per date, come si traduce nella forma comune.
 *
 * Forma comune di tutti i dati: nomi in snake_case, il linguaggio della GDO (volantino, promozione, punto
 * vendita) e non quello interno (kit, promo), righe annidate, date AAAA-MM-GG, prezzi e percentuali come
 * numeri, null per un valore assente. Le sorgenti restituiscono la loro forma interna: i dati la traducono.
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
   * campi; l'oggetto esce intero, o null quando manca.
   */
  voci?: TipoCampo | readonly CampoCatalogo[];
  /** Esce solo se chi chiama lo indica fra i campi: non fa parte della riga di default. */
  suRichiesta?: boolean;
  /**
   * Il valore si calcola solo per le righe della pagina restituita (DatoApi.completaPagina), perché costa:
   * un'immagine da leggere e ritagliare. Per questo non si può usare per ordinare.
   */
  dopoLaPagina?: boolean;
}

export interface AmbitoLettura {
  idGdo: string;
}

/** Un intervallo di giorni AAAA-MM-GG; un estremo null è aperto da quel lato. */
export interface IntervalloDate {
  dal: string | null;
  al: string | null;
}

/**
 * Un volantino pubblicato della GDO, come lo leggono i dati: promozione, area, canale. Le date della
 * promozione sono giorni AAAA-MM-GG; `statoPromo` dice in che periodo si consulta (attivi, prossimi, storico).
 */
export interface VolantinoLetto {
  id: string;
  titolo: string;
  idPromo: string;
  nomePromo: string | null;
  statoPromo: string | null;
  validitaDal: string | null;
  validitaAl: string | null;
  idArea: string | null;
  area: string | null;
  idCanale: string | null;
  canale: string | null;
}

/** Il PDF di un volantino in Olimpo: il guid e le pagine, 0 quando il PDF non lo dice. */
export interface PdfLetto {
  idOlimpo: string;
  pagine: number;
}

/** Quello che serve ai dati dai servizi dell'applicazione: piccolo, così si prova senza database. */
export interface SorgentiDati {
  volantini: {
    /**
     * I volantini pubblicati della GDO, di ogni periodo (attivi, prossimi, storico), la cui promozione tocca
     * l'intervallo, con almeno una referenza in cui compare il testo dell'EAN. Il filtro è largo: l'EAN
     * esatto lo confronta il dato sui prodotti dei box.
     */
    conEan(idGdo: string, ean: string, intervallo: IntervalloDate): Promise<VolantinoLetto[]>;
    /**
     * Il guid Olimpo della foto di un EAN nei volantini pubblicati della GDO, di ogni periodo: la prima foto
     * della riga più recente in cui l'EAN è il prodotto principale e ha una foto; null se non ce n'è.
     */
    fotoDellEan(idGdo: string, ean: string): Promise<string | null>;
    /**
     * Il PDF in Olimpo di più volantini, per id del volantino in minuscolo: il guid e le pagine (0 quando il PDF
     * non lo dice). Un volantino senza PDF in Olimpo non compare.
     */
    pdf(idVolantini: readonly string[]): Promise<ReadonlyMap<string, PdfLetto>>;
  };
  insight: {
    /**
     * I box di più volantini che contengono un prodotto con l'EAN, come li mostrano gli insight (con i loro
     * prodotti in dettaglioProdotti), per id del volantino in minuscolo: letti solo dalle righe di quei box,
     * in una volta per tutti i volantini. Può esserci anche un altro box con lo stesso codice nella stessa
     * pagina: l'EAN esatto lo confronta il dato. Un volantino senza l'EAN non compare. Ogni box ha anche
     * datiDellEan: i campi originali dell'installazione del primo prodotto con l'EAN (null se non ne ha).
     */
    boxConEan(idVolantini: readonly string[], ean: string, ambito: AmbitoLettura): Promise<ReadonlyMap<string, readonly Record<string, unknown>[]>>;
  };
  immagini: {
    /** La foto Olimpo con questo guid, piccola, come data:<tipo>;base64; null se non si può leggere. */
    miniatura(guid: string): Promise<string | null>;
    /** Il box ritagliato dalla pagina del PDF in Olimpo, piccolo, come data:image/jpeg;base64; null se non si può leggere. */
    ritaglio(richiesta: RichiestaRitaglio): Promise<string | null>;
  };
  /** Codice dell'iniziativa dal nome della promozione, come lo legge la libreria dell'agenzia; null se non c'è. */
  codiceIniziativa(nomePromozione: string): string | null;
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
  /** Entro quando (Date.now()) la chiamata deve finire: oltre, un lavoro lungo si ferma con BUDGET_SUPERATO. */
  scadenza?: number;
}

export interface DatoApi {
  codice: string;
  titolo: string;
  descrizione: string;
  parametri: readonly ParametroDato[];
  campi: readonly CampoCatalogo[];
  collegamenti?: readonly CollegamentoApi[];
  /**
   * Il dato ha anche i campi dell'installazione, al primo livello della riga con il nome in snake_case
   * (conCampiLiberi): escono dopo quelli del catalogo senza il parametro campi, e si chiedono per nome.
   */
  campiLiberi: boolean;
  /** Il dato ha al più una riga: collegato a un altro dato esce come oggetto. */
  rigaUnica?: boolean;
  /**
   * Percorsi della validità di una riga: il dato si legge solo per date, con valida_dal e/o valida_al (almeno
   * uno) e valida_come. `chiave` toglie i doppioni fra periodi.
   */
  validita?: { dal: string; al: string; chiave: string };
  leggi(sorgenti: SorgentiDati, parametri: Record<string, unknown>, idGdo: string, opzioni?: OpzioniLettura): Promise<unknown[]>;
  /**
   * Completa le righe lette della sola pagina restituita con i campi `dopoLaPagina` chiesti, nello stesso
   * ordine. Le righe sono quelle di `leggi`, con gli indirizzi già completi.
   */
  completaPagina?(sorgenti: SorgentiDati, righe: unknown[], idGdo: string, opzioni: OpzioniLettura): Promise<unknown[]>;
  /**
   * La pagina HTML dimostrativa della risposta, che si vede solo nella prova della pagina Dati API (spec
   * api-per-gdo, "Interfaccia dimostrativa solo nella prova"): riceve le righe della pagina come escono nel JSON.
   * Le chiamate con la chiave non la restituiscono mai. Un dato senza non ha un'interfaccia.
   */
  interfaccia?(risposta: RispostaInterfaccia): string;
}

/** Tetto di righe lette per una chiamata: oltre, il dato va ristretto con i parametri. */
export const MAX_RIGHE_LETTE = 5000;

// ─── Validità ────────────────────────────────────────────────────────────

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

/** La riga che comincia più tardi prima; senza data di inizio in fondo. A parità resta l'ordine di lettura. */
const piuRecentePrima = (percorsoDal: string) => (a: unknown, b: unknown): number => {
  const da = leggiPercorso(a, percorsoDal);
  const db = leggiPercorso(b, percorsoDal);
  const ga = typeof da === 'string' ? da : '';
  const gb = typeof db === 'string' ? db : '';
  return ga === gb ? 0 : ga < gb ? 1 : -1;
};

/**
 * Aggiunge a un dato con validità i parametri valida_dal, valida_al e valida_come, e lo legge solo per date:
 * almeno un estremo, le righe la cui validità sta nell'intervallo, senza doppioni, dalla validità che
 * comincia più tardi.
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

/** Il catalogo pronto da usare: i dati dichiarati, con i parametri delle date per quelli con validità. */
export const catalogoDi = (dati: readonly DatoApi[] | null | undefined): readonly DatoApi[] => (dati ?? []).map(conValidita);

export const datoDi = (catalogo: readonly DatoApi[], codice: string): DatoApi | undefined => catalogo.find(d => d.codice === codice);

// ─── Traduzione nella forma comune ───────────────────────────────────────

type Oggetto = Record<string, unknown>;

export const oggetto = (v: unknown): Oggetto | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Oggetto : null);
export const elenco = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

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

export const arrotonda = (v: unknown, decimali: number): number | null => {
  const n = numero(v);
  if (n === null) return null;
  const f = 10 ** decimali;
  return Math.round(n * f) / f;
};

/** Percentuale con al più due decimali. */
export const percentuale = (v: unknown): number | null => arrotonda(v, 2);

export const intero = (v: unknown): number | null => {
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

/** Un riferimento (area, canale) sempre con id e nome; null se mancano tutti e due. */
export const riferimento = (id: unknown, nome: unknown): { id: string | null; nome: string | null } | null => {
  const r = { id: testo(id), nome: testo(nome) };
  return r.id === null && r.nome === null ? null : r;
};

/** La promozione, sempre con gli stessi campi. Il codice dell'iniziativa, se la sorgente non lo dà, viene dal nome. */
export const promozione = (s: Pick<SorgentiDati, 'codiceIniziativa'>, p: {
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

// ─── Campi del catalogo ──────────────────────────────────────────────────

const campo = (tipo: TipoCampo) => (c: string, etichetta: string, extra: Partial<CampoCatalogo> = {}): CampoCatalogo => ({ campo: c, tipo, etichetta, ...extra });

/** Costruttori dei campi, per tipo. */
export const CAMPO = {
  testo: campo('testo'),
  numero: campo('numero'),
  booleano: campo('booleano'),
  data: campo('data'),
  url: campo('url'),
  elenco: campo('elenco'),
  oggetto: campo('oggetto'),
} as const;

/** I campi della promozione, sotto il prefisso indicato ("promozione."). */
export const campiPromozione = (prefisso: string): CampoCatalogo[] => [
  CAMPO.testo(`${prefisso}id`, 'Promozione (id)'), CAMPO.testo(`${prefisso}nome`, 'Promozione'), CAMPO.testo(`${prefisso}codice_iniziativa`, 'Codice iniziativa'),
  CAMPO.data(`${prefisso}valida_dal`, 'Valida dal'), CAMPO.data(`${prefisso}valida_al`, 'Valida al'),
];

/** Id e nome di un riferimento (area, canale). */
export const campiRiferimento = (prefisso: string, cosa: string): CampoCatalogo[] => [
  CAMPO.testo(`${prefisso}.id`, `${cosa} (id)`), CAMPO.testo(`${prefisso}.nome`, cosa),
];

// ─── Uscita ──────────────────────────────────────────────────────────────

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

/**
 * Descrizione del dato senza le funzioni di lettura: è quello che vede la pagina Dati API. Della pagina
 * dimostrativa dice solo se il dato ne ha una.
 */
export const descrivi = ({ leggi: _leggi, completaPagina: _completa, interfaccia, ...resto }: DatoApi) => ({ ...resto, interfaccia: interfaccia !== undefined });

/**
 * Un nome dell'installazione in snake_case: combinazioneAssegnata diventa combinazione_assegnata, M_FID m_fid,
 * prezzo_base_KgL prezzo_base_kg_l. Ogni carattere che non è lettera o cifra diventa _.
 */
export const inSnakeCase = (nome: string): string =>
  nome
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();

/**
 * La riga con i campi dell'installazione al primo livello, dopo i suoi (spec api-per-gdo, "Storia di una
 * referenza per EAN"): il nome in snake_case, il valore come lo scrive l'installazione. Un nome che la riga
 * ha già non entra: vince il campo del dato. Fra due campi con lo stesso nome in snake_case vince quello già
 * scritto così (m_fid prima di M_FID). La riga dichiara i loro nomi (NOMI_LIBERI): solo quelli escono come
 * campi dell'installazione.
 */
export const conCampiLiberi = <T extends Record<string, unknown>>(riga: T, dati: Readonly<Record<string, unknown>> | null): T => {
  const liberi = new Map<string, unknown>();
  const scrittiCosi = new Set<string>();
  for (const [chiave, valore] of Object.entries(dati ?? {})) {
    const nome = inSnakeCase(chiave);
    if (nome === '' || SEGMENTI_VIETATI.has(nome) || Object.prototype.hasOwnProperty.call(riga, nome)) continue;
    const giaCosi = chiave === nome;
    if (liberi.has(nome) && (scrittiCosi.has(nome) || !giaCosi)) continue;
    liberi.set(nome, valore);
    if (giaCosi) scrittiCosi.add(nome);
  }
  return Object.assign({ ...riga }, Object.fromEntries(liberi), { [NOMI_LIBERI]: [...liberi.keys()] });
};
