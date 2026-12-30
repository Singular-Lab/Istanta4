import { describe, expect, it } from "vitest";
import { problemaStile } from "../../../../../lib/sitoWeb/validatori";
import type { IUserService } from "../../../interfaces/IUserService";
import type { RigaReferenza } from "../../../utils/referenzaStampata";
import { CoopfiAgenziaLib } from "../index.js";

// Il sito delle offerte di Coop Firenze: stile di partenza, box dal prezzo incerto e pezzi massimi.

const { sitoWeb } = new CoopfiAgenziaLib({} as IUserService);

const etichetta = (riga: Partial<RigaReferenza>) => sitoWeb.meccanicaIncerta?.({ id: "riga", ...riga });

describe("CoopfiAgenziaLib: sito delle offerte", () => {
  it("parte da uno stile che il sito accetta", () => {
    expect(problemaStile(sitoWeb.stile)).toBeNull();
  });

  it.each([
    ["dal tipo di box", { codice_box: "BOX_1+1" }],
    ["dalla meccanica", { codice_box: "BOX_NORMALE", meccanica: "MXN" }],
    ["dalla meccanica dei dati", { data_fields: { meccanica: "mxn" } }],
    ["dal riquadro stampato", { compiled_fields: [null, { labelName: "Promo", content: " 1+1 " }] }],
  ])("riconosce l'1+1 %s", (_caso, riga) => {
    expect(etichetta(riga)).toEqual({ etichetta: "1+1" });
  });

  it("dice perché il prezzo da solo ingannerebbe nei box a punti e in quelli per soli soci", () => {
    expect(etichetta({ codice_box: "BOX_SpendiPunti" })).toEqual({ etichetta: "Spendi punti" });
    expect(etichetta({ codice_box: "BOX_ESCLUSIVA_SOCI" })).toEqual({ etichetta: "Esclusiva soci" });
  });

  it.each([
    { codice_box: "BOX_doppio_SCONTO", meccanica: "SCONTO" },
    { codice_box: null, meccanica: null, compiled_fields: "1+1" },
    { compiled_fields: [{ content: "1+10" }] },
  ])("lascia il prezzo agli altri box", (riga) => {
    expect(etichetta(riga)).toBeNull();
  });

  it("riconosce lo stile dei pezzi massimi e nessun altro", () => {
    for (const stile of ["MAX_PEZZI", "MAX_PEZZI_ESCLUSIVA_SOCI", "MAX_PEZZI_LINEA"]) expect(sitoWeb.stiliCondizioni?.test(stile)).toBe(true);
    for (const stile of ["DESCRIZIONE_TITOLO", "PREZZO", "NOTE_MAX_PEZZI"]) expect(sitoWeb.stiliCondizioni?.test(stile)).toBe(false);
  });
});
