import { useStatoQuery } from "@/components/PuntiVendita/breadcrumb";
import { titoloDelVolantino } from "@/pages/CorrezioneVolantino/titolo";
import { chiaveVolantinoDaCorreggere } from "@/query/correzioneVolantino";
import type { VolantinoDaCorreggere } from "../../../lib/correzioneVolantino/tipi";

/**
 * Breadcrumb della correzione di un volantino (/sistema/correzione-volantini/:idKit): il nome del
 * volantino, lo stesso del titolo della pagina, al posto dell'id del kit abbreviato. Dai dati che la
 * pagina ha già chiesto: il breadcrumb non fa richieste sue, e finché i dati non ci sono resta l'id.
 */

const decodifica = (segmento: string) => {
  try {
    return decodeURIComponent(segmento);
  } catch {
    return segmento;
  }
};

/** L'etichetta dell'ultima voce, o null: fuori dalla pagina della correzione o senza dati in cache. */
export function useEtichettaCorrezioneVolantino(segmenti: string[]): string | null {
  const [radice, sezione, id] = segmenti;
  const idKit = radice === "sistema" && sezione === "correzione-volantini" && id && segmenti.length === 3 ? decodifica(id) : null;
  const stato = useStatoQuery(idKit ? chiaveVolantinoDaCorreggere(idKit) : null);
  const volantino = stato?.data as VolantinoDaCorreggere | undefined;
  return idKit && volantino ? titoloDelVolantino(volantino.kit) : null;
}
