import type { FormaCapitolo, MeccanicaRegola, OrdineOfferte, PosizioneBlocco, TipoBlocco, VoceRegia } from "../../../../lib/sitoWeb/regia/tipi";
import type { FormaPagina } from "../../../../lib/sitoWeb/veste/tipi";

/* Le parole della regia per chi non è un tecnico. */

export const SPIEGA_FORMA_PAGINA: Readonly<Record<FormaPagina, string>> = {
  coppia: "Due prodotti affiancati: per 1+1, 2x1 e secondo pezzo.",
  percentuale: "Lo sconto davanti a tutto: per le promozioni in percentuale.",
  sottocosto: "Prezzi grandi in evidenza: per i giorni del sottocosto.",
  grande: "Il prezzo grande accanto al prodotto: per i prezzi bassi.",
  festa: "I prodotti insieme al centro: per Natale, Pasqua e le altre feste.",
};

export const SPIEGA_FORMA_CAPITOLO: Readonly<Record<FormaCapitolo, string>> = {
  protagonista: "Le offerte più importanti della promozione.",
  reparto: "Tre offerte alte e le altre in griglia.",
  tavola: "Una griglia con alcune schede più larghe.",
  vetrina: "Poche offerte grandi.",
  scena: "Le offerte senza riquadro, sul colore della sezione.",
  racconto: "Un testo tuo accanto alle offerte.",
  cedola: "Un testo tuo in evidenza sopra le offerte.",
};

export const ICONA_BLOCCO: Readonly<Record<TipoBlocco, string>> = {
  offerte: "Tags",
  testo: "Type",
  immagine: "Image",
  buono: "Ticket",
  "punti-vendita": "MapPin",
  sfogliabile: "BookOpen",
};

export const SPIEGA_BLOCCO: Readonly<Record<TipoBlocco, string>> = {
  offerte: "Per esempio le offerte con la carta, o quelle sotto i 2 euro.",
  testo: "Un avviso o un invito.",
  immagine: "Un'iniziativa, anche con un collegamento.",
  buono: "Un buono sconto o un'iniziativa, non il prezzo di un prodotto.",
  "punti-vendita": "L'elenco dei punti vendita, per scegliere il proprio.",
  sfogliabile: "Le pagine del volantino, una dopo l'altra.",
};

export const ETICHETTA_ORDINE: Readonly<Record<OrdineOfferte, string>> = {
  volantino: "Come nel volantino",
  sconto: "Dallo sconto più alto",
  prezzo: "Dal prezzo più basso",
};

export const ETICHETTA_POSIZIONE: Readonly<Record<PosizioneBlocco, string>> = {
  inizio: "All'inizio",
  meta: "A metà",
  fine: "In fondo",
};

/** Perché oggi una sezione non è nella pagina; per un blocco di offerte "vuoto" dipende dalla regola. */
export const PERCHE_NON_SI_VEDE: Readonly<Record<NonNullable<VoceRegia["nonSiVede"]>, string>> = {
  nascosto: "Nascosta",
  visibilita: "Non si vede qui, in questo giorno",
  vuoto: "Nessuna offerta in questo giorno",
  "da-decidere": "Da controllare",
};

const GIORNO_ESTESO = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** "giovedì 14 gennaio". */
export const giornoEsteso = (iso: string): string => GIORNO_ESTESO.format(new Date(`${iso}T00:00:00Z`));

const GIORNO_CORTO = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", timeZone: "UTC" });
const giornoCorto = (iso: string): string => GIORNO_CORTO.format(new Date(`${iso}T00:00:00Z`));

/** "5 - 18 nov", "29 dic - 6 gen": sulla linea del tempo l'anno si legge dai mesi. */
export const periodoCorto = (dal: string, al: string): string => {
  if (dal === al) return giornoCorto(dal);
  return `${dal.slice(0, 7) === al.slice(0, 7) ? Number(dal.slice(8)) : giornoCorto(dal)} - ${giornoCorto(al)}`;
};

export const ETICHETTA_MECCANICA: Readonly<Record<MeccanicaRegola, string>> = {
  carta: "Con la carta",
  sottocosto: "Sottocosto",
  punti: "Con i punti",
  multipla: "A più pezzi",
};
