import type { Ricorrenza, SceltaCapitolo, Visibilita } from "../../../../lib/sitoWeb/regia/tipi";
import { uguali } from "./unisci";

/*
 * Due scelte sulla stessa sezione, quando se ne ritrova una rimasta senza: la vede solo chi la vedeva con tutte
 * e due. Quello che non si riesce a dire con un limite solo la nasconde: mostrarla di più sarebbe un errore sul sito.
 */

/** Null: insieme non lasciano nessuno. */
type Insieme<T> = { vale: T } | null;

const primo = <T>(a: T | null, b: T | null, unisci: (a: T, b: T) => Insieme<T>): Insieme<T | null> => {
  if (a === null || b === null || uguali(a, b)) return { vale: a ?? b };
  return unisci(a, b);
};

/** Un elenco vuoto vuol dire "tutti". */
const elenchi = (a: readonly string[], b: readonly string[]): Insieme<string[]> => {
  if (a.length === 0 || b.length === 0) return { vale: [...a, ...b] };
  const comuni = a.filter(id => b.includes(id));
  return comuni.length > 0 ? { vale: comuni } : null;
};

const ricorrenze = (a: Ricorrenza, b: Ricorrenza): Insieme<Ricorrenza> => {
  if (a.tipo === "anno" || b.tipo === "anno" || a.tipo !== b.tipo) return null;
  const giorni = a.giorni.filter(giorno => b.giorni.includes(giorno));
  return giorni.length > 0 ? { vale: { tipo: a.tipo, giorni } } : null;
};

/** Il limite più stretto dei due; null se insieme non lasciano nessuno. */
function limitiInsieme(a: Visibilita, b: Visibilita): Visibilita | null {
  const dal = primo(a.dal, b.dal, (una, altra) => ({ vale: una > altra ? una : altra }));
  const al = primo(a.al, b.al, (una, altra) => ({ vale: una < altra ? una : altra }));
  const ricorrenza = primo(a.ricorrenza, b.ricorrenza, ricorrenze);
  const seOfferte = primo(a.seOfferte, b.seOfferte, () => null);
  const insegne = elenchi(a.insegne, b.insegne);
  const aree = elenchi(a.aree, b.aree);
  const puntiVendita = elenchi(a.puntiVendita, b.puntiVendita);
  if (!dal || !al || !ricorrenza || !seOfferte || !insegne || !aree || !puntiVendita) return null;
  if (dal.vale !== null && al.vale !== null && dal.vale > al.vale) return null;
  return {
    dal: dal.vale,
    al: al.vale,
    ricorrenza: ricorrenza.vale,
    insegne: insegne.vale,
    aree: aree.vale,
    puntiVendita: puntiVendita.vale,
    seOfferte: seOfferte.vale,
  };
}

/** `propria`: quella che la sezione ha già; `ritrovata`: quella rimasta senza sezione. L'aspetto della sezione resta il suo. */
export function scelteInsieme(propria: SceltaCapitolo, ritrovata: SceltaCapitolo): SceltaCapitolo {
  const visibilita = limitiInsieme(propria.visibilita, ritrovata.visibilita);
  return {
    nome: propria.nome ?? ritrovata.nome,
    forma: propria.forma ?? ritrovata.forma,
    testo: propria.testo ?? ritrovata.testo,
    // Vale per il nome: con un nome suo la sezione ha già deciso se scriverlo o disegnarlo
    senzaTestata: propria.senzaTestata || (propria.nome === null && ritrovata.senzaTestata),
    nascosto: propria.nascosto || ritrovata.nascosto || visibilita === null,
    visibilita: visibilita ?? propria.visibilita,
    offerte: [...new Set([...propria.offerte, ...ritrovata.offerte])],
    mostrate: (propria.mostrate ?? []).filter(offerta => ritrovata.mostrate?.includes(offerta)),
  };
}
