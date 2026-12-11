import { datiComeOggetto, problemaDelleModifiche } from "../../../lib/correzioneVolantino/campi";
import type { CampiReferenza, ModificaCampi } from "../../../lib/correzioneVolantino/tipi";

/**
 * La bozza dei campi grezzi di una riga, come la modifica l'editor della pagina, e le modifiche da
 * mandare al server: solo le chiavi toccate (spec correzione-volantino, "non cancellare tutto").
 * Funzioni pure.
 */

/** Il tipo del valore originale: decide il campo dell'editor e il tipo del valore salvato. */
export type TipoValore = "testo" | "numero" | "booleano" | "vuoto" | "complesso";

export interface VoceDato {
  /** Identifica la voce nell'editor, anche mentre se ne scrive la chiave. */
  id: string;
  chiave: string;
  /** La chiave c'era nella riga: se ne cambia il valore o si toglie; la chiave non si riscrive. */
  esistente: boolean;
  tipo: TipoValore;
  /** Il valore com'era nella riga (per le voci esistenti). */
  originale: unknown;
  testo: string;
  rimossa: boolean;
}

export interface VoceCompilata {
  /** Indice in compiled_fields; null per una voce nuova, in fondo. */
  indice: number | null;
  label_name: string;
  paragraph_name: string;
  testoOriginale: string;
  testo: string;
  /** Il contenuto non è un testo: si mostra e non si modifica. */
  complessa: boolean;
}

export interface BozzaCampi {
  dati: VoceDato[];
  voci: VoceCompilata[];
  meccanica: string;
  foto: string[];
}

export function tipoDi(valore: unknown): TipoValore {
  if (valore === null || valore === undefined) return "vuoto";
  if (typeof valore === "string") return "testo";
  if (typeof valore === "number") return "numero";
  if (typeof valore === "boolean") return "booleano";
  return "complesso";
}

/** Il valore come si mostra nel campo dell'editor. */
export function testoDi(valore: unknown): string {
  if (valore === null || valore === undefined) return "";
  if (typeof valore === "string") return valore;
  if (typeof valore === "number" || typeof valore === "boolean") return String(valore);
  return JSON.stringify(valore, null, 2);
}

const testoBreve = (valore: unknown): string => (typeof valore === "string" ? valore : "");

export function bozzaDaCampi(campi: CampiReferenza): BozzaCampi {
  const { dati } = datiComeOggetto(campi.data_fields);
  const compilati = Array.isArray(campi.compiled_fields) ? campi.compiled_fields : [];
  return {
    dati: Object.entries(dati).map(([chiave, valore], posto) => ({
      id: `dato-${posto}`,
      chiave,
      esistente: true,
      tipo: tipoDi(valore),
      originale: valore,
      testo: testoDi(valore),
      rimossa: false,
    })),
    voci: compilati.map((voce, indice) => {
      const contenuto = voce && typeof voce === "object" ? (voce as Record<string, unknown>).content : undefined;
      const complessa = contenuto !== undefined && contenuto !== null && typeof contenuto !== "string";
      const testo = testoDi(contenuto);
      return {
        indice,
        label_name: testoBreve((voce as Record<string, unknown> | null)?.label_name),
        paragraph_name: testoBreve((voce as Record<string, unknown> | null)?.paragraph_name),
        testoOriginale: testo,
        testo,
        complessa,
      };
    }),
    meccanica: typeof campi.meccanica === "string" ? campi.meccanica : "",
    foto: Array.isArray(campi.foto) ? campi.foto.filter((guid): guid is string => typeof guid === "string") : [],
  };
}

/**
 * Il valore della voce col tipo dell'originale: un numero resta un numero se il testo lo è ancora
 * (anche con la virgola), un sì/no resta tale, un campo vuoto lasciato vuoto resta vuoto.
 */
export function valoreDellaVoce(voce: Pick<VoceDato, "tipo" | "testo" | "originale">): unknown {
  switch (voce.tipo) {
    case "numero": {
      const pulito = voce.testo.trim();
      if (pulito === "") return null;
      const numero = Number(pulito.replace(",", "."));
      return Number.isFinite(numero) ? numero : voce.testo;
    }
    case "booleano":
      return voce.testo === "true";
    case "vuoto":
      return voce.testo === "" ? null : voce.testo;
    case "complesso":
      return voce.originale;
    default:
      return voce.testo;
  }
}

const uguali = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Le modifiche della bozza rispetto ai campi da cui è partita: solo ciò che è cambiato. */
export function modificheDellaBozza(campi: CampiReferenza, bozza: BozzaCampi): ModificaCampi {
  const { dati } = datiComeOggetto(campi.data_fields);
  const imposta: Record<string, unknown> = {};
  const togli: string[] = [];
  for (const voce of bozza.dati) {
    if (voce.esistente) {
      if (voce.rimossa) {
        togli.push(voce.chiave);
        continue;
      }
      if (voce.tipo === "complesso") continue;
      const valore = valoreDellaVoce(voce);
      if (!uguali(valore, dati[voce.chiave])) imposta[voce.chiave] = valore;
      continue;
    }
    const chiave = voce.chiave.trim();
    if (voce.rimossa || chiave === "") continue;
    imposta[chiave] = voce.testo;
  }

  const modifiche: ModificaCampi = {};
  if (Object.keys(imposta).length > 0 || togli.length > 0) {
    modifiche.data_fields = {
      ...(Object.keys(imposta).length > 0 ? { imposta } : {}),
      ...(togli.length > 0 ? { togli } : {}),
    };
  }

  const modifica = bozza.voci
    .filter((voce): voce is VoceCompilata & { indice: number } => voce.indice !== null && !voce.complessa && voce.testo !== voce.testoOriginale)
    .map(voce => ({ indice: voce.indice, content: voce.testo }));
  const aggiungi = bozza.voci
    .filter(voce => voce.indice === null && (voce.testo.trim() !== "" || voce.label_name.trim() !== "" || voce.paragraph_name.trim() !== ""))
    .map(voce => ({
      ...(voce.label_name.trim() ? { label_name: voce.label_name.trim() } : {}),
      ...(voce.paragraph_name.trim() ? { paragraph_name: voce.paragraph_name.trim() } : {}),
      content: voce.testo,
    }));
  if (modifica.length > 0 || aggiungi.length > 0) {
    modifiche.compiled_fields = {
      ...(modifica.length > 0 ? { modifica } : {}),
      ...(aggiungi.length > 0 ? { aggiungi } : {}),
    };
  }

  if (bozza.meccanica !== (typeof campi.meccanica === "string" ? campi.meccanica : "")) modifiche.meccanica = bozza.meccanica;
  const fotoAttuali = Array.isArray(campi.foto) ? campi.foto : [];
  if (!uguali(bozza.foto, fotoAttuali)) modifiche.foto = [...bozza.foto];
  return modifiche;
}

export const nessunaModifica = (modifiche: ModificaCampi): boolean => Object.keys(modifiche).length === 0;

/**
 * Quante correzioni porta la bozza, per la barra di salvataggio: ogni campo dati impostato o tolto,
 * ogni testo cambiato o aggiunto, la meccanica e le foto contano uno ciascuno.
 */
export function numeroModifiche(modifiche: ModificaCampi): number {
  const dati = modifiche.data_fields;
  const testi = modifiche.compiled_fields;
  return (
    Object.keys(dati?.imposta ?? {}).length +
    (dati?.togli?.length ?? 0) +
    (testi?.modifica?.length ?? 0) +
    (testi?.aggiungi?.length ?? 0) +
    (modifiche.meccanica !== undefined ? 1 : 0) +
    (modifiche.foto !== undefined ? 1 : 0)
  );
}

/** Il campo dati porta una correzione: valore cambiato, tolto, o campo nuovo con un nome o un valore. */
export function datoCambiato(voce: VoceDato): boolean {
  if (!voce.esistente) return !voce.rimossa && (voce.chiave.trim() !== "" || voce.testo.trim() !== "");
  if (voce.rimossa) return true;
  if (voce.tipo === "complesso") return false;
  return !uguali(valoreDellaVoce(voce), voce.originale);
}

/** Il testo impaginato porta una correzione: testo cambiato, o voce nuova. */
export const voceCambiata = (voce: VoceCompilata): boolean => voce.indice === null || (!voce.complessa && voce.testo !== voce.testoOriginale);

/** Null se la bozza si può mandare, altrimenti cosa correggere. */
export function problemaDellaBozza(bozza: BozzaCampi, modifiche: ModificaCampi): string | null {
  const presenti = new Set(bozza.dati.filter(voce => voce.esistente && !voce.rimossa).map(voce => voce.chiave));
  for (const voce of bozza.dati) {
    if (voce.esistente || voce.rimossa) continue;
    const chiave = voce.chiave.trim();
    if (chiave === "") {
      if (voce.testo.trim() !== "") return "Scrivi il nome del campo nuovo";
      continue;
    }
    if (presenti.has(chiave)) return `Il campo "${chiave}" c'è già`;
    presenti.add(chiave);
  }
  return problemaDelleModifiche(modifiche);
}

/* ---------- Fonti della lettura ---------- */

/** Le fonti della lettura come le scrive il server: data_fields.<chiave>, compiled_fields[<indice>], meccanica, group_elements. */
export const fonteDato = (chiave: string): string => `data_fields.${chiave}`;
export const fonteVoce = (indice: number): string => `compiled_fields[${indice}]`;
export const FONTE_MECCANICA = "meccanica";
export const FONTE_FOTO = "foto";
export const FONTE_GRUPPO = "group_elements";

/** La voce dell'editor è fra le fonti evidenziate (anche un suo sottocampo, per esempio data_fields.prezzo.valore). */
export const fraLeFonti = (fonti: ReadonlySet<string>, fonte: string): boolean => {
  if (fonti.has(fonte)) return true;
  for (const voce of fonti) if (voce.startsWith(`${fonte}.`) || voce.startsWith(`${fonte}[`)) return true;
  return false;
};
