import { describe, expect, it } from "vitest";
import { indirizzoCompleto, normalizzaIndirizzo } from "./indirizzo";

describe("normalizzaIndirizzo", () => {
  it.each([
    ["www.esempio.it", "https://www.esempio.it"],
    ["esempio.it/pagina?a=1", "https://esempio.it/pagina?a=1"],
    [" https://esempio.it ", "https://esempio.it"],
    ["info@esempio.it", "mailto:info@esempio.it"],
    ["tel:+39055123", "tel:+39055123"],
    ["/webpliant/volantino", "/webpliant/volantino"],
  ])("accetta %s", (scritto, atteso) => {
    expect(normalizzaIndirizzo(scritto)).toBe(atteso);
  });

  // eslint-disable-next-line no-script-url -- indirizzo pericoloso che deve essere rifiutato
  it.each(["", "ciao", "javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "//esempio.it", "https://", "due parole.it"])(
    "rifiuta %s",
    (scritto) => {
      expect(normalizzaIndirizzo(scritto)).toBeNull();
    }
  );

  it("riconosce come completo solo un indirizzo che non va corretto", () => {
    expect(indirizzoCompleto("https://esempio.it")).toBe(true);
    expect(indirizzoCompleto("www.esempio.it")).toBe(false);
    expect(indirizzoCompleto("testo incollato")).toBe(false);
  });
});
