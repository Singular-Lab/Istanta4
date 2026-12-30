import {
  CAPITOLO_SENZA_SCELTE,
  type Blocco,
  type BloccoFisso,
  type CapitoloDelVolantino,
  type ContenutoRegia,
  type PosizioneBlocco,
  type Regia,
  type RegiaAperta,
  type SceltaCapitolo,
  type VesteScelta,
  VISIBILE_A_TUTTI,
} from "../../../../lib/sitoWeb/regia/tipi";
import { limita, mostraOfferte, ricordaOfferte } from "../../../../lib/sitoWeb/regia/regia";
import { problemaBlocco, problemaVisibilita } from "../../../../lib/sitoWeb/regia/validatori";
import { scelteInsieme } from "./scelteInsieme";
import { completa, uguali } from "./unisci";

/*
 * Le modifiche alla regia, senza stato: ognuna riceve il contenuto e ne restituisce uno nuovo. Un capitolo
 * o un blocco è "una sezione" per chi usa la pagina.
 */

const conRegia = (contenuto: ContenutoRegia, modifica: Partial<Regia>): ContenutoRegia => ({
  ...contenuto,
  regia: { ...contenuto.regia, ...modifica },
});

/* ---------- Titolo, fondo e forma ---------- */

/** Un'area senza niente di diverso dalle altre. */
export const ASPETTO_COMUNE: VesteScelta = { titolo: null, fondo: null, forma: null };

/**
 * Cambia l'aspetto di tutte le aree, o solo di `area`. Una scelta per tutte vale anche nell'area che si sta
 * guardando (`guardata`): altrimenti chi la fa non vedrebbe cambiare niente.
 */
export function conAspetto(contenuto: ContenutoRegia, modifica: Partial<VesteScelta>, area: string | null, guardata: string): ContenutoRegia {
  const { regia } = contenuto;
  const daCambiare = area ?? guardata;
  const nellArea = area === null ? Object.fromEntries(Object.keys(modifica).map(voce => [voce, null])) : modifica;
  const eccezione = { ...(regia.aree[daCambiare] ?? ASPETTO_COMUNE), ...nellArea };
  const { [daCambiare]: _tolta, ...altre } = regia.aree;
  const aree = uguali(eccezione, ASPETTO_COMUNE) ? altre : { ...altre, [daCambiare]: eccezione };
  return conRegia(contenuto, area === null ? { ...modifica, aree } : { aree });
}

/** Le aree, fra quelle date, con una scelta tutta loro per questa voce. */
export const areeConEccezione = (regia: Regia, voce: keyof VesteScelta, aree: readonly string[]): string[] =>
  aree.filter(area => (regia.aree[area]?.[voce] ?? null) !== null);

/* ---------- Capitoli ---------- */

export const sceltaDi = (regia: Regia, idCapitolo: string): SceltaCapitolo => regia.capitoli[idCapitolo] ?? CAPITOLO_SENZA_SCELTE;

const conCapitoli = (contenuto: ContenutoRegia, idCapitolo: string, scelta: SceltaCapitolo | null): ContenutoRegia => {
  const { [idCapitolo]: _tolta, ...altri } = contenuto.regia.capitoli;
  return conRegia(contenuto, { capitoli: scelta === null ? altri : { ...altri, [idCapitolo]: scelta } });
};

/** Com'era in partenza; gli elenchi di offerte non sono scelte: dicono dove valgono quelle fatte. */
export const isSenzaScelte = (scelta: SceltaCapitolo): boolean => uguali({ ...scelta, offerte: [], mostrate: [] }, CAPITOLO_SENZA_SCELTE);

/**
 * Una scelta che nasconde o limita ricorda subito le offerte della sezione: seguono la scelta anche se si salva
 * guardando un'altra area, o se intanto il volantino è stato riletto.
 */
const conScelta = (contenuto: ContenutoRegia, capitolo: CapitoloDelVolantino, scelta: SceltaCapitolo): ContenutoRegia => {
  const scelto = conCapitoli(contenuto, capitolo.id, scelta);
  return limita(scelta) ? conRegia(scelto, ricordaOfferte(scelto.regia, [capitolo])) : scelto;
};

/**
 * Una scelta tornata com'era in partenza non si conserva, se non serve a tenere sul sito le offerte rimesse lì.
 * `decisa`: si conserva lo stesso, perché dice che qualcuno ha guardato il capitolo; serve finché c'è una sezione
 * da ritrovare (OrfanoRegia.blocca).
 */
export function conCapitolo(contenuto: ContenutoRegia, capitolo: CapitoloDelVolantino, modifica: Partial<SceltaCapitolo>, decisa = false): ContenutoRegia {
  const scelta = { ...sceltaDi(contenuto.regia, capitolo.id), ...modifica };
  const daTenere = decisa || !isSenzaScelte(scelta) || (scelta.mostrate ?? []).length > 0;
  return daTenere ? conScelta(contenuto, capitolo, scelta) : senzaCapitolo(contenuto, capitolo.id);
}

/** Rimette in una sezione le offerte che la scelta su un'altra tiene fuori. */
export const conOfferteRimesse = (contenuto: ContenutoRegia, idCapitolo: string, offerte: readonly string[]): ContenutoRegia =>
  conRegia(contenuto, mostraOfferte(contenuto.regia, idCapitolo, offerte));

export const senzaCapitolo = (contenuto: ContenutoRegia, idCapitolo: string): ContenutoRegia => conCapitoli(contenuto, idCapitolo, null);

/** La scelta rimasta senza sezione passa a un'altra, insieme a quella che ha già: ne prende anche il posto nella pagina. */
export function riassegna(contenuto: ContenutoRegia, da: string, capitolo: CapitoloDelVolantino): ContenutoRegia {
  const { capitoli, ordine } = contenuto.regia;
  const ritrovata = sceltaDi(contenuto.regia, da);
  const propria = capitoli[capitolo.id];
  const spostata = conScelta(senzaCapitolo(contenuto, da), capitolo, propria ? scelteInsieme(propria, ritrovata) : ritrovata);
  return ordine.includes(da) ? conRegia(spostata, { ordine: ordine.filter(id => id !== capitolo.id).map(id => (id === da ? capitolo.id : id)) }) : spostata;
}

/* ---------- Blocchi ---------- */

export interface BloccoTrovato {
  blocco: Blocco;
  /** Null: è solo di questa promozione. */
  posizione: PosizioneBlocco | null;
}

export const blocchiDi = ({ regia, fissi }: ContenutoRegia): BloccoTrovato[] => [
  ...regia.blocchi.map(blocco => ({ blocco, posizione: null })),
  ...fissi.blocchi,
];

export const trovaBlocco = (contenuto: ContenutoRegia, id: string): BloccoTrovato | undefined =>
  blocchiDi(contenuto).find(({ blocco }) => blocco.id === id);

const conFissi = (contenuto: ContenutoRegia, blocchi: BloccoFisso[]): ContenutoRegia => ({ ...contenuto, fissi: { ...contenuto.fissi, blocchi } });

const senza = <T>(elenco: readonly T[], id: string, idDi: (voce: T) => string): T[] => elenco.filter(voce => idDi(voce) !== id);

/** Mette il blocco fra quelli di questa promozione o di tutte (`posizione`), al posto di quello con lo stesso id. */
export function conBlocco(contenuto: ContenutoRegia, { blocco, posizione }: BloccoTrovato): ContenutoRegia {
  const { regia, fissi } = contenuto;
  const nellaRegia = regia.blocchi.findIndex(({ id }) => id === blocco.id);
  const neiFissi = fissi.blocchi.findIndex(voce => voce.blocco.id === blocco.id);
  if (posizione === null) {
    const blocchi = nellaRegia === -1 ? [...regia.blocchi, blocco] : regia.blocchi.map((voce, i) => (i === nellaRegia ? blocco : voce));
    const senzaFisso = neiFissi === -1 ? contenuto : conFissi(contenuto, senza(fissi.blocchi, blocco.id, voce => voce.blocco.id));
    return conRegia(senzaFisso, { blocchi });
  }
  const voce = { blocco, posizione };
  const senzaSuo = nellaRegia === -1 ? contenuto : conRegia(contenuto, { blocchi: senza(regia.blocchi, blocco.id, ({ id }) => id) });
  return conFissi(senzaSuo, neiFissi === -1 ? [...fissi.blocchi, voce] : fissi.blocchi.map((altra, i) => (i === neiFissi ? voce : altra)));
}

export const senzaBlocco = (contenuto: ContenutoRegia, id: string): ContenutoRegia => ({
  regia: {
    ...contenuto.regia,
    blocchi: senza(contenuto.regia.blocchi, id, blocco => blocco.id),
    ordine: contenuto.regia.ordine.filter(voce => voce !== id),
  },
  fissi: { ...contenuto.fissi, blocchi: senza(contenuto.fissi.blocchi, id, ({ blocco }) => blocco.id) },
});

/* ---------- Ordine ---------- */

/** Capitoli e blocchi che ci sono adesso, dove starebbero da soli: serve finché il server non ha risposto. */
const daSoli = ({ regia, fissi }: ContenutoRegia, capitoli: readonly string[]): string[] => {
  const in_ = (cercata: PosizioneBlocco) => fissi.blocchi.filter(({ posizione }) => posizione === cercata).map(({ blocco }) => blocco.id);
  const meta = Math.ceil(capitoli.length / 2);
  return [...in_("inizio"), ...capitoli.slice(0, meta), ...in_("meta"), ...capitoli.slice(meta), ...regia.blocchi.map(({ id }) => id), ...in_("fine")];
};

/**
 * Gli id nell'ordine della pagina: le scelte di adesso, poi `voci`, l'ultimo ordine detto dal server. Lui non
 * conosce ancora le modifiche di adesso: un blocco nuovo va dove starebbe da solo.
 */
export function ordineDi(contenuto: ContenutoRegia, capitoli: readonly string[], voci: readonly string[]): string[] {
  const naturale = daSoli(contenuto, capitoli);
  const esistenti = (ids: readonly string[]) => ids.filter(id => naturale.includes(id));
  return completa(completa([...new Set(esistenti(contenuto.regia.ordine))], esistenti(voci)), naturale);
}

/** Sposta una sezione al posto `a`, e scrive l'ordine di tutta la pagina: quello che si vede è quello che resta. */
export function sposta(contenuto: ContenutoRegia, ordine: readonly string[], id: string, a: number): ContenutoRegia {
  const spostato = ordine.filter(voce => voce !== id);
  spostato.splice(Math.max(0, Math.min(a, spostato.length)), 0, id);
  // Quelle che qui non ci sono (le ha un'altra area) restano dopo la sezione che avevano prima
  return conRegia(contenuto, { ordine: completa(spostato, contenuto.regia.ordine) });
}

/* ---------- Dal server e al server ---------- */

/** Quello che si modifica: la bozza salvata o, se non c'è, la pagina pubblicata. */
export const contenutoDi = ({ bozza, pubblicata }: RegiaAperta): ContenutoRegia => bozza ?? pubblicata;

/** Senza quello che è ancora da completare: il server rifiuterebbe tutta la prova per un testo non ancora scritto. */
export function daProvare({ regia, fissi }: ContenutoRegia): ContenutoRegia {
  const capitoli = Object.fromEntries(
    Object.entries(regia.capitoli).map(([id, scelta]) => [id, problemaVisibilita(scelta.visibilita) ? { ...scelta, visibilita: VISIBILE_A_TUTTI } : scelta])
  );
  return {
    regia: { ...regia, capitoli, blocchi: regia.blocchi.filter(blocco => !problemaBlocco(blocco)) },
    fissi: { ...fissi, blocchi: fissi.blocchi.filter(({ blocco }) => !problemaBlocco(blocco)) },
  };
}
