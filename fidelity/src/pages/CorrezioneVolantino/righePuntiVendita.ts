import { formatNumero } from "@/utils/format";
import { CAMPI_RIGA_PUNTO_VENDITA, type RigaPuntoVenditaDaCorreggere } from "../../../lib/correzioneVolantino/tipi";

/*
 * Riepilogo e filtri della lista dei punti vendita del volantino (scheda Punti vendita). Funzioni
 * pure: la scheda le usa sulle righe già ordinate per posizione, e l'ordine resta quello.
 */

export type FiltroCollegamento = "tutte" | "da-collegare" | "collegate";

/** Una riga è collegata quando il server l'ha abbinata a un punto vendita dell'anagrafica. */
export const rigaCollegata = (riga: Pick<RigaPuntoVenditaDaCorreggere, "idPuntoVendita">): boolean => Boolean(riga.idPuntoVendita);

const quanteRighe = (numero: number): string => `${formatNumero(numero)} ${numero === 1 ? "riga" : "righe"}`;

/**
 * Quante righe ha la lista e quante sono collegate: "102 righe, 1 collegata a un punto vendita",
 * "1 riga, nessuna collegata", "3 righe, tutte collegate".
 */
export function riepilogoRighe(righe: readonly RigaPuntoVenditaDaCorreggere[]): string {
  const totale = righe.length;
  if (totale === 0) return "Nessuna riga";
  const collegate = righe.filter(rigaCollegata).length;
  if (collegate === 0) return `${quanteRighe(totale)}, nessuna collegata`;
  if (collegate === totale) return totale === 1 ? "1 riga, collegata a un punto vendita" : `${quanteRighe(totale)}, tutte collegate`;
  return `${quanteRighe(totale)}, ${formatNumero(collegate)} ${collegate === 1 ? "collegata" : "collegate"} a un punto vendita`;
}

/** Testo confrontabile: minuscolo e senza accenti ("Forlì" si trova con "forli"). */
const normalizza = (testo: string): string => testo.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("it");

/** Dove si cerca: il testo stampato, i campi letti dal testo e il nome del punto vendita collegato. */
const testoDellaRiga = (riga: RigaPuntoVenditaDaCorreggere): string =>
  normalizza([riga.riga, ...CAMPI_RIGA_PUNTO_VENDITA.map(campo => riga[campo]), riga.nomePuntoVendita].filter(Boolean).join("\n"));

const soddisfaFiltro = (riga: RigaPuntoVenditaDaCorreggere, filtro: FiltroCollegamento): boolean =>
  filtro === "tutte" || (filtro === "collegate") === rigaCollegata(riga);

/**
 * Le righe del filtro di collegamento che contengono ogni parola cercata, in qualunque campo, senza
 * badare a maiuscole e accenti. Senza testo, tutte quelle del filtro.
 */
export function filtraRighe<T extends RigaPuntoVenditaDaCorreggere>(righe: readonly T[], filtro: FiltroCollegamento, testo: string): T[] {
  const parole = normalizza(testo).split(/\s+/).filter(Boolean);
  return righe.filter(riga => {
    if (!soddisfaFiltro(riga, filtro)) return false;
    if (parole.length === 0) return true;
    const testoRiga = testoDellaRiga(riga);
    return parole.every(parola => testoRiga.includes(parola));
  });
}

/** Quante righe mostra ogni filtro di collegamento: i numeri accanto alle sue opzioni. */
export function conteggiRighe(righe: readonly RigaPuntoVenditaDaCorreggere[]): Record<FiltroCollegamento, number> {
  const collegate = righe.filter(rigaCollegata).length;
  return { tutte: righe.length, "da-collegare": righe.length - collegate, collegate };
}
