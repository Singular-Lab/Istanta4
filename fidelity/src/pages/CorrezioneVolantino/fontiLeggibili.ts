import { FONTE_FOTO, FONTE_GRUPPO, FONTE_MECCANICA, type VoceCompilata } from "./bozzaCampi";

/**
 * Le fonti della lettura ("Come la legge Fidelity") scritte per chi corregge: il server le dà come
 * percorsi dei dati grezzi (data_fields.codice_referenza, compiled_fields[1], meccanica...), qui
 * diventano "campo codice_referenza", "testo prezzo", "meccanica". Dicono anche in quale scheda dei
 * campi sta la fonte, per portarci chi vuole correggerla.
 */

/** Le schede dei campi della riga. */
export type SchedaCampi = "dati" | "testi" | "altro";

type Voce = Pick<VoceCompilata, "indice" | "label_name" | "paragraph_name">;

const DATO = /^data_fields\.([^.[]+)/;
const TESTO = /^compiled_fields\[(\d+)\]/;

const nomeTesto = (indice: number, voci: readonly Voce[]): string => {
  const voce = voci.find(altra => altra.indice === indice);
  return voce?.label_name || voce?.paragraph_name || `${indice + 1}`;
};

/** Una fonte come si legge: "campo prezzo", "testo descrizione", "meccanica", "prodotti del gruppo". */
export function etichettaFonte(fonte: string, voci: readonly Voce[]): string {
  const dato = DATO.exec(fonte);
  if (dato) return `campo ${dato[1]}`;
  const testo = TESTO.exec(fonte);
  if (testo) return `testo ${nomeTesto(Number(testo[1]), voci)}`;
  if (fonte === FONTE_MECCANICA || fonte.startsWith(`${FONTE_MECCANICA}.`)) return "meccanica";
  if (fonte === FONTE_FOTO || fonte.startsWith(`${FONTE_FOTO}[`)) return "foto";
  if (fonte === FONTE_GRUPPO || fonte.startsWith(`${FONTE_GRUPPO}[`) || fonte.startsWith(`${FONTE_GRUPPO}.`)) return "prodotti del gruppo";
  return fonte;
}

/** Da dove viene un valore letto, in una riga: "da campo prezzo, testo prezzo"; senza fonti è calcolato. */
export function testoFonti(fonti: readonly string[], voci: readonly Voce[]): string {
  if (fonti.length === 0) return "calcolato";
  const etichette = [...new Set(fonti.map(fonte => etichettaFonte(fonte, voci)))];
  return `da ${etichette.join(", ")}`;
}

/** La scheda dei campi dove si corregge una fonte; null per i prodotti del gruppo, che non si correggono qui. */
export function schedaDellaFonte(fonte: string): SchedaCampi | null {
  if (DATO.test(fonte)) return "dati";
  if (TESTO.test(fonte)) return "testi";
  if (fonte.startsWith(FONTE_GRUPPO)) return null;
  if (fonte.startsWith(FONTE_MECCANICA) || fonte.startsWith(FONTE_FOTO)) return "altro";
  return null;
}

/** La prima scheda che contiene una delle fonti, per aprirla quando si chiede di vedere i campi di un valore. */
export function schedaDelleFonti(fonti: readonly string[]): SchedaCampi | null {
  for (const fonte of fonti) {
    const scheda = schedaDellaFonte(fonte);
    if (scheda) return scheda;
  }
  return null;
}

/** Il testo cercato in un nome o in un valore, senza badare a maiuscole e accenti. */
export function contieneTesto(testo: string, cercato: string): boolean {
  const normalizza = (valore: string) =>
    valore
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const ago = normalizza(cercato.trim());
  return ago === "" || normalizza(testo).includes(ago);
}
