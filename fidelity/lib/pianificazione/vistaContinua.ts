import { GIORNI_MASSIMI_CALENDARIO, isGiornoIso, type PeriodoCalendario } from '../consultazione/calendarioPromo';
import { giornoDaNumero, numeroGiorno, ultimoDelMese } from './lineaDelTempo';

/*
 * La linea del tempo continua di Calendario promo e Pianificazione promo (spec calendario-volantini,
 * "Periodo, riepilogo e filtri"): la rotella scorre le righe, Shift e rotella (o lo scorrimento
 * orizzontale) e il trascinamento dello sfondo scorrono nel tempo, Ctrl e rotella, il pinch o due dita
 * ingrandiscono tenendo fermo il giorno sotto il puntatore; Settimane, Mesi e Trimestri sono livelli
 * di zoom pronti e il navigatore mostra l'anno. Mai più di un anno visibile; si caricano gli anni interi
 * toccati dal visibile, così le righe restano ferme finché il visibile tocca gli stessi anni.
 *
 * L'inquadratura è il giorno al bordo sinistro (con la frazione: si scorre di pixel, non di giorni) e
 * la larghezza in pixel di un giorno. Le x sono pixel dal bordo sinistro della traccia dei giorni.
 */

export type LivelloZoom = 'settimane' | 'mesi' | 'trimestri';

export const LIVELLI_ZOOM: ReadonlyArray<{ valore: LivelloZoom; etichetta: string; pixelGiorno: number }> = [
  { valore: 'settimane', etichetta: 'Settimane', pixelGiorno: 26 },
  { valore: 'mesi', etichetta: 'Mesi', pixelGiorno: 9 },
  { valore: 'trimestri', etichetta: 'Trimestri', pixelGiorno: 4 },
];

/** Si apre alla scala Mesi. */
export const ZOOM_INIZIALE = 9;
export const ZOOM_MASSIMO = 44;
const ZOOM_MINIMO = 3;

/** All'apertura e con Oggi, oggi cade a un quinto della larghezza: poche settimane passate, i mesi che vengono. */
const QUOTA_PRIMA_DI_OGGI = 0.2;

/** Da questa larghezza di un giorno l'asse scrive i giorni uno per uno. */
export const ZOOM_CON_GIORNI = 18;

export interface Inquadratura {
  /** Il giorno al bordo sinistro, come numero di giorni dal 1970, con la frazione. */
  inizio: number;
  /** Larghezza di un giorno in pixel. */
  pixelGiorno: number;
}

const isLivelloZoom = (valore: unknown): valore is LivelloZoom => valore === 'settimane' || valore === 'mesi' || valore === 'trimestri';

/** Lo zoom più piccolo per la larghezza: un giorno non è mai così stretto da mostrare più di un anno. */
export const zoomMinimo = (larghezza: number): number => Math.max(ZOOM_MINIMO, larghezza / (GIORNI_MASSIMI_CALENDARIO - 1));

export const limitaZoom = (pixelGiorno: number, larghezza: number): number =>
  Math.min(ZOOM_MASSIMO, Math.max(zoomMinimo(larghezza), pixelGiorno));

/** L'inquadratura con il giorno (oggi, all'apertura) a un quinto della larghezza. */
export function inquadraturaSu(giorno: string, larghezza: number, pixelGiorno: number = ZOOM_INIZIALE): Inquadratura {
  const px = limitaZoom(pixelGiorno, larghezza);
  return { inizio: numeroGiorno(giorno) - (larghezza * QUOTA_PRIMA_DI_OGGI) / px, pixelGiorno: px };
}

/** Scorre di `pixel` verso destra (negativi verso sinistra). */
export const scorri = (inquadratura: Inquadratura, pixel: number): Inquadratura => ({
  ...inquadratura,
  inizio: inquadratura.inizio + pixel / inquadratura.pixelGiorno,
});

/** Cambia la larghezza di un giorno tenendo fermo il giorno alla x indicata. */
export function zoomAttorno(inquadratura: Inquadratura, pixelGiorno: number, x: number, larghezza: number): Inquadratura {
  const px = limitaZoom(pixelGiorno, larghezza);
  return { inizio: inquadratura.inizio + x / inquadratura.pixelGiorno - x / px, pixelGiorno: px };
}

/** La nuova larghezza di un giorno per un giro di rotella con Ctrl (o un pinch): `delta` in pixel, positivo riduce. */
export const zoomDallaRotella = (pixelGiorno: number, delta: number): number => pixelGiorno * Math.exp(-delta * 0.0025);

/** I pixel di un giro di rotella, qualunque sia l'unità in cui il browser lo misura (pixel, righe, pagine). */
export const pixelDellaRotella = (delta: number, modo: number, larghezza: number): number =>
  delta * (modo === 1 ? 16 : modo === 2 ? larghezza : 1);

/** La x dell'inizio di un giorno. */
export const xDelGiorno = (inquadratura: Inquadratura, giorno: string): number => (numeroGiorno(giorno) - inquadratura.inizio) * inquadratura.pixelGiorno;

/** Il giorno sotto la x. */
export const giornoAllaX = (inquadratura: Inquadratura, x: number): string => giornoDaNumero(Math.floor(inquadratura.inizio + x / inquadratura.pixelGiorno));

/** I giorni almeno in parte visibili. */
export function periodoVisibile(inquadratura: Inquadratura, larghezza: number): PeriodoCalendario {
  const primo = Math.floor(inquadratura.inizio);
  const ultimo = Math.max(primo, Math.ceil(inquadratura.inizio + larghezza / inquadratura.pixelGiorno) - 1);
  return { dal: giornoDaNumero(primo), al: giornoDaNumero(ultimo) };
}

/** Il livello pronto a cui corrisponde lo zoom, se corrisponde a uno. */
export const livelloDelZoom = (pixelGiorno: number): LivelloZoom | null =>
  LIVELLI_ZOOM.find(livello => Math.abs(livello.pixelGiorno - pixelGiorno) < 0.05)?.valore ?? null;

/** L'anno del giorno al centro del visibile: quello del navigatore. */
export const annoAlCentro = (visibile: PeriodoCalendario): number =>
  Number(giornoDaNumero(Math.floor((numeroGiorno(visibile.dal) + numeroGiorno(visibile.al)) / 2)).slice(0, 4));

/** Gli anni interi dal primo all'ultimo, uno per periodo. */
export function anniTra(primo: number, ultimo: number): PeriodoCalendario[] {
  const anni: PeriodoCalendario[] = [];
  for (let anno = primo; anno <= ultimo; anno += 1) anni.push({ dal: `${anno}-01-01`, al: `${anno}-12-31` });
  return anni;
}

/**
 * Gli anni da chiedere al server: quelli toccati dal visibile, uno o due (il visibile non supera un
 * anno), gli stessi che scrive il navigatore. Si chiedono uno per uno, ciascuno entro il limite di un
 * anno; le righe non cambiano finché il visibile tocca gli stessi anni.
 */
export const anniDelVisibile = (visibile: PeriodoCalendario): PeriodoCalendario[] =>
  anniTra(Number(visibile.dal.slice(0, 4)), Number(visibile.al.slice(0, 4)));

/** Il periodo che va dal primo all'ultimo giorno dei periodi (le fasi e i punti di una riga); null senza periodi. */
export function estremiDi(periodi: ReadonlyArray<PeriodoCalendario>): PeriodoCalendario | null {
  if (periodi.length === 0) return null;
  return periodi.reduce((estremi, periodo) => ({
    dal: periodo.dal < estremi.dal ? periodo.dal : estremi.dal,
    al: periodo.al > estremi.al ? periodo.al : estremi.al,
  }));
}

/** Il periodo tocca almeno un giorno dell'altro. */
export const tocca = (periodo: PeriodoCalendario, altro: PeriodoCalendario): boolean => periodo.dal <= altro.al && periodo.al >= altro.dal;

/** L'indice della prima riga con un giorno nel visibile (dai suoi estremi); -1 se nessuna. */
export const primaRigaInVista = (estremi: ReadonlyArray<PeriodoCalendario | null>, visibile: PeriodoCalendario): number =>
  estremi.findIndex(periodo => periodo !== null && tocca(periodo, visibile));

/**
 * L'inquadratura che porta in vista una barra fuori dal visibile, alla stessa scala: al centro se ci
 * sta, altrimenti con in vista il lato chiesto (la fine a quattro quinti della larghezza, l'inizio a
 * un quinto, come oggi all'apertura).
 */
export function inquadraturaPerVedere(periodo: PeriodoCalendario, lato: 'inizio' | 'fine', larghezza: number, pixelGiorno: number): Inquadratura {
  const px = limitaZoom(pixelGiorno, larghezza);
  const primo = numeroGiorno(periodo.dal);
  const dopoUltimo = numeroGiorno(periodo.al) + 1;
  if ((dopoUltimo - primo) * px <= larghezza * (1 - 2 * QUOTA_PRIMA_DI_OGGI)) return { inizio: (primo + dopoUltimo) / 2 - larghezza / 2 / px, pixelGiorno: px };
  if (lato === 'fine') return { inizio: dopoUltimo - (larghezza * (1 - QUOTA_PRIMA_DI_OGGI)) / px, pixelGiorno: px };
  return inquadraturaSu(periodo.dal, larghezza, px);
}

/* ---------- Indirizzo della pagina ---------- */

/** Posizione e zoom scritti nell'indirizzo; null quando mancano o non vanno bene. */
export interface InquadraturaScritta {
  inizio: string | null;
  pixelGiorno: number | null;
}

/**
 * Posizione e zoom dall'indirizzo: `inizio` (il primo giorno visibile) e `zoom` (pixel per giorno).
 * Gli indirizzi di prima, con `dal` e `vista`, si leggono ancora: il periodo diventa l'inizio, la
 * vista il suo livello di zoom.
 */
export function inquadraturaDaParametri(parametri: URLSearchParams): InquadraturaScritta {
  const inizio = [parametri.get('inizio'), parametri.get('dal')].find(isGiornoIso) ?? null;
  const zoom = Number(parametri.get('zoom'));
  const vista = parametri.get('vista');
  const pixelGiorno =
    parametri.has('zoom') && Number.isFinite(zoom) && zoom > 0
      ? Math.min(ZOOM_MASSIMO, Math.max(ZOOM_MINIMO, zoom))
      : isLivelloZoom(vista)
        ? LIVELLI_ZOOM.find(livello => livello.valore === vista)!.pixelGiorno
        : null;
  return { inizio, pixelGiorno };
}

/** I parametri da scrivere per un'inquadratura; quelli di prima si tolgono, lo zoom iniziale non si scrive. */
export function parametriDaInquadratura(inquadratura: Inquadratura): Record<string, string | null> {
  const zoom = Math.round(inquadratura.pixelGiorno * 10) / 10;
  return {
    inizio: giornoDaNumero(Math.floor(inquadratura.inizio)),
    zoom: zoom === ZOOM_INIZIALE ? null : String(zoom),
    dal: null,
    al: null,
    vista: null,
  };
}

/** L'inquadratura scritta, o quella d'apertura su oggi, adattata alla larghezza. */
export function inquadraturaIniziale(scritta: InquadraturaScritta, oggi: string, larghezza: number): Inquadratura {
  const pixelGiorno = limitaZoom(scritta.pixelGiorno ?? ZOOM_INIZIALE, larghezza);
  if (scritta.inizio) return { inizio: numeroGiorno(scritta.inizio), pixelGiorno };
  return inquadraturaSu(oggi, larghezza, pixelGiorno);
}

/* ---------- Movimenti ---------- */

/** La curva dei movimenti animati: parte veloce e rallenta all'arrivo (t da 0 a 1). */
export const alleggerisci = (t: number): number => 1 - (1 - Math.min(Math.max(t, 0), 1)) ** 3;

/**
 * Il passo `t` (da 0 a 1) di un movimento animato da un'inquadratura a un'altra: il giorno al centro
 * scorre in linea retta e lo zoom in proporzione, così ingrandire sembra uniforme.
 */
export function interpolaInquadratura(da: Inquadratura, a: Inquadratura, t: number, larghezza: number): Inquadratura {
  if (t >= 1) return a;
  if (t <= 0) return da;
  const meta = larghezza / 2;
  const centroDa = da.inizio + meta / da.pixelGiorno;
  const centroA = a.inizio + meta / a.pixelGiorno;
  const pixelGiorno = Math.exp(Math.log(da.pixelGiorno) + (Math.log(a.pixelGiorno) - Math.log(da.pixelGiorno)) * t);
  const centro = centroDa + (centroA - centroDa) * t;
  return { inizio: centro - meta / pixelGiorno, pixelGiorno };
}

/** Il giorno al centro della traccia, alla scala data. */
export function centrataSu(giorno: string, larghezza: number, pixelGiorno: number): Inquadratura {
  const px = limitaZoom(pixelGiorno, larghezza);
  return { inizio: numeroGiorno(giorno) + 0.5 - larghezza / 2 / px, pixelGiorno: px };
}

/** Un campione della posizione del puntatore, per la velocità del lancio. */
export interface CampioneMovimento {
  /** Millisecondi. */
  t: number;
  x: number;
  y: number;
}

/** Solo gli ultimi istanti contano per la velocità del lancio. */
const FINESTRA_VELOCITA_MS = 100;

/** La velocità (pixel al millisecondo) del puntatore negli ultimi istanti prima del rilascio. */
export function velocitaDaCampioni(campioni: readonly CampioneMovimento[]): { x: number; y: number } {
  const ultimo = campioni.at(-1);
  if (!ultimo) return { x: 0, y: 0 };
  const primo = campioni.find(campione => ultimo.t - campione.t <= FINESTRA_VELOCITA_MS) ?? ultimo;
  const durata = ultimo.t - primo.t;
  if (durata <= 0) return { x: 0, y: 0 };
  return { x: (ultimo.x - primo.x) / durata, y: (ultimo.y - primo.y) / durata };
}

/** Sotto questa velocità (pixel al millisecondo) il lancio non parte o si ferma. */
export const VELOCITA_MINIMA_INERZIA = 0.05;
/** Quanto dura il rallentamento: la velocità si riduce di e in questo tempo. */
const COSTANTE_INERZIA_MS = 325;

/** Lo spostamento in `dt` millisecondi di un lancio che rallenta, e la velocità che gli resta. */
export function decadimentoInerzia(velocita: number, dt: number): { spostamento: number; velocita: number } {
  const resto = Math.exp(-dt / COSTANTE_INERZIA_MS);
  return { spostamento: velocita * COSTANTE_INERZIA_MS * (1 - resto), velocita: velocita * resto };
}

/** La fascia ai bordi della traccia dove, trascinando una data, la linea del tempo scorre da sola. */
export const FASCIA_BORDO = 48;
/** La velocità massima dello scorrimento ai bordi, in pixel al millisecondo. */
const VELOCITA_BORDO_MASSIMA = 0.8;

/** Quanto scorrere da sé (pixel al millisecondo, negativo verso sinistra) col puntatore alla x mentre si trascina una data. */
export function velocitaBordo(x: number, larghezza: number): number {
  if (larghezza <= FASCIA_BORDO * 2) return 0;
  if (x < FASCIA_BORDO) return -VELOCITA_BORDO_MASSIMA * Math.min(1, (FASCIA_BORDO - x) / FASCIA_BORDO);
  if (x > larghezza - FASCIA_BORDO) return VELOCITA_BORDO_MASSIMA * Math.min(1, (x - (larghezza - FASCIA_BORDO)) / FASCIA_BORDO);
  return 0;
}

/**
 * Di quanti giorni si è spostato il puntatore da quando ha preso una data: conta il giorno sotto il
 * puntatore, così anche lo scorrimento da sé ai bordi sposta la data.
 */
export const giorniTrascinati = (iniziale: Inquadratura, xIniziale: number, attuale: Inquadratura, x: number): number =>
  // + 0 toglie lo zero negativo di Math.round(-0.4)
  Math.round(attuale.inizio + x / attuale.pixelGiorno - (iniziale.inizio + xIniziale / iniziale.pixelGiorno)) + 0;

/**
 * Lo zoom con due dita: la distanza fra le dita fa la scala e il giorno che era sotto il punto medio
 * resta sotto il punto medio, anche quando le dita si spostano insieme.
 */
export function zoomConDueDita(iniziale: Inquadratura, larghezza: number, medioIniziale: number, distanzaIniziale: number, medio: number, distanza: number): Inquadratura {
  const scala = distanzaIniziale > 0 ? distanza / distanzaIniziale : 1;
  const pixelGiorno = limitaZoom(iniziale.pixelGiorno * scala, larghezza);
  const giornoSottoIlMedio = iniziale.inizio + medioIniziale / iniziale.pixelGiorno;
  return { inizio: giornoSottoIlMedio - medio / pixelGiorno, pixelGiorno };
}

/* ---------- Navigatore dell'anno ---------- */

/**
 * Il periodo del navigatore: l'anno del giorno al centro del visibile, allargato al visibile quando
 * questo esce dall'anno (a cavallo di Capodanno).
 */
export function periodoDelNavigatore(visibile: PeriodoCalendario): PeriodoCalendario {
  const anno = annoAlCentro(visibile);
  const dal = `${anno}-01-01`;
  const al = `${anno}-12-31`;
  return { dal: visibile.dal < dal ? visibile.dal : dal, al: visibile.al > al ? visibile.al : al };
}

/**
 * Sposta un bordo del visibile di `giorni` tenendo fermo l'altro: è lo zoom dai bordi del riquadro
 * del navigatore. Lo zoom resta nei limiti, e allora si ferma anche il bordo.
 */
export function spostaBordo(inquadratura: Inquadratura, larghezza: number, bordo: 'inizio' | 'fine', giorni: number): Inquadratura {
  const inizio = inquadratura.inizio;
  const fine = inizio + larghezza / inquadratura.pixelGiorno;
  if (bordo === 'inizio') {
    const pixelGiorno = limitaZoom(larghezza / Math.max(fine - (inizio + giorni), 1e-6), larghezza);
    return { inizio: fine - larghezza / pixelGiorno, pixelGiorno };
  }
  const pixelGiorno = limitaZoom(larghezza / Math.max(fine + giorni - inizio, 1e-6), larghezza);
  return { inizio, pixelGiorno };
}

/** Lo stesso giorno di un altro anno (il 29 febbraio diventa il 28 negli anni che non lo hanno). */
export function stessoGiornoAltroAnno(giorno: string, anni: number): string {
  const anno = Number(giorno.slice(0, 4)) + anni;
  const mese = Number(giorno.slice(5, 7));
  const ultimo = ultimoDelMese(anno, mese - 1);
  const numero = Math.min(Number(giorno.slice(8, 10)), Number(ultimo.slice(8, 10)));
  return `${anno}-${giorno.slice(5, 7)}-${String(numero).padStart(2, '0')}`;
}
