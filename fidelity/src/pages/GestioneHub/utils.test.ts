import { describe, expect, it } from "vitest";
import { conteggio, riepilogoVarianti } from "./utils";

describe("riepilogoVarianti", () => {
  it("accorda il numero e dice quante varianti sono attive", () => {
    expect(riepilogoVarianti(1, 1)).toBe("1 variante, attiva");
    expect(riepilogoVarianti(1, 0)).toBe("1 variante, disattiva");
    expect(riepilogoVarianti(8, 8)).toBe("8 varianti, tutte attive");
    expect(riepilogoVarianti(3, 0)).toBe("3 varianti, tutte disattive");
    expect(riepilogoVarianti(3, 1)).toBe("3 varianti, 1 attiva");
    expect(riepilogoVarianti(3, 2)).toBe("3 varianti, 2 attive");
  });

  it("senza varianti non parla di attive", () => {
    expect(riepilogoVarianti(0, 0)).toBe("0 varianti");
  });
});

describe("conteggio", () => {
  it("usa il singolare solo per uno", () => {
    expect(conteggio(1, "documento", "documenti")).toBe("1 documento");
    expect(conteggio(0, "documento", "documenti")).toBe("0 documenti");
  });
});
