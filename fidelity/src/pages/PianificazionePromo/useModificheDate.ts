import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import type { PromoResponseDTO } from "../../../server/core/dto/PromoDTO";
import { giornoDiRoma } from "../../../lib/pianificazione/lineaDelTempo";
import {
  applicaTrascinamento,
  datiAggiornamento,
  impostaData,
  stesseDate,
  type CampoData,
  type DatePromo,
  type Trascinamento,
} from "../../../lib/pianificazione/modificheDate";
import type { PromoPianificazione } from "../../../lib/pianificazione/pianificazione";
import { ServerCall } from "../../../lib/server_call";

/*
 * Le date spostate nella Pianificazione e non ancora salvate (spec avanzamento-produzione,
 * "Spostamento delle date nella Pianificazione"): restano qui finché l'utente non salva o annulla;
 * il salvataggio aggiorna una promozione alla volta con la modifica della promo (Istanta e poi
 * Correggo), e una promozione che non si salva resta da salvare con il motivo. Indietro (Ctrl+Z)
 * torna allo stato prima dell'ultimo cambio, fino a quando si salva.
 */

/** Quanti cambi si possono annullare con Indietro. */
const PASSI_INDIETRO = 50;

export interface ModificaDate {
  id: string;
  nome: string;
  /** Le date com'erano quando l'utente ha cominciato a cambiarle. */
  base: DatePromo;
  nuove: DatePromo;
  volantiniPubblicati: boolean;
  /** Perché l'ultimo salvataggio non è riuscito: il servizio e il motivo. */
  errore: string | null;
  /** Le date che un altro utente ha salvato nel frattempo; null se nessuno le ha cambiate. */
  cambiateDaAltri: DatePromo | null;
}

export interface EsitoSalvataggio {
  salvate: string[];
  /** Gli avvisi delle promozioni salvate (Correggo che non ha ricevuto l'aggiornamento). */
  avvisi: string[];
  nonSalvate: number;
}

/** Le date di una promozione come le disegna la Pianificazione. */
export const datePromo = (promo: PromoPianificazione): DatePromo => ({ dal: promo.dal, al: promo.al, consegna: promo.consegna, visibileDal: promo.visibileDal });

const conVolantiniPubblicati = (promo: PromoPianificazione) => promo.kit.some(kit => kit.tipo === "VOL" && kit.stato === "PUBBLICATO");

/** Le date salvate della promozione, rilette prima di sovrascriverle. */
async function dateSalvate(id: string, visibileDal: string | null): Promise<DatePromo> {
  const promo = await ServerCall.get<PromoResponseDTO>(`/promo/${id}`);
  return {
    dal: giornoDiRoma(String(promo.validita_dal)),
    al: giornoDiRoma(String(promo.validita_al)),
    consegna: promo.data_scadenza ? giornoDiRoma(String(promo.data_scadenza)) : null,
    visibileDal,
  };
}

const messaggio = (errore: unknown) => (errore instanceof Error && errore.message ? errore.message : "La promozione non è stata aggiornata.");

export function useModificheDate() {
  const queryClient = useQueryClient();
  // Le modifiche e, per Indietro, com'erano prima di ogni cambio
  const [stato, setStato] = useState<{ modifiche: ReadonlyMap<string, ModificaDate>; storia: ReadonlyArray<ReadonlyMap<string, ModificaDate>> }>({
    modifiche: new Map(),
    storia: [],
  });
  const { modifiche } = stato;
  /** Cambia le modifiche ricordando com'erano, per Indietro. */
  const setModifiche = useCallback((calcola: (prima: ReadonlyMap<string, ModificaDate>) => ReadonlyMap<string, ModificaDate>) => {
    setStato(prima => {
      const dopo = calcola(prima.modifiche);
      if (dopo === prima.modifiche) return prima;
      return { modifiche: dopo, storia: [...prima.storia.slice(-(PASSI_INDIETRO - 1)), prima.modifiche] };
    });
  }, []);
  // Il trascinamento in corso, applicato sopra le modifiche finché non si rilascia
  const [anteprima, setAnteprima] = useState<{ id: string; tipo: Trascinamento; giorni: number } | null>(null);
  const [inSalvataggio, setInSalvataggio] = useState(false);

  /** Le date da disegnare: quelle salvate, cambiate dalle modifiche e dal trascinamento in corso. */
  const dateDi = useCallback(
    (promo: PromoPianificazione): DatePromo => {
      const attuali = modifiche.get(promo.id)?.nuove ?? datePromo(promo);
      return anteprima?.id === promo.id ? applicaTrascinamento(attuali, anteprima.tipo, anteprima.giorni) : attuali;
    },
    [modifiche, anteprima]
  );

  const cambia = useCallback(
    (promo: PromoPianificazione, calcola: (date: DatePromo) => DatePromo) => {
    setModifiche(prima => {
      const esistente = prima.get(promo.id);
      const base = esistente?.base ?? datePromo(promo);
      const nuove = calcola(esistente?.nuove ?? base);
      // Un trascinamento che torna al punto di partenza non è un cambio
      if (stesseDate(nuove, esistente?.nuove ?? base)) return prima;
      const dopo = new Map(prima);
      if (stesseDate(base, nuove)) dopo.delete(promo.id);
      else
        dopo.set(promo.id, {
          id: promo.id,
          nome: promo.nome,
          base,
          nuove,
          volantiniPubblicati: conVolantiniPubblicati(promo),
          errore: null,
          cambiateDaAltri: esistente?.cambiateDaAltri ?? null,
        });
      return dopo;
    });
    },
    [setModifiche]
  );

  const trascina = useCallback(
    (promo: PromoPianificazione, tipo: Trascinamento, giorni: number) => {
      setAnteprima(null);
      cambia(promo, date => applicaTrascinamento(date, tipo, giorni));
    },
    [cambia]
  );

  const imposta = useCallback((promo: PromoPianificazione, campo: CampoData, giorno: string) => cambia(promo, date => impostaData(date, campo, giorno)), [cambia]);

  const annulla = useCallback(
    (id?: string) => {
      setAnteprima(null);
      setModifiche(prima => {
        if (prima.size === 0 || (id !== undefined && !prima.has(id))) return prima;
        if (id === undefined) return new Map();
        const dopo = new Map(prima);
        dopo.delete(id);
        return dopo;
      });
    },
    [setModifiche]
  );

  /** Torna allo stato prima dell'ultimo cambio (trascinamento, data scritta, annullamento). */
  const indietro = useCallback(() => {
    setAnteprima(null);
    setStato(prima => (prima.storia.length === 0 ? prima : { modifiche: prima.storia[prima.storia.length - 1], storia: prima.storia.slice(0, -1) }));
  }, []);

  /** Accetta le date cambiate da altri come nuova base: il prossimo salvataggio sovrascrive solo le date cambiate qui. */
  const accettaCambiDiAltri = useCallback(
    (id: string) => {
      setModifiche(prima => {
        const modifica = prima.get(id);
        if (!modifica?.cambiateDaAltri) return prima;
        const dopo = new Map(prima);
        dopo.set(id, { ...modifica, base: { ...modifica.cambiateDaAltri, visibileDal: modifica.base.visibileDal }, cambiateDaAltri: null });
        return dopo;
      });
    },
    [setModifiche]
  );

  /** Salva le modifiche una promozione alla volta; quelle non salvate restano, con il motivo. */
  const salva = useCallback(async (): Promise<EsitoSalvataggio> => {
    setInSalvataggio(true);
    const esito: EsitoSalvataggio = { salvate: [], avvisi: [], nonSalvate: 0 };
    const restanti = new Map<string, ModificaDate>();
    try {
      for (const modifica of modifiche.values()) {
        try {
          const salvate = await dateSalvate(modifica.id, modifica.base.visibileDal);
          if (!stesseDate(salvate, modifica.base)) {
            restanti.set(modifica.id, { ...modifica, errore: null, cambiateDaAltri: salvate });
            esito.nonSalvate += 1;
            continue;
          }
          const risposta = await ServerCall.put<{ avvisi?: string[] }>(`/promo/${modifica.id}`, datiAggiornamento(modifica.base, modifica.nuove));
          esito.salvate.push(modifica.nome);
          for (const avviso of risposta?.avvisi ?? []) esito.avvisi.push(`${modifica.nome}: ${avviso}`);
        } catch (errore) {
          restanti.set(modifica.id, { ...modifica, errore: messaggio(errore) });
          esito.nonSalvate += 1;
        }
      }
    } finally {
      // Si rilegge prima di togliere le modifiche salvate, così le barre non tornano indietro per un attimo
      if (esito.salvate.length > 0) await queryClient.invalidateQueries({ queryKey: ["produzione"] }).catch(() => undefined);
      // Dopo il salvataggio Indietro riparte da qui: non riporta date già salvate
      setStato({ modifiche: restanti, storia: [] });
      setInSalvataggio(false);
    }
    return esito;
  }, [modifiche, queryClient]);

  const elenco = useMemo(() => [...modifiche.values()], [modifiche]);

  return {
    modifiche,
    elenco,
    inSalvataggio,
    dateDi,
    anteprima: setAnteprima,
    trascina,
    imposta,
    annulla,
    indietro,
    puoTornareIndietro: stato.storia.length > 0,
    accettaCambiDiAltri,
    salva,
  };
}
