import { describe, expect, it } from "vitest";
import { BLOCCHI_PREDEFINITI, CAPITOLO_SENZA_SCELTE, REGIA_VUOTA, VISIBILE_A_TUTTI, type Blocco, type Regia } from "../../../../lib/sitoWeb/regia/tipi";
import { unisci, unisciElenco, uguali } from "./unisci";

const regia = (modifica: Partial<Regia> = {}): Regia => ({ ...REGIA_VUOTA, ...modifica });
const blocco = (id: string, testo = "Testo"): Blocco => ({ id, tipo: "testo", titolo: "", testo, visibilita: VISIBILE_A_TUTTI });

describe("due persone sulla stessa regia", () => {
  it("restano le modifiche di tutte e due, quando toccano cose diverse", () => {
    const base = regia({ capitoli: { "g-1": CAPITOLO_SENZA_SCELTE } });
    const mie = regia({ forma: "festa", capitoli: { "g-1": { ...CAPITOLO_SENZA_SCELTE, nome: "Cantina" } } });
    const sue = regia({ fondo: "#112233", capitoli: { "g-1": { ...CAPITOLO_SENZA_SCELTE, forma: "vetrina" }, "g-2": CAPITOLO_SENZA_SCELTE } });

    expect(unisci(base, mie, sue)).toEqual(
      regia({ forma: "festa", fondo: "#112233", capitoli: { "g-1": { ...CAPITOLO_SENZA_SCELTE, nome: "Cantina", forma: "vetrina" }, "g-2": CAPITOLO_SENZA_SCELTE } })
    );
  });

  it("sullo stesso punto vince chi sta scrivendo", () => {
    expect(unisci(regia(), regia({ forma: "festa" }), regia({ forma: "coppia" })).forma).toBe("festa");
  });

  it("i blocchi si riconoscono dal loro id: aggiunti, cambiati e tolti", () => {
    const base = regia({ blocchi: [blocco("b-1"), blocco("b-2"), blocco("b-3")] });
    const mie = regia({ blocchi: [blocco("b-1", "Mio"), blocco("b-2"), blocco("b-mio")] });
    const sue = regia({ blocchi: [blocco("b-1"), blocco("b-3"), blocco("b-suo")] });
    expect(unisci(base, mie, sue).blocchi).toEqual([blocco("b-1", "Mio"), blocco("b-suo"), blocco("b-mio")]);
  });

  it("un blocco eliminato da uno dei due non torna, nemmeno se l'altro lo ha cambiato", () => {
    const [intatto, cambiato, senza] = [regia({ blocchi: [blocco("b-1")] }), regia({ blocchi: [blocco("b-1", "Mio")] }), regia()];
    expect(unisci(intatto, cambiato, senza).blocchi).toEqual([]);
    expect(unisci(intatto, senza, cambiato).blocchi).toEqual([]);
  });

  it("chi può vedere una sezione: valgono le aree tolte dall'altro e quelle aggiunte qui", () => {
    const per = (...aree: string[]) => ({ ...VISIBILE_A_TUTTI, aree });
    expect(unisci(per("a1", "a2"), per("a1", "a2", "a3"), per("a1")).aree).toEqual(["a1", "a3"]);
  });

  it("un elenco vuoto vuol dire tutti: non nasce unendo due elenchi", () => {
    const per = (...aree: string[]) => ({ ...VISIBILE_A_TUTTI, aree });
    expect(unisci(per("a1", "a2"), per("a1"), per("a2")).aree).toEqual(["a1"]);
    expect(unisci(per(), per("a1"), per("a2")).aree).toEqual(["a1"]);
  });

  it("tolto l'ultimo mio blocco, resta quello aggiunto dall'altro", () => {
    const base = { ...BLOCCHI_PREDEFINITI };
    const suo = { posizione: "fine" as const, blocco: blocco("b-suo") };
    expect(unisci(base, { ...base, blocchi: [] }, { ...base, blocchi: [...base.blocchi, suo] }).blocchi).toEqual([suo]);
  });

  it("due elenchi di giorni non si mescolano", () => {
    const con = (giorni: number[]) => ({ tipo: "settimana" as const, giorni });
    expect(unisci(con([1]), con([1, 2]), con([1, 5]))).toEqual(con([1, 2]));
  });

  it("due ricorrenze di tipo diverso non si mescolano", () => {
    const settimana = { tipo: "settimana", giorni: [1] };
    const anno = { tipo: "anno", dal: "12-01", al: "01-06" };
    expect(unisci<unknown>(null, settimana, anno)).toEqual(settimana);
  });
});

describe("due elenchi voce per voce", () => {
  it("vale quello che ognuno ha aggiunto o tolto", () => {
    expect(unisciElenco(["a", "b", "c"], ["a", "c", "mio"], ["b", "c", "suo"])).toEqual(["c", "mio", "suo"]);
  });

  it("l'ordine è quello di chi scrive, se lo ha cambiato; quello che manca va dopo il suo vicino", () => {
    expect(unisciElenco(["a", "b", "c"], ["c", "a", "b"], ["a", "suo", "b", "c"])).toEqual(["c", "a", "suo", "b"]);
    expect(unisciElenco(["a", "b", "c"], ["a", "b", "mio", "c"], ["c", "b", "a"])).toEqual(["c", "b", "mio", "a"]);
  });
});

it("due contenuti sono uguali anche con i campi in un altro ordine", () => {
  expect(uguali({ a: 1, b: [{ c: null }] }, { b: [{ c: null }], a: 1 })).toBe(true);
  expect(uguali({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  expect(uguali([1, 2], [2, 1])).toBe(false);
});
