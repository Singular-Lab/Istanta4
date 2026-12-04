import type { VolantinoDaCorreggere } from "../../../lib/correzioneVolantino/tipi";
import { nomeVolantino } from "../../../lib/insightVolantino/nome";

/** Il titolo della pagina quando il volantino non c'è ancora, o non ha nessun nome. */
export const TITOLO_PREDEFINITO = "Correzione del volantino";

/**
 * Il nome del volantino da correggere: lo stesso della pagina e del breadcrumb. Il nome leggibile
 * (insegna e area, o la promozione), altrimenti il titolo del kit.
 */
export const titoloDelVolantino = (kit: Pick<VolantinoDaCorreggere["kit"], "canale" | "area" | "nomePromo" | "titolo">): string =>
  nomeVolantino({ insegna: kit.canale, area: kit.area, promo: kit.nomePromo }) ?? kit.titolo ?? TITOLO_PREDEFINITO;
