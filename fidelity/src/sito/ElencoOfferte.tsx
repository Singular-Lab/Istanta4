import { useEffect, useRef, useState } from "react";
import type { OffertaInPagina } from "../../lib/sitoWeb/tipi";
import { Cartellino, varianteDi, type ContestoOfferte, type Variante } from "./Cartellino";
import { PULSANTE_SCURO } from "./stile";

/** Quattro colonne sullo schermo, due sul telefono. */
export const GRIGLIA = "grid grid-cols-2 gap-2 sm:gap-3.5 lg:grid-cols-4";

/**
 * - piena: righe da quattro, e nelle ultime qualche scheda larga il doppio per non lasciare buchi;
 * - tavola: le schede larghe anche in mezzo, una riga si' e una no.
 */
export type Disposizione = "piena" | "tavola";

/** Quante offerte ha ogni riga di una griglia a quattro colonne sempre piene: con tre una e' larga, con due lo sono tutte. */
export function righePiene(quante: number, disposizione: Disposizione): number[] {
  const righe: number[] = [];
  for (let restano = quante; restano > 0; restano -= righe[righe.length - 1]) {
    const riga = disposizione === "tavola" && righe.length % 2 === 0 ? 3 : 4;
    // Una da sola in fondo no: la riga prima gliene lascia due
    if (restano <= 4) righe.push(restano);
    else righe.push(restano - riga === 1 ? 3 : riga);
  }
  return righe;
}

/** Le classi di ogni offerta nelle sue righe. Anche a due colonne le righe sono piene: ognuna ne fa una o due. */
const larghezze = (righe: readonly number[]): string[] =>
  righe.flatMap((quante, riga) => {
    if (quante === 1) return ["col-span-2 lg:col-span-4"];
    if (quante === 2) return ["lg:col-span-2", "lg:col-span-2"];
    // La larga una volta apre la riga e una volta la chiude
    const larga = riga % 4 === 0 ? 0 : quante - 1;
    return Array.from({ length: quante }, (_, posto) => (quante === 3 && posto === larga ? "col-span-2" : ""));
  });

interface ElencoOfferteProps {
  offerte: readonly OffertaInPagina[];
  contesto: ContestoOfferte;
  /** Senza, la scheda bianca giusta per la meccanica di ogni offerta. */
  variante?: Variante;
  griglia?: string;
  /** Con una griglia a due e quattro colonne: come si riempiono le righe. */
  disposizione?: Disposizione;
  /** Le classi di una voce, dal suo posto. */
  classeDi?: (indice: number) => string;
  /** No se le stesse offerte stanno anche nei capitoli: l'indirizzo di un'offerta porta a un punto solo. */
  conAncora?: boolean;
  /** Quante se ne vedono almeno prima di chiedere le altre; senza, tutte. */
  minimo?: number;
}

/**
 * Un elenco di offerte. Quelle oltre le prime ci sono gia', nascoste: un indirizzo condiviso le trova, e senza
 * JavaScript si vedono (la regola di .sito-oltre sta in PaginaSito).
 */
export function ElencoOfferte({ offerte, contesto, variante, griglia = GRIGLIA, disposizione, classeDi, conAncora, minimo = offerte.length }: ElencoOfferteProps) {
  const [tutte, setTutte] = useState(false);
  const elenco = useRef<HTMLUListElement>(null);
  const righe = disposizione ? righePiene(offerte.length, disposizione) : [];
  const classi = larghezze(righe);
  // Si vedono righe intere; per una o due offerte in piu' non serve un pulsante
  const inRighe = righe.reduce((prime, quante) => (prime < minimo ? prime + quante : prime), 0) || minimo;
  const visibili = offerte.length - inRighe <= 2 ? offerte.length : inRighe;

  // Il pulsante sparisce: chi usa la tastiera riparte dalla prima offerta comparsa
  useEffect(() => {
    if (tutte) elenco.current?.children[visibili]?.querySelector("a")?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo quando si aprono, non se poi cambia il numero
  }, [tutte]);

  return (
    <>
      <ul ref={elenco} className={griglia}>
        {offerte.map((offerta, indice) => (
          <Cartellino
            key={offerta.id}
            offerta={offerta}
            variante={variante ?? varianteDi(offerta, contesto.forma)}
            baseImmagini={contesto.baseImmagini}
            inLista={contesto.inLista.has(offerta.id)}
            onApri={contesto.onApri}
            onLista={contesto.onLista}
            conAncora={conAncora}
            className={`${classi[indice] ?? ""} ${classeDi?.(indice) ?? ""} ${!tutte && indice >= visibili ? "sito-oltre hidden" : ""}`}
          />
        ))}
      </ul>
      {!tutte && offerte.length > visibili && (
        <p className="solo-js mt-7 text-center">
          <button type="button" onClick={() => setTutte(true)} className={PULSANTE_SCURO}>
            Tutte le {offerte.length} offerte
          </button>
        </p>
      )}
    </>
  );
}
