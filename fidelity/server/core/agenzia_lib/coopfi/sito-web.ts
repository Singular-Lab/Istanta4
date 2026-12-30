import { STILE_PREDEFINITO } from "../../../../lib/sitoWeb/tipi.js";
import { datoDellaRiga, testoStampato, type RigaReferenza } from "../../utils/referenzaStampata.js";
import type { SitoWebAgenzia } from "../types.js";
import { insightVolantinoCoopFirenze } from "./insight-volantino.js";

/*
 * Il sito delle offerte per Coop Firenze: lo stile di partenza, i box il cui prezzo, scritto da solo,
 * ingannerebbe e lo stile dei pezzi massimi (AgenziaLib/Coopfi.cs).
 */

/** Il prezzo di questi box vale solo insieme a cio' che il box stampa accanto. */
const BOX_INCERTI: Readonly<Record<string, string>> = {
  "BOX_1+1": "1+1",
  // Il prezzo e' gia' tolto dei punti da spendere
  BOX_SPENDIPUNTI: "Spendi punti",
  BOX_ESCLUSIVA_SOCI: "Esclusiva soci",
};

/** L'1+1 sta anche nel box normale: lo dicono la meccanica o il riquadro "1+1". */
const conUnoPiuUno = (riga: RigaReferenza): boolean =>
  [riga.meccanica, datoDellaRiga(riga, "meccanica")].some(meccanica => meccanica?.trim().toUpperCase() === "MXN")
  || (Array.isArray(riga.compiled_fields) && riga.compiled_fields.some((campo: { content?: unknown } | null) => testoStampato(campo?.content) === "1+1"));

export const sitoWebCoopFirenze: SitoWebAgenzia = {
  // Il colore del report degli insight, l'unico dell'insegna che c'e' qui
  stile: {
    ...STILE_PREDEFINITO,
    marchio: insightVolantinoCoopFirenze.palette?.primario ?? STILE_PREDEFINITO.marchio,
    prezzo: insightVolantinoCoopFirenze.palette?.primario ?? STILE_PREDEFINITO.prezzo,
    fascia: "diritta",
    accento: insightVolantinoCoopFirenze.palette?.accento ?? STILE_PREDEFINITO.accento,
  },
  meccanicaIncerta: (riga) => {
    const etichetta = BOX_INCERTI[(riga.codice_box ?? "").trim().toUpperCase()] ?? (conUnoPiuUno(riga) ? "1+1" : undefined);
    return etichetta === undefined ? null : { etichetta };
  },
  // MAX_PEZZI e le sue varianti per tipo di box: "MAX 2 PEZZI PER CARTA SOCIO"
  stiliCondizioni: /^MAX_PEZZI/i,
};
