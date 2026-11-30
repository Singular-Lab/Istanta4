/**
 * Chi vuole sapere che nella GDO qualcosa è cambiato (oltre alle pagine aperte): per esempio i webhook
 * (evento DATI_CAMBIATI). Gli avvisi di una stessa GDO e dello stesso tipo di dato si fondono come quelli
 * delle pagine: il primo parte subito, quelli dentro la finestra ne fanno partire uno solo alla fine.
 */

export interface CambioDati {
  idGdo: string | null;
  risorsa: string;
  azione: string;
  id: string | null;
}

type Osservatore = (cambio: CambioDati) => void;

export const FINESTRA_OSSERVATORI_MS = 1000;

const osservatori = new Set<Osservatore>();

interface Stato {
  ultimo: number;
  pendente: CambioDati | null;
  timer: ReturnType<typeof setTimeout> | null;
}
const stati = new Map<string, Stato>();

export const registraOsservatoreCambioDati = (osservatore: Osservatore): (() => void) => {
  osservatori.add(osservatore);
  return () => osservatori.delete(osservatore);
};

const consegna = (cambio: CambioDati): void => {
  for (const o of osservatori) {
    try {
      o(cambio);
    } catch {
      // Un osservatore che fallisce non deve toccare gli altri né la risposta già inviata
    }
  }
};

export const notificaCambioDati = (cambio: CambioDati, adesso: () => number = Date.now): void => {
  if (osservatori.size === 0) return;
  const chiave = `${cambio.idGdo ?? '-'}|${cambio.risorsa}`;
  const stato = stati.get(chiave) ?? { ultimo: 0, pendente: null, timer: null };
  stati.set(chiave, stato);
  const ora = adesso();
  if (!stato.timer && (stato.ultimo === 0 || ora - stato.ultimo >= FINESTRA_OSSERVATORI_MS)) {
    stato.ultimo = ora;
    consegna(cambio);
    return;
  }
  stato.pendente = stato.pendente && stato.pendente.id !== cambio.id ? { ...cambio, id: null } : cambio;
  if (!stato.timer) {
    stato.timer = setTimeout(() => {
      const pendente = stato.pendente;
      stato.timer = null;
      stato.pendente = null;
      stato.ultimo = adesso();
      if (pendente) consegna(pendente);
    }, Math.max(0, stato.ultimo + FINESTRA_OSSERVATORI_MS - ora));
    stato.timer.unref?.();
  }
};

/** Solo per i test. */
export const azzeraOsservatoriCambioDati = (): void => {
  osservatori.clear();
  for (const s of stati.values()) if (s.timer) clearTimeout(s.timer);
  stati.clear();
};
