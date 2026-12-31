import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PageLayoutItem, ReferenzeIstanta } from "../../../lib/types";

vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));

import { ServerCall } from "../../../lib/server_call";
import { carouselReducer, type CarouselState } from "./carouselReducer";

const referenza = { foto: [], fotoExtra: [], groupElements: [], dataFields: { codice_referenza: "00123", descrizione: "Latte di test" } } as unknown as ReferenzeIstanta;
const carosello = { id: "carosello", type: "carousel", content: {} } as PageLayoutItem;
const vuoto = (): CarouselState => ({ tabs: [], activeTab: "", referenzeGroupedBy: [[]] });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("carouselReducer", () => {
  it("raggruppa le referenze e cambia tab senza traduzioni o chiamate HTTP", () => {
    const latticini = { ...referenza, dataFields: { ...referenza.dataFields, reparto: "latticini" } };
    const bevande = { ...referenza, dataFields: { ...referenza.dataFields, reparto: "bevande" } };
    const stato = vuoto();

    const raggruppato = carouselReducer(stato, {
      type: "INIT",
      payload: {
        referenze: [latticini, bevande],
        item: { ...carosello, content: { options: { carouselType: "groupedby", carouselTypeField: "reparto" } } },
      },
    });
    expect(raggruppato.tabs).toEqual(["latticini", "bevande"]);
    expect(raggruppato.displayNames).toEqual(["latticini", "bevande"]);
    expect(raggruppato.referenzeGroupedBy).toEqual([[latticini], [bevande]]);
    expect(raggruppato.activeTab).toBe("latticini");

    const selezionato = carouselReducer(raggruppato, { type: "SET_ACTIVE_TAB", payload: "bevande" });
    expect(selezionato.activeTab).toBe("bevande");
    expect(selezionato.referenzeGroupedBy).toBe(raggruppato.referenzeGroupedBy);
    expect(stato).toEqual(vuoto());
    for (const metodo of [ServerCall.get, ServerCall.post, ServerCall.put]) expect(metodo).not.toHaveBeenCalled();
  });

  it("mantiene le referenze in un solo gruppo quando non sono configurate opzioni", () => {
    const stato = carouselReducer(vuoto(), { type: "INIT", payload: { referenze: [referenza], item: carosello } });

    expect(stato.tabs).toEqual([]);
    expect(stato.activeTab).toBe("");
    expect(stato.referenzeGroupedBy).toEqual([[referenza]]);
    expect(ServerCall.get).not.toHaveBeenCalled();
  });
});
