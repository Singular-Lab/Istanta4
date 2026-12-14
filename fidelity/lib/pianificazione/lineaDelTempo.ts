import type { PeriodoCalendario } from '../consultazione/calendarioPromo';

/*
 * I giorni e l'asse della linea del tempo di Calendario promo e Pianificazione promo (spec
 * calendario-volantini e avanzamento-produzione): settimane ISO e mesi dell'asse, giorni scritti
 * per le persone. I giorni sono date AAAA-MM-GG del calendario italiano, estremi compresi. Come si
 * scorre e si ingrandisce la linea del tempo sta in vistaContinua.ts.
 */

/* ---------- Giorni ---------- */

const MS_GIORNO = 86_400_000;

const GIORNO_DI_ROMA = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Il giorno del calendario italiano (AAAA-MM-GG) di un istante, come lo contano le promozioni. */
export const giornoDiRoma = (istante: string | Date): string => GIORNO_DI_ROMA.format(typeof istante === 'string' ? new Date(istante) : istante);

/** Il giorno come numero (giorni dal 1970), per contare e spostare. */
export const numeroGiorno = (iso: string): number => {
  const [anno, mese, giorno] = iso.split('-').map(Number);
  return Date.UTC(anno, mese - 1, giorno) / MS_GIORNO;
};

export const giornoDaNumero = (numero: number): string => new Date(numero * MS_GIORNO).toISOString().slice(0, 10);

export const aggiungiGiorni = (iso: string, giorni: number): string => giornoDaNumero(numeroGiorno(iso) + giorni);

/** Giorni da `da` ad `a`: negativi se `a` viene prima. */
export const giorniFra = (da: string, a: string): number => numeroGiorno(a) - numeroGiorno(da);

/** Il giorno della settimana, dal lunedì (1) alla domenica (7). */
export const giornoDellaSettimana = (iso: string): number => ((new Date(numeroGiorno(iso) * MS_GIORNO).getUTCDay() + 6) % 7) + 1;

export const lunediDi = (iso: string): string => aggiungiGiorni(iso, 1 - giornoDellaSettimana(iso));

/** Il primo giorno del mese `mese` (da 0) dell'anno, anche fuori da 0..11: -1 è dicembre dell'anno prima. */
export const primoDelMese = (anno: number, mese: number): string => giornoDaNumero(Date.UTC(anno, mese, 1) / MS_GIORNO);

/** L'ultimo giorno del mese `mese` (da 0) dell'anno, anche fuori da 0..11. */
export const ultimoDelMese = (anno: number, mese: number): string => giornoDaNumero(Date.UTC(anno, mese + 1, 0) / MS_GIORNO);

/* ---------- Asse ---------- */

/** La settimana ISO 8601 di un giorno: comincia il lunedì, la prima è quella col primo giovedì dell'anno. */
export function settimanaIso(iso: string): { anno: number; numero: number } {
  const giovedi = aggiungiGiorni(iso, 4 - giornoDellaSettimana(iso));
  const anno = Number(giovedi.slice(0, 4));
  return { anno, numero: Math.floor(giorniFra(`${anno}-01-01`, giovedi) / 7) + 1 };
}

/** Un tratto dell'asse (una settimana o un mese) tagliato sul periodo. */
export interface TrattoAsse {
  dal: string;
  al: string;
  etichetta: string;
  /** Etichetta corta, quando la lunga non ci sta. */
  breve: string;
}

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

const taglia = (dal: string, al: string, periodo: PeriodoCalendario) => ({
  dal: dal < periodo.dal ? periodo.dal : dal,
  al: al > periodo.al ? periodo.al : al,
});

/** Le settimane ISO del periodo, la prima e l'ultima tagliate sul periodo. */
export function settimaneDelPeriodo(periodo: PeriodoCalendario): Array<TrattoAsse & { numero: number }> {
  const settimane: Array<TrattoAsse & { numero: number }> = [];
  for (let lunedi = lunediDi(periodo.dal); lunedi <= periodo.al; lunedi = aggiungiGiorni(lunedi, 7)) {
    const { numero } = settimanaIso(lunedi);
    const tratto = taglia(lunedi, aggiungiGiorni(lunedi, 6), periodo);
    const [, meseDal, giornoDal] = tratto.dal.split('-').map(Number);
    const [, meseAl, giornoAl] = tratto.al.split('-').map(Number);
    const giorni = meseDal === meseAl ? `${giornoDal}-${giornoAl} ${MESI_BREVI[meseAl - 1]}` : `${giornoDal} ${MESI_BREVI[meseDal - 1]} - ${giornoAl} ${MESI_BREVI[meseAl - 1]}`;
    settimane.push({ ...tratto, numero, etichetta: `S${numero} ${giorni}`, breve: `S${numero}` });
  }
  return settimane;
}

/** I mesi del periodo, il primo e l'ultimo tagliati sul periodo. */
export function mesiDelPeriodo(periodo: PeriodoCalendario): TrattoAsse[] {
  const mesi: TrattoAsse[] = [];
  let [anno, mese] = periodo.dal.split('-').map(Number);
  for (;;) {
    const primo = giornoDaNumero(Date.UTC(anno, mese - 1, 1) / MS_GIORNO);
    if (primo > periodo.al) break;
    mesi.push({ ...taglia(primo, ultimoDelMese(anno, mese - 1), periodo), etichetta: `${MESI[mese - 1]} ${anno}`, breve: MESI_BREVI[mese - 1] });
    mese += 1;
    if (mese > 12) {
      mese = 1;
      anno += 1;
    }
  }
  return mesi;
}

/** Un giorno scritto per le persone: "1 mar 2027". */
export const giornoBreve = (iso: string): string => {
  const [anno, mese, giorno] = iso.split('-').map(Number);
  return `${giorno} ${MESI_BREVI[mese - 1]} ${anno}`;
};

/** Due giorni scritti per le persone, senza ripetere l'anno quando è lo stesso: "1 mar - 14 mar 2027". */
export const periodoBreve = (dal: string, al: string): string => {
  if (dal === al) return giornoBreve(dal);
  const [annoDal, meseDal, giornoDal] = dal.split('-').map(Number);
  const inizio = annoDal === Number(al.slice(0, 4)) ? `${giornoDal} ${MESI_BREVI[meseDal - 1]}` : giornoBreve(dal);
  return `${inizio} - ${giornoBreve(al)}`;
};
