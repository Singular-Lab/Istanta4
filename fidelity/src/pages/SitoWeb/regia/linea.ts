import { giorniFra, giornoDaNumero, numeroGiorno } from "../../../../lib/pianificazione/lineaDelTempo";
import type { PromoInRegia } from "../../../../lib/sitoWeb/regia/tipi";

/* La linea del tempo della regia: dove sta ogni volantino e che cosa si apre in un giorno. */

export interface VolantinoInLinea {
  promo: PromoInRegia;
  /** Giorni dall'inizio della linea. */
  inizio: number;
  giorni: number;
  /** Due volantini negli stessi giorni (due formati) stanno uno sotto l'altro. */
  corsia: number;
}

export interface RigaInsegna {
  insegna: PromoInRegia["insegna"];
  corsie: number;
  volantini: VolantinoInLinea[];
}

export interface LineaPromo {
  dal: string;
  al: string;
  giorni: number;
  righe: RigaInsegna[];
}

/** Un po' di spazio ai lati: la testina può stare anche prima e dopo le promozioni. */
const MARGINE_GIORNI = 3;

const perInizio = (a: PromoInRegia, b: PromoInRegia) => a.dal.localeCompare(b.dal) || a.al.localeCompare(b.al) || a.idKit.localeCompare(b.idKit);

/** Una riga per insegna, nell'ordine alfabetico; `oggi` sta sempre dentro la linea. */
export function lineaDi(elenco: readonly PromoInRegia[], oggi: string): LineaPromo {
  const giorni = [oggi, ...elenco.flatMap(({ dal, al }) => [dal, al])].map(numeroGiorno);
  const primo = Math.min(...giorni) - MARGINE_GIORNI;
  const ultimo = Math.max(...giorni) + MARGINE_GIORNI;

  const insegne = new Map(elenco.map(({ insegna }) => [insegna.id, insegna]));
  const righe = [...insegne.values()]
    .sort((a, b) => a.nome.localeCompare(b.nome, "it"))
    .map((insegna): RigaInsegna => {
      const fine: number[] = [];
      const volantini = elenco
        .filter(promo => promo.insegna.id === insegna.id)
        .sort(perInizio)
        .map(promo => {
          const inizio = numeroGiorno(promo.dal);
          const libera = fine.findIndex(giorno => giorno < inizio);
          const corsia = libera === -1 ? fine.length : libera;
          fine[corsia] = numeroGiorno(promo.al);
          return { promo, inizio: inizio - primo, giorni: giorniFra(promo.dal, promo.al) + 1, corsia };
        });
      return { insegna, corsie: fine.length, volantini };
    });

  return { dal: giornoDaNumero(primo), al: giornoDaNumero(ultimo), giorni: ultimo - primo + 1, righe };
}

const valeIl = ({ dal, al }: PromoInRegia, giorno: string): boolean => dal <= giorno && giorno <= al;

/** Il volantino di quel giorno: resta quello aperto se vale ancora, altrimenti un altro della stessa insegna. */
export function volantinoDel(elenco: readonly PromoInRegia[], giorno: string, aperto: PromoInRegia): PromoInRegia | null {
  if (valeIl(aperto, giorno)) return aperto;
  const delGiorno = elenco.filter(promo => promo.insegna.id === aperto.insegna.id && valeIl(promo, giorno)).sort(perInizio);
  return delGiorno.find(({ formato }) => formato === aperto.formato) ?? delGiorno[0] ?? null;
}

/** Senza una scelta si apre il volantino di oggi; altrimenti il prossimo, o l'ultimo finito. Senza PDF non si apre: solo se non ce n'è altri. */
export function daAprire(elenco: readonly PromoInRegia[], oggi: string): PromoInRegia | null {
  const conPdf = elenco.filter(({ copertina }) => copertina !== null);
  const ordinati = [...(conPdf.length > 0 ? conPdf : elenco)].sort(perInizio);
  return ordinati.find(promo => valeIl(promo, oggi)) ?? ordinati.find(({ dal }) => dal > oggi) ?? ordinati[ordinati.length - 1] ?? null;
}

/** Un kit qualsiasi delle sue aree apre la stessa promozione. */
export const promoDelKit = (elenco: readonly PromoInRegia[], idKit: string | null): PromoInRegia | null =>
  elenco.find(promo => promo.idKit === idKit || promo.aree.some(area => area.idKit === idKit)) ?? null;

/** Il giorno in cui si guarda un volantino appena aperto: oggi, o il suo primo giorno se oggi non vale. */
export const giornoDiPartenza = (promo: PromoInRegia, oggi: string): string => (valeIl(promo, oggi) ? oggi : promo.dal);

const chiaveDi = ({ insegna, promo, formato, dal }: PromoInRegia): string => [insegna.id, promo, formato, dal].join("|");

/**
 * Lo stesso volantino in due letture dell'elenco: basta un kit in comune, perché il formato si scrive solo quando la
 * promozione ne ha più d'uno; o lo stesso nome, se i kit sono stati rifatti.
 */
export const isStessoVolantino = (a: PromoInRegia, b: PromoInRegia): boolean =>
  a.aree.some(({ idKit }) => b.aree.some(area => area.idKit === idKit)) || chiaveDi(a) === chiaveDi(b);

/**
 * Il volantino di un indirizzo (`cercato` è un suo kit). Se non c'è resta quello aperto, com'è adesso nell'elenco o
 * com'era: un kit pubblicato o ritirato intanto non deve chiudere quello che qualcuno sta modificando.
 */
export function volantinoDaMostrare(elenco: readonly PromoInRegia[], cercato: string | null, aperto: PromoInRegia | null, oggi: string): PromoInRegia | null {
  const trovato = promoDelKit(elenco, cercato);
  if (trovato || !aperto) return trovato ?? daAprire(elenco, oggi);
  return elenco.find(promo => isStessoVolantino(promo, aperto)) ?? aperto;
}

/** Passando a un'altra promozione si resta nell'area che si stava guardando, se c'è anche lì. */
export const kitDellArea = (promo: PromoInRegia, idArea: string | undefined): string =>
  promo.aree.find(({ area }) => area.id === idArea)?.idKit ?? promo.idKit;
