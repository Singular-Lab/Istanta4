import type { EventoDelGiorno, RigaLineaDelTempo, VoceLegendaLineaDelTempo } from "@/components/LineaDelTempo";
import { formatNumero } from "@/utils/format";
import type { PromoCalendario } from "../../../lib/consultazione/calendarioPromo";
import { periodoBreve } from "../../../lib/pianificazione/lineaDelTempo";

/*
 * Regole della pagina Calendario promo (spec calendario-volantini): ogni promozione è una riga con
 * la barra della sua validità, piena se ha volantini pubblicati e grigia altrimenti; lo stato della
 * lavorazione non c'è, perché la Visualizzazione non lo vede, e le date si leggono soltanto.
 */

export const LEGENDA_CALENDARIO: VoceLegendaLineaDelTempo[] = [
  { segno: "validita", etichetta: "Valida, con volantini pubblicati" },
  { segno: "validita-neutra", etichetta: "Valida, volantini non ancora pubblicati" },
];

/** "3 volantini pubblicati", "1 volantino pubblicato", "Volantini non ancora pubblicati". */
export const testoVolantini = (numero: number): string =>
  numero === 0 ? "Volantini non ancora pubblicati" : numero === 1 ? "1 volantino pubblicato" : `${formatNumero(numero)} volantini pubblicati`;

/** Sotto il nome: la GDO (quando il calendario ne mostra più d'una), le date e i volantini pubblicati. */
export const sottotitoloCalendario = (promo: PromoCalendario): string =>
  [promo.nomeGdo, periodoBreve(promo.dal, promo.al), testoVolantini(promo.volantiniPubblicati)].filter(Boolean).join(", ");

/** La riga di una promozione: la barra della validità, piena con volantini pubblicati; il nome e la barra aprono il dettaglio a lato. */
export function rigaCalendario(promo: PromoCalendario): RigaLineaDelTempo {
  return {
    id: promo.id,
    titolo: promo.nome || "Promozione senza nome",
    sottotitolo: sottotitoloCalendario(promo),
    fasi: [{ tipo: promo.volantiniPubblicati > 0 ? "validita" : "validita-neutra", dal: promo.dal, al: promo.al, etichetta: "Valida" }],
  };
}

/** Le promozioni valide nel giorno. */
export const eventiDelGiornoCalendario = (promozioni: readonly PromoCalendario[], giorno: string): EventoDelGiorno[] =>
  promozioni
    .filter(promo => promo.dal <= giorno && giorno <= promo.al)
    .map(promo => ({ id: promo.id, nome: promo.nome || "Promozione senza nome", cosa: "Valida" }));
