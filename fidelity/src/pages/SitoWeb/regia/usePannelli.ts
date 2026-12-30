import { useState } from "react";

/** Che cosa si tiene aperto nella regia accanto alla pagina. */
export interface PannelliRegia {
  strumenti: boolean;
  linea: boolean;
  /** Nella linea del tempo, anche le righe delle altre insegne. */
  insegne: boolean;
}

const CHIAVE = "fidelity.regia-pannelli";

const leggi = (): PannelliRegia => {
  let salvati: Partial<Record<keyof PannelliRegia, unknown>> = {};
  try {
    salvati = JSON.parse(localStorage.getItem(CHIAVE) ?? "{}") ?? {};
  } catch {
    // Senza memoria del browser, o con un valore rovinato, si parte con tutto aperto
  }
  return { strumenti: salvati.strumenti !== false, linea: salvati.linea !== false, insegne: salvati.insegne === true };
};

/** I pannelli della regia, come li si è lasciati l'ultima volta in questo browser. */
export function usePannelli() {
  const [pannelli, setPannelli] = useState(leggi);
  const cambia = (modifiche: Partial<PannelliRegia>) => {
    const nuovi = { ...pannelli, ...modifiche };
    setPannelli(nuovi);
    try {
      localStorage.setItem(CHIAVE, JSON.stringify(nuovi));
    } catch {
      // Vale finché la pagina resta aperta
    }
  };
  return [pannelli, cambia] as const;
}
