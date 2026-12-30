import { limita, ricordaOfferte } from "../../../../lib/sitoWeb/regia/regia";
import {
  CAPITOLO_SENZA_SCELTE,
  type BloccoFisso,
  type ContenutoRegia,
  type Regia,
  type SceltaCapitolo,
} from "../../../../lib/sitoWeb/regia/tipi";
import { ASPETTO_COMUNE, blocchiDi } from "./contenuto";
import { uguali, unisci, unisciElenco } from "./unisci";

/*
 * "Tieni le mie modifiche": quello che un'altra persona ha nascosto, riservato o eliminato intanto non deve
 * tornare sul sito solo perché chi scrive non ha toccato quel punto.
 */

type PerId<T> = Record<string, T>;

/** Dove una voce manca vale `comune`: un valore di partenza non è una scelta, e non cancella quella dell'altro. */
function unisciPerId<T>(base: PerId<T>, mie: PerId<T>, sue: PerId<T>, comune: T, insieme: (base: T, mia: T, sua: T) => T): PerId<T> {
  const unite: PerId<T> = {};
  const metti = (id: string, voce: T | undefined) => {
    if (voce !== undefined) unite[id] = voce;
  };
  for (const id of new Set([...Object.keys(sue), ...Object.keys(mie)])) {
    const [partenza, mia, sua] = [base[id], mie[id], sue[id]];
    if (uguali(mia, partenza)) metti(id, sua);
    else if (uguali(sua, partenza)) metti(id, mia);
    else {
      const unita = insieme(partenza ?? comune, mia ?? comune, sua ?? comune);
      // Uno dei due l'aveva tolta, e dell'altro non resta niente
      if ((mia && sua) || !uguali(unita, comune)) unite[id] = unita;
    }
  }
  return unite;
}

function unisciCapitolo(base: SceltaCapitolo, mia: SceltaCapitolo, sua: SceltaCapitolo): SceltaCapitolo {
  const unita = unisci(base, mia, sua);
  return {
    ...unita,
    // Quelle di tutti e due: una dimenticata tornerebbe sul sito
    offerte: limita(unita) ? [...new Set([...mia.offerte, ...sua.offerte])] : [],
    mostrate: unisciElenco(base.mostrate ?? [], mia.mostrate ?? [], sua.mostrate ?? []),
  };
}

/** Le offerte che `regia` ha nascosto o riservato dopo `base`. */
const nascosteDopo = (base: Regia, { capitoli }: Regia): Set<string> =>
  new Set(Object.entries(capitoli).flatMap(([id, { offerte }]) => offerte.filter(offerta => !base.capitoli[id]?.offerte.includes(offerta))));

function unisciCapitoli(base: Regia, mie: Regia, sue: Regia): Regia["capitoli"] {
  const uniti = unisciPerId(base.capitoli, mie.capitoli, sue.capitoli, CAPITOLO_SENZA_SCELTE, unisciCapitolo);
  const decisioni = [mie, sue].map(regia => ({ capitoli: regia.capitoli, nascoste: nascosteDopo(base, regia) }));
  for (const [id, scelta] of Object.entries(uniti)) {
    // Rimessa sul sito da uno mentre l'altro la nascondeva: resta nascosta
    const mostrate = (scelta.mostrate ?? []).filter(offerta =>
      decisioni.every(({ capitoli, nascoste }) => !nascoste.has(offerta) || capitoli[id]?.mostrate?.includes(offerta))
    );
    uniti[id] = { ...scelta, mostrate };
  }
  return uniti;
}

/** Le modifiche di chi scrive (`mie`) sopra quelle salvate da un altro (`sue`), partite tutte e due da `base`. */
export function unisciContenuto(base: ContenutoRegia, mie: ContenutoRegia, sue: ContenutoRegia): ContenutoRegia {
  // Insieme, perché un blocco può essere passato fra quelli di questa promozione e quelli di tutte
  const blocchi = unisci(blocchiDi(base), blocchiDi(mie), blocchiDi(sue));
  const regia: Regia = {
    ...unisci(base.regia, mie.regia, sue.regia),
    capitoli: unisciCapitoli(base.regia, mie.regia, sue.regia),
    blocchi: blocchi.filter(({ posizione }) => posizione === null).map(({ blocco }) => blocco),
    aree: unisciPerId(base.regia.aree, mie.regia.aree, sue.regia.aree, ASPETTO_COMUNE, unisci),
  };
  return {
    // Unite possono essere più di quante se ne ricordano
    regia: ricordaOfferte(regia, []),
    fissi: { ...sue.fissi, blocchi: blocchi.filter((voce): voce is BloccoFisso => voce.posizione !== null) },
  };
}
