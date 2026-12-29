import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataFields, RisultatoConfrontoMomento, TracciatoReportWidget, TracciatoWidgetGroupedTable } from "../../../../../lib/types";
import { Config } from "../../../models";
import { CoopfiAgenziaLib } from "../index.js";

const sut = new CoopfiAgenziaLib({} as never);

// Record grezzo di Istanta, come arriva da analisiConfronto
const grezzo = (codice: string, format1: string, format2: string, tema = "SPRINT"): DataFields => ({
  "Referenza.Codice": codice,
  "Scatto.CodiceGruppo": codice,
  reparto: "DROGHERIA",
  tema,
  format_1: format1,
  format_2: format2,
});

/** Un confronto con una sola vista: il guid dell'area è `guid-<codice>`. */
const confronto = (codiceArea: string, primario: DataFields[], secondario: DataFields[]): RisultatoConfrontoMomento => {
  const tracciato = (records: DataFields[]) => ({ guidCanale: "ufi", guidArea: `guid-${codiceArea}`, context: "[]", records });
  return {
    primario: { guidId: "m1", nomeMomento: "M1", tracciati: [tracciato(primario)] },
    secondario: { guidId: "m2", nomeMomento: "M2", tracciati: [tracciato(secondario)] },
  };
};

const CODICI_AREE = new Map(["A", "A-", "B", "B1", "C"].map((codice) => [`guid-${codice}`, codice]));

const tabella = (widgets: TracciatoReportWidget[], id: string) => widgets.find((w) => w.id === id) as TracciatoWidgetGroupedTable;
const formati = (t: TracciatoWidgetGroupedTable) => t.groups.flatMap((g) => g.rows.map((r) => r.format));

const vista = async (codiceArea: string, primario: DataFields[], secondario: DataFields[], codiciAree?: ReadonlyMap<string, string>) =>
  (await sut.elaboraDatoPerAgenzia(confronto(codiceArea, primario, secondario), codiciAree)).viewsPerCanaleArea![0];

beforeEach(() => {
  vi.spyOn(Config, "findOne").mockResolvedValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("coopfi report di confronto: format di entranti e uscenti", () => {
  const uscente = grezzo("001", "SE", "MG");
  const entrante = grezzo("002", "A+", "MH");

  it.each([
    ["A", "Format 1", "SE", "A+"],
    ["A-", "Format 1", "SE", "A+"],
    ["B", "Format 2", "MG", "MH"],
    ["B1", "Format 2", "MG", "MH"],
  ])("nell'area %s mostra il %s", async (codiceArea, etichetta, formatUscente, formatEntrante) => {
    const { widgets } = await vista(codiceArea, [uscente], [entrante], CODICI_AREE);

    const entranti = tabella(widgets, "table-referenze-entranti");
    const uscenti = tabella(widgets, "table-referenze-uscenti");
    expect([entranti.labelFormat, uscenti.labelFormat]).toEqual([etichetta, etichetta]);
    expect(formati(entranti)).toEqual([formatEntrante]);
    expect(formati(uscenti)).toEqual([formatUscente]);
  });

  it("con il format previsto vuoto mostra un trattino, non l'altro format", async () => {
    const { widgets } = await vista("B", [], [grezzo("002", "D", "")], CODICI_AREE);

    expect(formati(tabella(widgets, "table-referenze-entranti"))).toEqual(["-"]);
  });

  it.each([
    ["l'area non ha una regola", CODICI_AREE],
    ["il codice dell'area non è noto", undefined],
  ])("senza colonna quando %s", async (_caso, codiciAree) => {
    const { widgets } = await vista("C", [uscente], [entrante], codiciAree);

    for (const id of ["table-referenze-entranti", "table-referenze-uscenti"]) {
      expect(tabella(widgets, id).labelFormat).toBeUndefined();
      expect(formati(tabella(widgets, id))).toEqual([undefined]);
    }
  });

  it("la variante per il PDF ha lo stesso format della pagina", async () => {
    const { widgetsPdf } = await vista("B1", [], [entrante, grezzo("003", "B", "MF", "EX TRIPLA")], CODICI_AREE);

    const entranti = tabella(widgetsPdf!, "table-referenze-entranti");
    expect(entranti.labelFormat).toBe("Format 2");
    expect(formati(entranti)).toEqual(["MH"]);
  });
});
