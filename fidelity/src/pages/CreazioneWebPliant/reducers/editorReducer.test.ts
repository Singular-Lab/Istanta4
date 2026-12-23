import { describe, expect, it } from "vitest";
import { TIPO_PAGINA } from "../../../../lib/enums";
import type { PageLayoutItem } from "../../../../lib/types";
import { editorReducer, haModificheNonSalvate, statoIniziale, type AzioneEditor, type Contenuto, type EditorState } from "./editorReducer";

const blocco = (id: string, altro: object = {}) => ({ id, type: "text", content: { text: id }, parentId: "", ...altro }) as unknown as PageLayoutItem;

/** Pagina "Home" con a, b, c e la riga r che contiene r1; pagina "Offerte" vuota, collegata alla sitemap. */
const CONTENUTO: Contenuto = {
  pagine: [
    { id: "p1", nome: "Home", tipo: TIPO_PAGINA.HOMEPAGE, struttura: [blocco("a"), blocco("b"), blocco("c"), blocco("r", { type: "row", children: [blocco("r1", { parentId: "r" })] })] },
    { id: "p2", nome: "Offerte", tipo: TIPO_PAGINA.CATEGORIA, struttura: [] },
  ],
  sitemaps: [{ id: "s1", titolo: "Menu", pagine_collegate: [{ id: "p2", titolo: "Offerte" }], impostazioni_avanzate: {} }],
};

/** Applica le azioni a distanza di un secondo: ognuna è un passo a sé. */
const esegui = (stato: EditorState, ...azioni: AzioneEditor[]) =>
  azioni.reduce((attuale, azione, i) => editorReducer(attuale, { ...azione, quando: (i + 1) * 1000 }), stato);
const ordine = (stato: EditorState) => stato.pagine[stato.indicePagina].struttura.map((b) => b.id);

describe("editorReducer", () => {
  it("Annulla e Ripeti tornano al contenuto di prima e di dopo", () => {
    const modificato = esegui(statoIniziale(CONTENUTO), { type: "ELIMINA_BLOCCO", id: "b" }, { type: "ELIMINA_BLOCCO", id: "a" });
    expect(ordine(modificato)).toEqual(["c", "r"]);

    const annullato = esegui(modificato, { type: "ANNULLA" }, { type: "ANNULLA" });
    expect(annullato.pagine).toBe(CONTENUTO.pagine);
    expect(haModificheNonSalvate(annullato)).toBe(false);
    expect(ordine(esegui(annullato, { type: "RIPETI" }))).toEqual(["a", "c", "r"]);
  });

  it("una modifica dopo Annulla toglie ciò che si poteva ripetere", () => {
    const stato = esegui(statoIniziale(CONTENUTO), { type: "ELIMINA_BLOCCO", id: "b" }, { type: "ANNULLA" }, { type: "ELIMINA_BLOCCO", id: "c" });
    expect(stato.futuro).toEqual([]);
  });

  it("le modifiche ravvicinate allo stesso blocco sono un solo passo", () => {
    let stato = statoIniziale(CONTENUTO);
    ["x", "xy", "xyz"].forEach((text, i) => {
      stato = editorReducer(stato, { type: "AGGIORNA_CONTENUTO", id: "a", contenuto: { text } as PageLayoutItem["content"], quando: 1000 + i * 100 });
    });
    expect(stato.passato).toHaveLength(1);
    expect(editorReducer(stato, { type: "ANNULLA" }).pagine).toBe(CONTENUTO.pagine);
  });

  it("un contenuto uguale, la selezione e il cambio pagina non sono modifiche", () => {
    const stato = esegui(
      statoIniziale(CONTENUTO),
      { type: "AGGIORNA_CONTENUTO", id: "a", contenuto: { text: "a" } as PageLayoutItem["content"] },
      { type: "SELEZIONA_BLOCCO", id: "a" },
      { type: "SELEZIONA_PAGINA", indice: 1 }
    );
    expect(haModificheNonSalvate(stato)).toBe(false);
    expect(stato.passato).toEqual([]);
    expect(stato.idBlocco).toBeNull();
  });

  it("uno spostamento mette il blocco al posto del vicino, in su e in giù", () => {
    const stato = statoIniziale(CONTENUTO);
    expect(ordine(esegui(stato, { type: "SPOSTA_BLOCCO", id: "a", idVicino: "c" }))).toEqual(["b", "c", "a", "r"]);
    expect(ordine(esegui(stato, { type: "SPOSTA_BLOCCO", id: "c", idVicino: "a" }))).toEqual(["c", "a", "b", "r"]);
  });

  it("un blocco entra in una riga una volta sola; una riga non entra in se stessa", () => {
    const stato = statoIniziale(CONTENUTO);
    const dentro = esegui(stato, { type: "SPOSTA_NEL_CONTENITORE", id: "a", idContenitore: "r", indice: 1 });
    expect(ordine(dentro)).toEqual(["b", "c", "r"]);
    expect(dentro.pagine[0].struttura[2].children?.map((b) => [b.id, b.parentId])).toEqual([["r1", "r"], ["a", "r"]]);

    expect(esegui(stato, { type: "SPOSTA_NEL_CONTENITORE", id: "r", idContenitore: "r", indice: 0 }).pagine).toBe(CONTENUTO.pagine);
    expect(esegui(stato, { type: "SPOSTA_BLOCCO", id: "r", idVicino: "r1" }).pagine).toBe(CONTENUTO.pagine);
  });

  it("il nome nuovo di una pagina arriva anche nella sitemap", () => {
    const stato = esegui(statoIniziale(CONTENUTO), { type: "AGGIORNA_PAGINA", id: "p2", modifiche: { nome: "Promozioni" } });
    expect(stato.pagine[1].nome).toBe("Promozioni");
    expect(stato.sitemaps[0].pagine_collegate[0].titolo).toBe("Promozioni");
    expect(CONTENUTO.sitemaps[0].pagine_collegate[0].titolo).toBe("Offerte");
  });

  it("ciò che si cambia durante il salvataggio resta da salvare", () => {
    const inviato = esegui(statoIniziale(CONTENUTO), { type: "ELIMINA_BLOCCO", id: "a" });
    const contenuto = { pagine: inviato.pagine, sitemaps: inviato.sitemaps };
    expect(haModificheNonSalvate(esegui(inviato, { type: "SEGNA_SALVATO", contenuto }))).toBe(false);

    const cambiatoDopo = esegui(inviato, { type: "ELIMINA_BLOCCO", id: "b" }, { type: "SEGNA_SALVATO", contenuto });
    expect(haModificheNonSalvate(cambiatoDopo)).toBe(true);
  });
});
