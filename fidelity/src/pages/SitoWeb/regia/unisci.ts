/*
 * Due persone hanno cambiato la stessa cosa partendo dalla stessa versione: si tengono le modifiche di
 * entrambe e, dove hanno toccato lo stesso punto, quelle di chi sta scrivendo.
 */

type Oggetto = Record<string, unknown>;

const isOggetto = (valore: unknown): valore is Oggetto => valore !== null && typeof valore === "object" && !Array.isArray(valore);

/** Lo stesso contenuto, in qualunque ordine siano i campi. */
export function uguali(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((voce, i) => uguali(voce, b[i]));
  if (!isOggetto(a) || !isOggetto(b)) return false;
  const chiavi = Object.keys(a);
  return chiavi.length === Object.keys(b).length && chiavi.every(chiave => chiave in b && uguali(a[chiave], b[chiave]));
}

/** L'id di un blocco, o di un blocco di tutte le promozioni ({ blocco, posizione }). */
const idDi = (voce: unknown): string | null => {
  if (!isOggetto(voce)) return null;
  const { id } = isOggetto(voce.blocco) ? voce.blocco : voce;
  return typeof id === "string" ? id : null;
};

const perId = (valore: unknown): Map<string, unknown> | null => {
  if (!Array.isArray(valore)) return null;
  const voci = new Map<string, unknown>();
  for (const voce of valore) {
    const id = idDi(voce);
    if (id === null) return null;
    voci.set(id, voce);
  }
  return voci;
};

/** Aggiunge a `ordine` gli id di `elenco` che non ha, ognuno dopo quello che lo precede. */
export function completa(ordine: readonly string[], elenco: readonly string[]): string[] {
  const completo = [...ordine];
  elenco.forEach((id, i) => {
    if (completo.includes(id)) return;
    const prima = elenco.slice(0, i).reverse().find(voce => completo.includes(voce));
    completo.splice(prima === undefined ? 0 : completo.indexOf(prima) + 1, 0, id);
  });
  return completo;
}

/** Due elenchi di id, voce per voce: quello che uno ha aggiunto o tolto vale. L'ordine è quello di chi scrive, se lo ha cambiato. */
export function unisciElenco(base: readonly string[], mie: readonly string[], sue: readonly string[]): string[] {
  const diTutti = (elenco: readonly string[]) => elenco.filter(id => [base, mie, sue].every(altro => altro.includes(id)));
  const [prima, poi] = uguali(diTutti(mie), diTutti(base)) ? [sue, mie] : [mie, sue];
  return completa(prima, poi).filter(id => !base.includes(id) || (mie.includes(id) && sue.includes(id)));
}

const isElenco = (valore: unknown): valore is string[] => Array.isArray(valore) && valore.length > 0 && valore.every(voce => typeof voce === "string");

const ASSENTE = Symbol("assente");

function voce(base: unknown, mia: unknown, sua: unknown, tolta: unknown): unknown {
  if (uguali(mia, base)) return sua;
  if (uguali(sua, base)) return mia;
  if (mia === ASSENTE || sua === ASSENTE) return tolta;
  return unisci(base === ASSENTE ? undefined : base, mia, sua);
}

/** `base`: da dove sono partiti tutti e due; `mie`: le modifiche di chi scrive; `sue`: quello che ha salvato l'altro. */
export function unisci<T>(base: T | undefined, mie: T, sue: T): T {
  if (uguali(mie, base)) return sue;
  if (uguali(sue, base)) return mie;

  if (isOggetto(mie) && isOggetto(sue)) {
    const comune = isOggetto(base) ? base : {};
    // Un tipo diverso (una ricorrenza settimanale e una annuale) non si mescola
    if ("tipo" in mie && mie.tipo !== (sue as Oggetto).tipo) return mie;
    const unito: Oggetto = {};
    for (const chiave of new Set([...Object.keys(sue), ...Object.keys(mie)])) {
      const di = (oggetto: Oggetto) => (chiave in oggetto ? oggetto[chiave] : ASSENTE);
      // Uno dei due l'ha tolta e l'altro l'ha cambiata: decide chi sta scrivendo
      const valore = voce(di(comune), di(mie), di(sue), di(mie));
      if (valore !== ASSENTE) unito[chiave] = valore;
    }
    return unito as T;
  }

  const miePerId = perId(mie);
  const suePerId = perId(sue);
  if (miePerId && suePerId) {
    const comuni = perId(base) ?? new Map<string, unknown>();
    const di = (voci: Map<string, unknown>, id: string) => (voci.has(id) ? voci.get(id) : ASSENTE);
    return [...new Set([...suePerId.keys(), ...miePerId.keys()])]
      // Un blocco eliminato da uno dei due non torna, nemmeno se l'altro lo ha cambiato
      .map(id => voce(di(comuni, id), di(miePerId, id), di(suePerId, id), ASSENTE))
      .filter(valore => valore !== ASSENTE) as T;
  }

  // Un elenco vuoto vuol dire "tutti", o "nessuna scelta": non si mescola con uno scritto, e non deve nascere togliendo voci
  if (isElenco(base) && isElenco(mie) && isElenco(sue)) {
    const unito = unisciElenco(base, mie, sue);
    if (unito.length > 0) return unito as T;
  }
  return mie;
}
