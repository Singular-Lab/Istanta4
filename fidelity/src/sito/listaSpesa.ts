import { useSyncExternalStore } from "react";
import { CIFRE_KIT } from "../../lib/sitoWeb/percorsi";
import type { OffertaInPagina, PaginaVolantino, UnitaPrezzo } from "../../lib/sitoWeb/tipi";
import { testoDettagli } from "./Prezzo";

/** La lista della spesa: resta nel browser di chi la fa, con il prezzo visto quando ha aggiunto l'offerta. */

export interface VoceLista {
  /** L'id pubblico dell'offerta: non cambia se cambia il prezzo. */
  id: string;
  nome: string;
  dettagli: string;
  prezzo: number | null;
  unita: UnitaPrezzo;
  /** Che cosa serve per avere quel prezzo, come nell'offerta. */
  conCarta: boolean;
  punti: string | null;
  /** L'ultimo giorno dell'offerta. */
  al: string;
  volantino: { nome: string; href: string };
}

const CHIAVE = "sito-offerte-lista";
const VUOTA: readonly VoceLista[] = [];

/** La lista quando il browser non lascia scrivere (navigazione privata, memoria piena): dura finche' la pagina e' aperta. */
let inMemoria: string | null = null;
let ultimoTesto: string | null = null;
let ultimaLista = VUOTA;
const ascoltatori = new Set<() => void>();

const isVoce = (valore: unknown): valore is VoceLista => {
  const voce = valore as Partial<VoceLista> | null;
  return (
    [voce?.id, voce?.nome, voce?.al, voce?.volantino?.nome, voce?.volantino?.href].every(testo => typeof testo === "string") &&
    (voce?.prezzo === null || typeof voce?.prezzo === "number") &&
    typeof voce?.conCarta === "boolean" &&
    (voce?.punti === null || typeof voce?.punti === "string")
  );
};

const interpreta = (testo: string | null): readonly VoceLista[] => {
  try {
    const valore: unknown = JSON.parse(testo ?? "[]");
    return Array.isArray(valore) ? valore.filter(isVoce) : VUOTA;
  } catch {
    return VUOTA;
  }
};

const leggiTesto = (): string | null => {
  if (inMemoria !== null) return inMemoria;
  try {
    return localStorage.getItem(CHIAVE);
  } catch {
    return null;
  }
};

/** Sempre lo stesso oggetto finche' la lista non cambia, come vuole useSyncExternalStore. */
export const leggiLista = (): readonly VoceLista[] => {
  const testo = leggiTesto();
  if (testo !== ultimoTesto) {
    ultimoTesto = testo;
    ultimaLista = interpreta(testo);
  }
  return ultimaLista;
};

export const scriviLista = (voci: readonly VoceLista[]): void => {
  const testo = JSON.stringify(voci);
  try {
    localStorage.setItem(CHIAVE, testo);
    inMemoria = null;
  } catch {
    inMemoria = testo;
  }
  ascoltatori.forEach(avvisa => avvisa());
};

/** Aggiunge l'offerta con il prezzo di adesso, o la toglie se c'e' gia'. */
export function cambiaLista(offerta: OffertaInPagina, volantino: PaginaVolantino["volantino"]): void {
  const lista = leggiLista();
  if (lista.some(({ id }) => id === offerta.id)) {
    scriviLista(lista.filter(({ id }) => id !== offerta.id));
    return;
  }
  const { id, nome, prezzo, unita, conCarta, punti } = offerta;
  const voce: VoceLista = {
    id,
    nome,
    dettagli: testoDettagli(offerta),
    prezzo,
    unita,
    conCarta,
    punti,
    al: offerta.al ?? volantino.al,
    volantino: { nome: volantino.nome, href: volantino.href },
  };
  scriviLista([...lista, voce]);
}

const iscrivi = (avvisa: () => void): (() => void) => {
  ascoltatori.add(avvisa);
  // Le altre schede dello stesso browser
  window.addEventListener("storage", avvisa);
  return () => {
    ascoltatori.delete(avvisa);
    window.removeEventListener("storage", avvisa);
  };
};

export const useLista = (): readonly VoceLista[] => useSyncExternalStore(iscrivi, leggiLista, () => VUOTA);

/** Una voce confrontata con le offerte del volantino aperto. */
export interface VoceControllata extends VoceLista {
  /** Il prezzo di adesso se l'offerta e' di questa pagina, altrimenti quello visto. */
  prezzoOggi: number | null;
  /** terminata: le sue date sono passate; assente: tolta da questo volantino; altrove: e' di un altro, ancora valido. */
  stato: "valida" | "terminata" | "assente" | "altrove";
}

/** Le cifre del kit in fondo all'indirizzo: il nome che le precede può cambiare. */
const cifreDi = (href: string): string => href.slice(-CIFRE_KIT);

export const controllaLista = (
  voci: readonly VoceLista[],
  { offerte, volantino, oggi }: Pick<PaginaVolantino, "offerte" | "volantino" | "oggi">
): VoceControllata[] =>
  voci.map(voce => {
    const diAltri = cifreDi(voce.volantino.href) !== cifreDi(volantino.href);
    // Lo stesso prodotto puo' avere un altro prezzo in un altro volantino: vale quello da cui e' stato preso
    if (diAltri && voce.al >= oggi) return { ...voce, prezzoOggi: voce.prezzo, stato: "altrove" };
    const offerta = offerte.find(({ id }) => id === voce.id);
    if (!offerta) return { ...voce, prezzoOggi: voce.prezzo, stato: voce.al < oggi ? "terminata" : "assente" };
    const { prezzo: prezzoOggi, unita, conCarta, punti } = offerta;
    const al = offerta.al ?? volantino.al;
    return { ...voce, al, prezzoOggi, unita, conCarta, punti, stato: al < oggi ? "terminata" : "valida" };
  });

/**
 * Il totale di un pezzo per voce, di quante, e se serve la carta per averlo. Restano fuori i prezzi non certi o a
 * peso, quelli che chiedono anche i punti e le offerte che non ci sono piu'.
 */
export function totaleLista(voci: readonly VoceControllata[]): { totale: number; contate: number; conCarta: boolean } {
  const contate = voci.filter(({ prezzoOggi, unita, punti, stato }) => prezzoOggi !== null && unita === "pezzo" && punti === null && stato !== "terminata" && stato !== "assente");
  const centesimi = contate.reduce((somma, { prezzoOggi }) => somma + Math.round((prezzoOggi ?? 0) * 100), 0);
  return { totale: centesimi / 100, contate: contate.length, conCarta: contate.some(({ conCarta }) => conCarta) };
}
