import type { TipoMateriale } from '../pianificazione/filtri';

/**
 * Calendario promo (spec calendario-volantini): le promozioni non eliminate della GDO nel tempo, una
 * riga per promozione con la barra della sua validita', anche quelle che non hanno ancora volantini
 * pubblicati, senza il loro stato. Le regole stanno qui, uguali per il server e per i test; i giorni
 * sono date AAAA-MM-GG del calendario italiano, estremi compresi.
 */

/** Pagina del calendario. */
export const PERCORSO_CALENDARIO_PROMO = '/calendario-promo';

/** API del calendario, relativa all'indirizzo delle API (PERCORSO_CONSULTAZIONE). */
export const PERCORSO_API_CALENDARIO_PROMO = '/consultazione/calendario';

/** Il periodo piu' lungo che il calendario mostra: un anno, anche bisestile. */
export const GIORNI_MASSIMI_CALENDARIO = 366;

/** Un periodo di giorni, primo e ultimo compresi. */
export interface PeriodoCalendario {
  dal: string;
  al: string;
}

/** Un kit pubblicato della promozione: si vede aprendo la riga, e da' i valori ai filtri. */
export interface KitCalendario {
  id: string;
  tipo: TipoMateriale;
  /** Nome leggibile: formato, insegna e area (lib/produzione/nomeKit.ts), o il titolo del kit. */
  nome: string;
  canale: { id: string; nome: string };
  area: { id: string; nome: string };
}

/** Una promozione del calendario: una riga, con la barra dal primo all'ultimo giorno di validita'. */
export interface PromoCalendario {
  id: string;
  nome: string;
  dal: string;
  al: string;
  idGdo: string;
  /** Il nome della GDO, solo quando il calendario mostra promozioni di piu' GDO (Superadmin senza GDO). */
  nomeGdo: string | null;
  /** Kit volantino pubblicati (non manuali): con almeno uno la promozione ha il dettaglio di consultazione. */
  volantiniPubblicati: number;
  /** Kit volantino e POP pubblicati e non manuali, per nome. */
  kit: KitCalendario[];
}

/** Risposta di GET /api/consultazione/calendario. */
export interface CalendarioPromoConsultazione extends PeriodoCalendario {
  promozioni: PromoCalendario[];
}

/** Una promozione come la legge il server, prima delle regole del calendario. */
export interface PromoLetta {
  id: string;
  nome: string;
  dal: string | null;
  al: string | null;
  idGdo: string;
  nomeGdo: string | null;
  volantiniPubblicati: number;
  kit: KitCalendario[];
}

/* ---------- Giorni ---------- */

const MS_GIORNO = 86_400_000;
const GIORNO_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Il giorno come numero (giorni dal 1970): solo per un giorno gia' verificato. */
const numeroGiorno = (iso: string): number => {
  const [anno, mese, giorno] = iso.split('-').map(Number);
  return Date.UTC(anno, mese - 1, giorno) / MS_GIORNO;
};

const giornoIso = (numero: number): string => new Date(numero * MS_GIORNO).toISOString().slice(0, 10);

/** Un giorno del calendario scritto AAAA-MM-GG che esiste davvero (niente 31 aprile). */
export const isGiornoIso = (valore: unknown): valore is string =>
  typeof valore === 'string' && GIORNO_ISO.test(valore) && giornoIso(numeroGiorno(valore)) === valore;

/** Giorni dal primo all'ultimo, compresi. */
export const giorniDelPeriodo = ({ dal, al }: PeriodoCalendario): number => numeroGiorno(al) - numeroGiorno(dal) + 1;

/** Il motivo per cui il periodo non si puo' mostrare, o null se va bene. */
export function problemaPeriodoCalendario(dal: unknown, al: unknown): string | null {
  if (!isGiornoIso(dal) || !isGiornoIso(al)) return 'Indica il periodo con due date valide (AAAA-MM-GG).';
  if (dal > al) return 'La data di inizio viene dopo la data di fine.';
  if (giorniDelPeriodo({ dal, al }) > GIORNI_MASSIMI_CALENDARIO) return 'Il periodo può essere al massimo di un anno.';
  return null;
}

const ultimoDelMese = (anno: number, mese: number): number => new Date(Date.UTC(anno, mese + 1, 0)).getUTCDate();

/** Il giorno spostato di `mesi` mesi; se quel mese e' piu' corto, il suo ultimo giorno. */
const spostaDiMesi = (iso: string, mesi: number, ultimo = false): string => {
  const [anno, mese, giorno] = iso.split('-').map(Number);
  const destinazione = new Date(Date.UTC(anno, mese - 1 + mesi, 1));
  const a = destinazione.getUTCFullYear();
  const m = destinazione.getUTCMonth();
  const fine = ultimoDelMese(a, m);
  return giornoIso(Date.UTC(a, m, ultimo ? fine : Math.min(giorno, fine)) / MS_GIORNO);
};

/** Il periodo con cui si apre il calendario: dal primo giorno del mese scorso all'ultimo del mese prossimo. */
export const periodoInizialeCalendario = (oggi: string): PeriodoCalendario => {
  const primo = `${oggi.slice(0, 8)}01`;
  return { dal: spostaDiMesi(primo, -1), al: spostaDiMesi(primo, 1, true) };
};

const eUltimoDelMese = (iso: string): boolean => spostaDiMesi(iso, 0, true) === iso;

/**
 * Il periodo spostato di `mesi` mesi in avanti (o indietro, se negativo). Un periodo a mesi interi
 * resta a mesi interi (febbraio-aprile diventa marzo-maggio); negli altri ogni giorno si sposta di
 * `mesi` mesi, restando dentro il mese.
 */
export const spostaPeriodoCalendario = (periodo: PeriodoCalendario, mesi: number): PeriodoCalendario => {
  const aMesiInteri = periodo.dal.endsWith('-01') && eUltimoDelMese(periodo.al);
  return {
    dal: spostaDiMesi(periodo.dal, mesi),
    al: spostaDiMesi(periodo.al, mesi, aMesiInteri),
  };
};

/* ---------- Promozioni ---------- */

const confronta = (a: string, b: string): number => a.localeCompare(b, 'it', { sensitivity: 'base' });

/**
 * Le promozioni del calendario: solo quelle con le due date di validita' che toccano il periodo,
 * dal primo giorno di validita' e poi per nome. Il nome della GDO resta solo se le promozioni sono
 * di piu' GDO.
 */
export function calendarioPromo(periodo: PeriodoCalendario, lette: readonly PromoLetta[]): CalendarioPromoConsultazione {
  const valide = lette.flatMap(p => {
    if (!isGiornoIso(p.dal) || !isGiornoIso(p.al)) return [];
    // Una validita' scritta al contrario vale un giorno solo
    const al = p.al < p.dal ? p.dal : p.al;
    return p.dal <= periodo.al && al >= periodo.dal ? [{ ...p, dal: p.dal, al }] : [];
  });
  const piuGdo = new Set(valide.map(p => p.idGdo)).size > 1;
  const promozioni = valide
    .map(p => ({
      id: p.id,
      nome: p.nome,
      dal: p.dal,
      al: p.al,
      idGdo: p.idGdo,
      nomeGdo: piuGdo ? p.nomeGdo ?? p.idGdo : null,
      volantiniPubblicati: p.volantiniPubblicati,
      kit: [...p.kit].sort((a, b) => confronta(a.nome, b.nome) || a.id.localeCompare(b.id)),
    }))
    .sort((a, b) => a.dal.localeCompare(b.dal) || confronta(a.nome, b.nome) || a.id.localeCompare(b.id));
  return { dal: periodo.dal, al: periodo.al, promozioni };
}
