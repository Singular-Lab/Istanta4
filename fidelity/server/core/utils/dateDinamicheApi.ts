import { richiesta } from './apiQuery';

/**
 * Date dinamiche dei parametri delle API (spec fidelity/api-per-gdo): un estremo è una data ISO oppure
 * un'espressione calcolata al momento della chiamata, nel fuso Europe/Rome. Niente è salvato.
 *
 * Forma: `ancora` e, facoltativo, `scostamento`. Lo scostamento si applica a oggi, poi l'ancora porta al
 * primo o all'ultimo giorno del periodo: `fine_mese+1m` è la fine del mese prossimo.
 */

export const ANCORE_DATA = ['oggi', 'inizio_settimana', 'fine_settimana', 'inizio_mese', 'fine_mese', 'inizio_anno', 'fine_anno'] as const;
export const RELAZIONI_VALIDITA = ['sovrapposta', 'contenuta', 'contiene', 'inizia', 'finisce'] as const;
export type RelazioneValidita = (typeof RELAZIONI_VALIDITA)[number];

const ESPRESSIONE = new RegExp(`^(${ANCORE_DATA.join('|')})(?:([+-])(\\d{1,4})([gsma]))?$`);
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const FUSO = 'Europe/Rome';

/** Giorno, mese (1-12) e anno di una data in UTC, senza ore: i calcoli non dipendono dall'ora legale. */
const giorni = (a: number, m: number, g: number): number => Date.UTC(a, m - 1, g) / 86_400_000;
const daGiorni = (n: number): { a: number; m: number; g: number } => {
  const d = new Date(n * 86_400_000);
  return { a: d.getUTCFullYear(), m: d.getUTCMonth() + 1, g: d.getUTCDate() };
};
const ultimoDelMese = (a: number, m: number): number => new Date(Date.UTC(a, m, 0)).getUTCDate();
const iso = ({ a, m, g }: { a: number; m: number; g: number }): string => `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(g).padStart(2, '0')}`;

/** Oggi a Roma, come AAAA-MM-GG. */
export const oggiARoma = (adesso: Date = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(adesso);

const dataIsoValida = (testo: string): boolean => {
  const trovato = ISO.exec(testo);
  if (!trovato) return false;
  const [a, m, g] = [Number(trovato[1]), Number(trovato[2]), Number(trovato[3])];
  return m >= 1 && m <= 12 && g >= 1 && g <= ultimoDelMese(a, m);
};

/** Somma mesi: il giorno che non esiste nel mese di arrivo diventa l'ultimo di quel mese. */
const sommaMesi = ({ a, m, g }: { a: number; m: number; g: number }, mesi: number): { a: number; m: number; g: number } => {
  const indice = a * 12 + (m - 1) + mesi;
  const na = Math.floor(indice / 12);
  const nm = (indice % 12) + 1;
  return { a: na, m: nm, g: Math.min(g, ultimoDelMese(na, nm)) };
};

/** Da data ISO o espressione alla data ISO, o errore che nomina il parametro. */
export const risolviData = (valore: unknown, parametro: string, adesso: Date = new Date()): string => {
  if (typeof valore !== 'string') return richiesta(`${parametro} deve essere una data (AAAA-MM-GG) o un'espressione come oggi+7g`, 'PARAMETRO_NON_VALIDO', parametro);
  const testo = valore.trim().toLowerCase();
  if (ISO.test(testo)) {
    if (!dataIsoValida(testo)) return richiesta(`${parametro}: la data ${testo} non esiste`, 'PARAMETRO_NON_VALIDO', parametro);
    return testo;
  }
  const trovato = ESPRESSIONE.exec(testo);
  if (!trovato) {
    return richiesta(`${parametro}: "${valore.trim()}" non è una data. Usa AAAA-MM-GG oppure ${ANCORE_DATA.join(', ')} con uno scostamento come +7g, -1m, +2s, +1a`, 'PARAMETRO_NON_VALIDO', parametro);
  }
  const [, ancora, segno, quantita, unita] = trovato;
  const oggi = ISO.exec(oggiARoma(adesso)) as RegExpExecArray;
  let corrente = { a: Number(oggi[1]), m: Number(oggi[2]), g: Number(oggi[3]) };
  if (segno) {
    const n = (segno === '-' ? -1 : 1) * Number(quantita);
    if (unita === 'g' || unita === 's') corrente = daGiorni(giorni(corrente.a, corrente.m, corrente.g) + (unita === 's' ? n * 7 : n));
    else corrente = sommaMesi(corrente, unita === 'm' ? n : n * 12);
  }
  switch (ancora) {
    case 'inizio_settimana': {
      const n = giorni(corrente.a, corrente.m, corrente.g);
      return iso(daGiorni(n - (((new Date(n * 86_400_000).getUTCDay()) + 6) % 7)));
    }
    case 'fine_settimana': {
      const n = giorni(corrente.a, corrente.m, corrente.g);
      return iso(daGiorni(n + (7 - (new Date(n * 86_400_000).getUTCDay())) % 7));
    }
    case 'inizio_mese': return iso({ ...corrente, g: 1 });
    case 'fine_mese': return iso({ ...corrente, g: ultimoDelMese(corrente.a, corrente.m) });
    case 'inizio_anno': return iso({ a: corrente.a, m: 1, g: 1 });
    case 'fine_anno': return iso({ a: corrente.a, m: 12, g: 31 });
    default: return iso(corrente);
  }
};

export interface IntervalloValidita {
  dal: string | null;
  al: string | null;
  come: RelazioneValidita;
}

/** L'intervallo chiesto dai parametri già risolti, o null se la chiamata non lo chiede. */
export const intervalloDaParametri = (parametri: Record<string, unknown>): IntervalloValidita | null => {
  const dal = typeof parametri.valida_dal === 'string' ? parametri.valida_dal : null;
  const al = typeof parametri.valida_al === 'string' ? parametri.valida_al : null;
  if (dal === null && al === null) return null;
  if (dal !== null && al !== null && dal > al) return richiesta(`valida_dal (${dal}) viene dopo valida_al (${al})`, 'PARAMETRO_NON_VALIDO', 'valida_al');
  return { dal, al, come: (parametri.valida_come as RelazioneValidita | undefined) ?? 'sovrapposta' };
};

/** I parametri dei dati con validità: chi li ha si legge solo per date, mai per periodo. */
export const PARAMETRI_DATE_VALIDITA = ['valida_dal', 'valida_al'] as const;

/** Il dato con questi parametri si legge per date (ha valida_dal e valida_al)? */
export const richiedeIntervallo = (nomiParametri: readonly string[]): boolean =>
  PARAMETRI_DATE_VALIDITA.every(nome => nomiParametri.includes(nome));

export const MESSAGGIO_INTERVALLO_MANCANTE = 'Indica almeno una data di validità: valida_dal, valida_al o tutte e due (per esempio valida_dal=oggi&valida_al=oggi)';

/**
 * L'intervallo di un dato con validità, che lo vuole sempre: senza né valida_dal né valida_al la chiamata
 * è un errore PARAMETRO_MANCANTE su valida_dal (spec "Filtro per validità con date dinamiche").
 */
export const intervalloRichiesto = (parametri: Record<string, unknown>): IntervalloValidita =>
  intervalloDaParametri(parametri) ?? richiesta(MESSAGGIO_INTERVALLO_MANCANTE, 'PARAMETRO_MANCANTE', 'valida_dal');

const giornoDi = (valore: unknown): string | null => (typeof valore === 'string' && ISO.test(valore.slice(0, 10)) ? valore.slice(0, 10) : null);

/**
 * La validità di una riga (dal, al) sta nell'intervallo chiesto? Una riga senza date non ha validità e
 * resta fuori; una validità aperta su un lato (dal o al mancante) si estende all'infinito da quel lato.
 */
export const validitaNellIntervallo = (validitaDal: unknown, validitaAl: unknown, { dal, al, come }: IntervalloValidita): boolean => {
  const da = giornoDi(validitaDal);
  const a = giornoDi(validitaAl);
  if (da === null && a === null) return false;
  const inizio = da ?? '0000-01-01';
  const fine = a ?? '9999-12-31';
  const da0 = dal ?? '0000-01-01';
  const a0 = al ?? '9999-12-31';
  switch (come) {
    case 'contenuta': return inizio >= da0 && fine <= a0;
    case 'contiene': return inizio <= da0 && fine >= a0;
    case 'inizia': return inizio >= da0 && inizio <= a0;
    case 'finisce': return fine >= da0 && fine <= a0;
    default: return inizio <= a0 && fine >= da0;
  }
};
