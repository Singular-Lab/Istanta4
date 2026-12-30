import { useCallback, useEffect, useState, type MouseEvent } from "react";
import { isIdOfferta } from "../../lib/sitoWeb/percorsi";

/**
 * Cosa e' aperto sopra la pagina, scritto nell'indirizzo: #offerta-<id>, #volantino, #lista. Cosi'
 * un'offerta si condivide e il tasto Indietro del telefono chiude la finestra invece di lasciare il sito.
 */
export interface Vista {
  offerta: string | null;
  lettore: boolean;
  lista: boolean;
}

const CHIUSA: Vista = { offerta: null, lettore: false, lista: false };
const LETTORE = "volantino";
const LISTA = "lista";
export const ancoraOfferta = (id: string): string => `offerta-${id}`;

/** Un'offerta toccata nello sfogliabile si apre sopra: chiusa quella, si torna alla pagina che si guardava. */
const dallIndirizzo = (prima: Vista): Vista => {
  const ancora = window.location.hash.slice(1);
  const id = ancora.slice(ancoraOfferta("").length);
  const offerta = isIdOfferta(id) && ancora === ancoraOfferta(id) ? id : null;
  return { offerta, lettore: ancora === LETTORE || (offerta !== null && prima.lettore), lista: ancora === LISTA };
};

/** Le finestre aperte da questa pagina nella voce corrente della cronologia. */
export const passiAperti = (): number => (window.history.state as { passiSito?: number } | null)?.passiSito ?? 0;

export function useVista() {
  const [vista, setVista] = useState(CHIUSA);

  // L'indirizzo dopo il # non arriva al server: la finestra si apre dopo l'aggancio
  useEffect(() => {
    const leggi = () => setVista(dallIndirizzo);
    leggi();
    window.addEventListener("popstate", leggi);
    return () => window.removeEventListener("popstate", leggi);
  }, []);

  const vai = useCallback((ancora: string) => {
    window.history.pushState({ ...window.history.state, passiSito: passiAperti() + 1 }, "", `#${ancora}`);
    setVista(dallIndirizzo);
  }, []);

  return {
    vista,
    apriOfferta: useCallback((id: string) => vai(ancoraOfferta(id)), [vai]),
    apriLettore: useCallback(() => vai(LETTORE), [vai]),
    apriLista: useCallback(() => vai(LISTA), [vai]),
    chiudi: useCallback(() => {
      if (passiAperti() > 0) {
        window.history.back();
        return;
      }
      // Aperta da un indirizzo condiviso: indietro si uscirebbe dal sito
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      setVista(dallIndirizzo);
    }, []),
  };
}

/** Un clic da gestire nella pagina: con un tasto o con la rotella si apre un'altra scheda, e resta al browser. */
export const clicSemplice = (evento: MouseEvent): boolean =>
  evento.button === 0 && !evento.metaKey && !evento.ctrlKey && !evento.shiftKey && !evento.altKey;

/** Porta a un punto della pagina, fuoco compreso, senza aggiungere una voce alla cronologia. */
export const portaA = (elemento: HTMLElement | null): void => {
  elemento?.scrollIntoView();
  elemento?.focus({ preventScroll: true });
};
