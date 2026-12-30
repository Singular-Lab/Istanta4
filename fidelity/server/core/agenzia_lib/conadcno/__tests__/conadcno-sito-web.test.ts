import { describe, expect, it } from "vitest";
import { problemaStile } from "../../../../../lib/sitoWeb/validatori";
import type { IUserService } from "../../../interfaces/IUserService";
import type { RigaReferenza } from "../../../utils/referenzaStampata";
import { DefaultAgenziaLib } from "../../default/index.js";
import type { IAgenziaLib } from "../../types.js";
import { ConadcnoAgenziaLib } from "../index.js";

// Il sito delle offerte di CONAD CNO: stile di partenza e meccaniche di Edro21 il cui prezzo ingannerebbe.

const userService = {} as IUserService;
const { sitoWeb } = new ConadcnoAgenziaLib(userService);

const etichetta = (riga: Partial<RigaReferenza>) => sitoWeb.meccanicaIncerta?.({ id: "riga", ...riga });

describe("ConadcnoAgenziaLib: sito delle offerte", () => {
  it("parte da uno stile che il sito accetta; la libreria standard non dichiara niente", () => {
    expect(problemaStile(sitoWeb.stile)).toBeNull();
    const standard: IAgenziaLib = new DefaultAgenziaLib(userService);
    expect(standard.sitoWeb).toBeUndefined();
  });

  it.each([
    ["dai pezzi del listino", { meccanica: "NM_MM", data_fields: { N_MM: "3", M_MM: "2" } }, "3x2"],
    ["dai pezzi con la carta", { meccanica: "NM_MIX_FID", data_fields: { N_fid: "4", M_fid: "3", N_MM: "2", M_MM: "1" } }, "4x3"],
    ["dal testo del listino", { data_fields: { meccanica: "2X1" } }, "2x1"],
    ["senza i pezzi", { meccanica: "NM_MM" }, null],
    ["con pezzi impossibili", { meccanica: "NM_MM", data_fields: { N_MM: "2", M_MM: "2" } }, null],
  ])("un N per M porta la scritta N x M: %s", (_caso, riga, attesa) => {
    expect(etichetta(riga)).toEqual({ etichetta: attesa });
  });

  it.each([
    ["il prezzo che vale per piu' pezzi", { meccanica: "2xTP_MM", data_fields: { N_MM: "2" } }, "2 pezzi"],
    ["lo stesso con la carta", { meccanica: "2xTP_FID", data_fields: { N_fid: "3" } }, "3 pezzi"],
    ["lo stesso senza il numero", { meccanica: "2xTP_MM" }, null],
    ["il 50% sul secondo pezzo", { meccanica: "50sulSecondo" }, "50% sul secondo"],
    ["il box che stampa solo la percentuale", { meccanica: "PERCENTO_MM" }, null],
    ["lo stesso con la carta", { meccanica: "PERCENTO_FID" }, null],
  ])("non si fida del prezzo: %s", (_caso, riga, attesa) => {
    expect(etichetta(riga)).toEqual({ etichetta: attesa });
  });

  it.each(["TP_MM", "VAL_MM", "PERCENTO_MM_ALL", "PERCENTO_FID_ALL", "50al50_MM", "", null])("lascia il prezzo alle altre meccaniche: %s", (meccanica) => {
    expect(etichetta({ meccanica, data_fields: { N_MM: "3", M_MM: "2" } })).toBeNull();
  });
});
