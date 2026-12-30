import { STILE_PREDEFINITO } from "../../../../lib/sitoWeb/tipi.js";
import { datoDellaRiga, numeroStampato, type RigaReferenza } from "../../utils/referenzaStampata.js";
import type { SitoWebAgenzia } from "../types.js";
import { insightVolantinoConadCno } from "./insight-volantino.js";

/*
 * Il sito delle offerte per CONAD CNO: lo stile di partenza e le meccaniche di Edro21 (AgenziaLib/Edro21.cs)
 * il cui prezzo, scritto da solo, ingannerebbe. Il nome arriva dalla combinazione di Istanta o, nello
 * storico, dalla meccanica del listino.
 */

const N_PER_M = /(^|_)NM_/i;
const N_PER_M_SCRITTA = /^(\d+)\s*x\s*(\d+)$/i;
const DUE_PEZZI = /^2xTP/i;
const SECONDO_PEZZO = /^50sulSecondo/i;
/** Senza _ALL il box stampa solo la percentuale: i prezzi li toglie Edro21. */
const SOLA_PERCENTUALE = /^PERCENTO_(MM|FID)(?!_ALL)/i;

const pezzi = (riga: RigaReferenza, campo: string): number => numeroStampato(datoDellaRiga(riga, campo)) ?? 0;

function meccanicaIncerta(riga: RigaReferenza): { etichetta: string | null } | null {
  const meccanica = (riga.meccanica?.trim() || datoDellaRiga(riga, "meccanica")) ?? "";
  // I pezzi delle meccaniche con la carta stanno in campi loro
  const tipo = /_FID/i.test(meccanica) ? "fid" : "MM";
  const presi = pezzi(riga, `N_${tipo}`);
  const pagati = pezzi(riga, `M_${tipo}`);

  const scritta = N_PER_M_SCRITTA.exec(meccanica);
  if (scritta) return { etichetta: `${scritta[1]}x${scritta[2]}` };
  if (N_PER_M.test(meccanica)) return { etichetta: presi > pagati && pagati > 0 ? `${presi}x${pagati}` : null };
  if (DUE_PEZZI.test(meccanica)) return { etichetta: presi > 1 ? `${presi} pezzi` : null };
  if (SECONDO_PEZZO.test(meccanica)) return { etichetta: "50% sul secondo" };
  if (SOLA_PERCENTUALE.test(meccanica)) return { etichetta: null };
  return null;
}

export const sitoWebConadCno: SitoWebAgenzia = {
  // Il colore del report degli insight, l'unico dell'insegna che c'e' qui
  stile: {
    ...STILE_PREDEFINITO,
    marchio: insightVolantinoConadCno.palette?.primario ?? STILE_PREDEFINITO.marchio,
    prezzo: insightVolantinoConadCno.palette?.primario ?? STILE_PREDEFINITO.prezzo,
    fascia: "arco",
    accento: insightVolantinoConadCno.palette?.accento ?? STILE_PREDEFINITO.accento,
  },
  meccanicaIncerta,
};
