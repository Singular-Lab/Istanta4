import { describe, expect, it } from "vitest";
import type { ReferenzaDaCorreggere } from "../../../lib/correzioneVolantino/tipi";
import { boxDelVolantino, eliminazioneDelBox } from "./box";

const riga = (id: string, nome: string, codice: string | null, versione = "2026-12-01T10:00:00.000Z"): ReferenzaDaCorreggere =>
  ({
    id,
    versione,
    codiceBox: "B7",
    pagina: 3,
    riquadro: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
    proporzionePagina: 0.7,
    campi: { data_fields: {}, compiled_fields: [], meccanica: "", foto: [], foto_extra: [], group_elements: [] },
    lettura: { nome: { valore: nome, fonti: [] }, codice: { valore: codice, fonti: [] }, ean: { valore: null, fonti: [] } },
  }) as unknown as ReferenzaDaCorreggere;

describe("eliminazione di un box o di una sua referenza", () => {
  const [box] = boxDelVolantino([riga("a", "Biscotti", "111"), riga("b", "Yogurt bianco", "123", "2026-12-02T08:30:00.000Z")]);

  it("la sola referenza: la riga scelta con la sua versione, pagina, codice e il solo prodotto che si toglie", () => {
    const eliminazione = eliminazioneDelBox(box, box.righe[1], true);
    expect(eliminazione).toMatchObject({ soloRiga: true, pagina: 3, codiceBox: "B7", prodotti: ["Yogurt bianco (123)"], restano: 1 });
    expect(eliminazione.riga.id).toBe("b");
    expect(eliminazione.riga.versione).toBe("2026-12-02T08:30:00.000Z");
  });

  it("il box intero: tutti i prodotti del box, nessuna riga resta", () => {
    expect(eliminazioneDelBox(box, box.righe[0], false)).toMatchObject({
      soloRiga: false,
      pagina: 3,
      codiceBox: "B7",
      prodotti: ["Biscotti (111)", "Yogurt bianco (123)"],
      restano: 0,
    });
  });

  it("in un box con una riga sola togliere la referenza è togliere il box", () => {
    const [solo] = boxDelVolantino([riga("c", "Latte", null)]);
    expect(eliminazioneDelBox(solo, solo.righe[0], true)).toMatchObject({ soloRiga: false, prodotti: ["Latte"], restano: 0 });
  });
});
