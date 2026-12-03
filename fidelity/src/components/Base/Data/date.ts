/**
 * Date e ore dei campi di Fidelity, senza librerie: un giorno è un testo AAAA-MM-GG, un'ora HH:MM,
 * un giorno con l'ora AAAA-MM-GGTHH:MM (come i campi nativi che sostituiscono). I calcoli sui
 * giorni si fanno in UTC, così l'ora legale non sposta mai un giorno.
 */

export interface Intervallo {
  /** Primo giorno (AAAA-MM-GG), "" se non indicato. */
  dal: string;
  /** Ultimo giorno (AAAA-MM-GG), "" se non indicato. */
  al: string;
}

export const NOMI_MESI = [
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
] as const;

/** I giorni della settimana da lunedì, come li mostra il calendario. */
export const GIORNI_SETTIMANA = [
  { breve: "lu", nome: "lunedì" },
  { breve: "ma", nome: "martedì" },
  { breve: "me", nome: "mercoledì" },
  { breve: "gi", nome: "giovedì" },
  { breve: "ve", nome: "venerdì" },
  { breve: "sa", nome: "sabato" },
  { breve: "do", nome: "domenica" },
] as const;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const GIORNO_MS = 86_400_000;

const due = (n: number) => String(n).padStart(2, "0");

/** Giorni del mese (mese da 1 a 12). */
export const giorniNelMese = (anno: number, mese: number): number => new Date(Date.UTC(anno, mese, 0)).getUTCDate();

/** Il giorno ISO di anno, mese (1-12) e giorno, o null se non esiste (31 aprile, 29 febbraio 2027…). */
export function componiGiorno(anno: number, mese: number, giorno: number): string | null {
  if (!Number.isInteger(anno) || !Number.isInteger(mese) || !Number.isInteger(giorno)) return null;
  if (anno < 1 || anno > 9999 || mese < 1 || mese > 12 || giorno < 1 || giorno > giorniNelMese(anno, mese)) return null;
  return `${String(anno).padStart(4, "0")}-${due(mese)}-${due(giorno)}`;
}

/** Anno, mese (1-12) e giorno di un giorno ISO, o null se il testo non è un giorno che esiste. */
export function partiGiorno(iso: string | null | undefined): { anno: number; mese: number; giorno: number } | null {
  const trovato = typeof iso === "string" ? ISO.exec(iso) : null;
  if (!trovato) return null;
  const [anno, mese, giorno] = [Number(trovato[1]), Number(trovato[2]), Number(trovato[3])];
  return componiGiorno(anno, mese, giorno) ? { anno, mese, giorno } : null;
}

export const giornoValido = (iso: string | null | undefined): iso is string => partiGiorno(iso) !== null;

/** Oggi nel fuso del browser. */
export const oggi = (adesso: Date = new Date()): string =>
  componiGiorno(adesso.getFullYear(), adesso.getMonth() + 1, adesso.getDate()) as string;

const aNumero = (iso: string): number => {
  const p = partiGiorno(iso) as { anno: number; mese: number; giorno: number };
  return Date.UTC(p.anno, p.mese - 1, p.giorno) / GIORNO_MS;
};
const daNumero = (n: number): string => {
  const d = new Date(n * GIORNO_MS);
  return componiGiorno(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()) as string;
};

export const aggiungiGiorni = (iso: string, giorni: number): string => daNumero(aNumero(iso) + giorni);

/** Somma mesi; il giorno che nel mese di arrivo non c'è diventa l'ultimo (31 gennaio + 1 mese = 28 o 29 febbraio). */
export function aggiungiMesi(iso: string, mesi: number): string {
  const p = partiGiorno(iso) as { anno: number; mese: number; giorno: number };
  const indice = p.anno * 12 + (p.mese - 1) + mesi;
  const anno = Math.floor(indice / 12);
  const mese = (indice % 12) + 1;
  return componiGiorno(anno, mese, Math.min(p.giorno, giorniNelMese(anno, mese))) as string;
}

/** Posizione nella settimana da lunedì (0) a domenica (6). */
export const giornoDellaSettimana = (iso: string): number => (new Date(aNumero(iso) * GIORNO_MS).getUTCDay() + 6) % 7;

/** Le sei settimane del calendario di un mese, da lunedì: 42 giorni, compresi quelli dei mesi accanto. */
export function settimaneDelMese(anno: number, mese: number): string[][] {
  const primo = componiGiorno(anno, mese, 1) as string;
  const inizio = aggiungiGiorni(primo, -giornoDellaSettimana(primo));
  return Array.from({ length: 6 }, (_, s) => Array.from({ length: 7 }, (_, g) => aggiungiGiorni(inizio, s * 7 + g)));
}

/** Il giorno dentro i limiti: prima di min diventa min, dopo max diventa max. */
export function neiLimiti(iso: string, min?: string, max?: string): string {
  if (min && giornoValido(min) && iso < min) return min;
  if (max && giornoValido(max) && iso > max) return max;
  return iso;
}

export const fuoriLimiti = (iso: string, min?: string, max?: string): boolean =>
  Boolean((min && giornoValido(min) && iso < min) || (max && giornoValido(max) && iso > max));

/** GG/MM/AAAA, come si scrive in Italia; "" per un valore che non è un giorno. */
export function formattaGiorno(iso: string | null | undefined): string {
  const p = partiGiorno(iso);
  return p ? `${due(p.giorno)}/${due(p.mese)}/${String(p.anno).padStart(4, "0")}` : "";
}

/** "giovedì 3 dicembre 2026": il nome di un giorno per chi usa uno screen reader. */
export function giornoPerEsteso(iso: string): string {
  const p = partiGiorno(iso);
  if (!p) return "";
  return `${GIORNI_SETTIMANA[giornoDellaSettimana(iso)].nome} ${p.giorno} ${NOMI_MESI[p.mese - 1]} ${p.anno}`;
}

/**
 * Il giorno scritto da una persona, o null se non si capisce o non esiste. Vale GG/MM/AAAA con /, - o .
 * come separatore (anche G/M/AA, anni dal 2000), GGMMAAAA, G/M (anno di oggi) e AAAA-MM-GG.
 */
export function leggiGiorno(testo: string, adesso: Date = new Date()): string | null {
  const t = testo.trim();
  if (!t) return null;
  const iso = ISO.exec(t);
  if (iso) return componiGiorno(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const compatta = /^(\d{2})(\d{2})(\d{4})$/.exec(t);
  if (compatta) return componiGiorno(Number(compatta[3]), Number(compatta[2]), Number(compatta[1]));
  const parti = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{2}|\d{4}))?$/.exec(t);
  if (!parti) return null;
  const anno = parti[3] === undefined ? adesso.getFullYear() : parti[3].length === 2 ? 2000 + Number(parti[3]) : Number(parti[3]);
  return componiGiorno(anno, Number(parti[2]), Number(parti[1]));
}

const TRATTINO_INTERVALLO = /\s+[-–—]\s+|\s*[–—]\s*|\s+al\s+/i;

/** "GG/MM/AAAA – GG/MM/AAAA"; con un solo estremo "dal …" o "fino al …"; "" se vuoto. */
export function formattaIntervallo({ dal, al }: Intervallo): string {
  const da = formattaGiorno(dal);
  const a = formattaGiorno(al);
  if (da && a) return `${da} – ${a}`;
  if (da) return `dal ${da}`;
  if (a) return `fino al ${a}`;
  return "";
}

/**
 * L'intervallo scritto da una persona: due giorni separati da un trattino con gli spazi, una lineetta o
 * "al" (anche "dal 1/12 al 7/12"); un giorno solo vale come intervallo di un giorno. Null se non si
 * capisce; gli estremi al contrario si scambiano.
 */
export function leggiIntervallo(testo: string, adesso: Date = new Date()): Intervallo | null {
  const t = testo.trim().replace(/^dal\s+/i, "");
  if (!t) return null;
  const fino = /^fino\s+al\s+(.+)$/i.exec(t);
  if (fino) {
    const al = leggiGiorno(fino[1], adesso);
    return al ? { dal: "", al } : null;
  }
  const parti = t.split(TRATTINO_INTERVALLO);
  if (parti.length > 2) return null;
  const dal = leggiGiorno(parti[0], adesso);
  const al = parti.length === 2 ? leggiGiorno(parti[1], adesso) : dal;
  if (!dal || !al) return null;
  return dal <= al ? { dal, al } : { dal: al, al: dal };
}

/** L'ora scritta da una persona come HH:MM, o null: 9, 930, 0930, 9:30, 9.30, 09:30. */
export function leggiOra(testo: string): string | null {
  const t = testo.trim();
  const trovato = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(t);
  if (!trovato) return null;
  // "930" si legge 9:30: i minuti sono sempre le ultime due cifre
  const ore = Number(trovato[1]);
  const minuti = trovato[2] === undefined ? 0 : Number(trovato[2]);
  if (ore > 23 || minuti > 59) return null;
  return `${due(ore)}:${due(minuti)}`;
}

export const oraValida = (ora: string | null | undefined): ora is string =>
  typeof ora === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(ora);

/** Gli orari di un giorno ogni `passo` minuti, da 00:00. */
export function orariDelGiorno(passo = 30): string[] {
  const minuti = Math.min(Math.max(Math.round(passo), 1), 720);
  return Array.from({ length: Math.ceil(1440 / minuti) }, (_, i) => `${due(Math.floor((i * minuti) / 60))}:${due((i * minuti) % 60)}`);
}

/** Giorno e ora di un valore AAAA-MM-GGTHH:MM (anche con i secondi), vuoti se mancano. */
export function partiGiornoOra(valore: string | null | undefined): { giorno: string; ora: string } {
  const [giorno = "", resto = ""] = (valore ?? "").split("T");
  const ora = resto.slice(0, 5);
  return { giorno: giornoValido(giorno) ? giorno : "", ora: oraValida(ora) ? ora : "" };
}
