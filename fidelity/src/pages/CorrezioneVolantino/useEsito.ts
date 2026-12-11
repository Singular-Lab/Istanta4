import { useNotification } from "@/context/NotificationContext";
import { eConflitto } from "@/query/correzioneVolantino";
import { useMemo } from "react";
import { CODICE_KIT_NON_PUBBLICATO } from "../../../lib/correzioneVolantino/tipi";

const messaggioDi = (errore: unknown): string =>
  errore instanceof Error && errore.message ? errore.message : "Errore del server";

/** Il 409 del server per un volantino che non è (più) pubblicato: si correggono solo quelli. */
export const kitNonPubblicato = (errore: unknown): boolean => (errore as { code?: unknown } | null)?.code === CODICE_KIT_NON_PUBBLICATO;

/**
 * Le notifiche dell'esito di una correzione. Un 409 vuol dire che il volantino è cambiato nel
 * frattempo (una nuova sincronizzazione o un'altra correzione): i dati sono già stati riletti e
 * la correzione va rifatta su quelli; se il volantino non è più pubblicato, la pagina riletta lo
 * mostra in sola lettura.
 */
export function useEsito() {
  const { notifica } = useNotification();
  return useMemo(
    () => ({
      riuscito: (titolo: string, dettaglio?: string) => notifica.successo(titolo, dettaglio),
      fallito: (titolo: string, errore: unknown) => {
        if (kitNonPubblicato(errore)) {
          notifica.avviso("Si correggono solo i volantini pubblicati", "Il volantino non è più pubblicato: la pagina lo mostra in sola lettura.");
          return;
        }
        if (eConflitto(errore)) {
          notifica.avviso("Il volantino è cambiato nel frattempo", "Una nuova sincronizzazione o un'altra correzione: i dati sono stati ricaricati. Controlla e riprova.");
          return;
        }
        notifica.errore(titolo, messaggioDi(errore));
      },
    }),
    [notifica]
  );
}
