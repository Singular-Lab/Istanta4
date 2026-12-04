import { describe, expect, it } from "vitest";
import { applicaModifiche } from "../../../lib/correzioneVolantino/campi";
import type { CampiReferenza } from "../../../lib/correzioneVolantino/tipi";
import {
  bozzaDaCampi,
  datoCambiato,
  fonteDato,
  fonteVoce,
  fraLeFonti,
  modificheDellaBozza,
  nessunaModifica,
  numeroModifiche,
  problemaDellaBozza,
  voceCambiata,
  type BozzaCampi,
} from "./bozzaCampi";

const CAMPI: CampiReferenza = {
  data_fields: { nome: "Mozzarella", prezzo: 1.99, sottocosto: false, nota: null, prodotti: [{ ean: "800" }] },
  compiled_fields: [
    { label_name: "Prezzo", content: "1,99" },
    { paragraph_name: "Descrizione", content: "Mozzarella 125 g" },
  ],
  meccanica: "sconto",
  foto: ["guid-1"],
  foto_extra: [],
  group_elements: [],
};

const conDato = (bozza: BozzaCampi, chiave: string, testo: string): BozzaCampi => ({
  ...bozza,
  dati: bozza.dati.map(voce => (voce.chiave === chiave ? { ...voce, testo } : voce)),
});

describe("bozza dei campi della riga", () => {
  it("senza modifiche non si manda niente", () => {
    const bozza = bozzaDaCampi(CAMPI);
    const modifiche = modificheDellaBozza(CAMPI, bozza);
    expect(modifiche).toEqual({});
    expect(nessunaModifica(modifiche)).toBe(true);
    expect(applicaModifiche(CAMPI, modifiche).cambiate).toBe(false);
  });

  it("si mandano solo le chiavi toccate, col tipo dell'originale: un numero resta un numero, anche con la virgola", () => {
    const bozza = conDato(conDato(bozzaDaCampi(CAMPI), "prezzo", "2,49"), "nome", "Mozzarella di bufala");
    const modifiche = modificheDellaBozza(CAMPI, bozza);
    expect(modifiche).toEqual({ data_fields: { imposta: { prezzo: 2.49, nome: "Mozzarella di bufala" } } });
    const esito = applicaModifiche(CAMPI, modifiche);
    // Le altre chiavi, anche quelle complesse che l'editor non tocca, restano com'erano
    expect(esito.colonne.data_fields).toEqual({ ...CAMPI.data_fields, prezzo: 2.49, nome: "Mozzarella di bufala" });
  });

  it("un valore complesso non si modifica; uno vuoto lasciato vuoto resta vuoto; un sì/no resta tale", () => {
    let bozza = bozzaDaCampi(CAMPI);
    expect(bozza.dati.find(voce => voce.chiave === "prodotti")?.tipo).toBe("complesso");
    bozza = conDato(bozza, "sottocosto", "true");
    expect(modificheDellaBozza(CAMPI, bozza)).toEqual({ data_fields: { imposta: { sottocosto: true } } });
    bozza = conDato(bozzaDaCampi(CAMPI), "nota", "");
    expect(modificheDellaBozza(CAMPI, bozza)).toEqual({});
  });

  it("togliere una chiave e aggiungerne una nuova", () => {
    const bozza = bozzaDaCampi(CAMPI);
    const modificata: BozzaCampi = {
      ...bozza,
      dati: [
        ...bozza.dati.map(voce => (voce.chiave === "nota" ? { ...voce, rimossa: true } : voce)),
        { id: "nuovo", chiave: " formato ", esistente: false, tipo: "testo", originale: null, testo: "125 g", rimossa: false },
      ],
    };
    const modifiche = modificheDellaBozza(CAMPI, modificata);
    expect(modifiche).toEqual({ data_fields: { imposta: { formato: "125 g" }, togli: ["nota"] } });
    expect(problemaDellaBozza(modificata, modifiche)).toBeNull();
  });

  it("una chiave nuova uguale a una che c'è già, o senza nome ma con un valore, non si manda", () => {
    const bozza = bozzaDaCampi(CAMPI);
    const doppia: BozzaCampi = {
      ...bozza,
      dati: [...bozza.dati, { id: "nuovo", chiave: "prezzo", esistente: false, tipo: "testo", originale: null, testo: "3", rimossa: false }],
    };
    expect(problemaDellaBozza(doppia, modificheDellaBozza(CAMPI, doppia))).toBe('Il campo "prezzo" c\'è già');
    const senzaNome: BozzaCampi = {
      ...bozza,
      dati: [...bozza.dati, { id: "nuovo", chiave: " ", esistente: false, tipo: "testo", originale: null, testo: "3", rimossa: false }],
    };
    expect(problemaDellaBozza(senzaNome, modificheDellaBozza(CAMPI, senzaNome))).toBe("Scrivi il nome del campo nuovo");
  });

  it("le voci compilate: testo nuovo per indice e voci nuove in fondo", () => {
    const bozza = bozzaDaCampi(CAMPI);
    const modificata: BozzaCampi = {
      ...bozza,
      voci: [
        { ...bozza.voci[0], testo: "2,49" },
        bozza.voci[1],
        { indice: null, label_name: "Sconto", paragraph_name: "", testoOriginale: "", testo: "-20%", complessa: false },
      ],
    };
    const modifiche = modificheDellaBozza(CAMPI, modificata);
    expect(modifiche).toEqual({
      compiled_fields: { modifica: [{ indice: 0, content: "2,49" }], aggiungi: [{ label_name: "Sconto", content: "-20%" }] },
    });
    expect(applicaModifiche(CAMPI, modifiche).colonne.compiled_fields).toHaveLength(3);
  });

  it("meccanica e foto si mandano solo se cambiano", () => {
    const bozza = { ...bozzaDaCampi(CAMPI), meccanica: "sottocosto", foto: ["guid-1", "guid-2"] };
    expect(modificheDellaBozza(CAMPI, bozza)).toEqual({ meccanica: "sottocosto", foto: ["guid-1", "guid-2"] });
    expect(modificheDellaBozza(CAMPI, { ...bozza, meccanica: "sconto", foto: ["guid-1"] })).toEqual({});
  });

  it("data_fields scritto come testo JSON si legge come oggetto", () => {
    const campi = { ...CAMPI, data_fields: JSON.stringify({ nome: "Latte" }) as unknown as Record<string, unknown> };
    const bozza = bozzaDaCampi(campi);
    expect(bozza.dati.map(voce => voce.chiave)).toEqual(["nome"]);
    expect(modificheDellaBozza(campi, conDato(bozza, "nome", "Latte intero"))).toEqual({ data_fields: { imposta: { nome: "Latte intero" } } });
  });

  it("una fonte della lettura evidenzia la sua voce, anche quando indica un sottocampo", () => {
    const fonti = new Set(["data_fields.prezzo.valore", "compiled_fields[1]"]);
    expect(fraLeFonti(fonti, fonteDato("prezzo"))).toBe(true);
    expect(fraLeFonti(fonti, fonteDato("prezzo_barrato"))).toBe(false);
    expect(fraLeFonti(fonti, fonteVoce(1))).toBe(true);
    expect(fraLeFonti(fonti, fonteVoce(0))).toBe(false);
  });
});

describe("modifiche da salvare: quante e quali", () => {
  it("una bozza appena aperta non ha niente da salvare, e nessun campo è segnato", () => {
    const bozza = bozzaDaCampi(CAMPI);
    expect(numeroModifiche(modificheDellaBozza(CAMPI, bozza))).toBe(0);
    expect(bozza.dati.some(datoCambiato)).toBe(false);
    expect(bozza.voci.some(voceCambiata)).toBe(false);
  });

  it("ogni campo impostato o tolto, ogni testo, la meccanica e le foto contano uno", () => {
    const bozza = bozzaDaCampi(CAMPI);
    const cambiata: BozzaCampi = {
      ...bozza,
      dati: [
        ...bozza.dati.map(voce => (voce.chiave === "nome" ? { ...voce, testo: "Mozzarella light" } : voce.chiave === "nota" ? { ...voce, rimossa: true } : voce)),
        { id: "nuovo", chiave: "reparto", esistente: false, tipo: "testo", originale: null, testo: "29", rimossa: false },
      ],
      voci: bozza.voci.map(voce => (voce.indice === 0 ? { ...voce, testo: "1,49" } : voce)),
      meccanica: "taglio prezzo",
      foto: ["guid-1", "guid-2"],
    };
    // nome e reparto impostati, nota tolta, un testo, la meccanica, le foto
    expect(numeroModifiche(modificheDellaBozza(CAMPI, cambiata))).toBe(6);
    expect(cambiata.dati.filter(datoCambiato).map(voce => voce.chiave)).toEqual(["nome", "nota", "reparto"]);
    expect(cambiata.voci.filter(voceCambiata).map(voce => voce.indice)).toEqual([0]);
  });

  it("un numero riscritto uguale, anche con la virgola, non è una modifica; un campo nuovo vuoto nemmeno", () => {
    const bozza = bozzaDaCampi(CAMPI);
    const prezzo = bozza.dati.find(voce => voce.chiave === "prezzo")!;
    expect(datoCambiato({ ...prezzo, testo: "1,99" })).toBe(false);
    expect(datoCambiato({ ...prezzo, testo: "2,10" })).toBe(true);
    expect(datoCambiato({ id: "n", chiave: " ", esistente: false, tipo: "testo", originale: null, testo: "", rimossa: false })).toBe(false);
  });
});

