import { describe, expect, it } from "vitest";
import { STILE_PREDEFINITO } from "../../lib/sitoWeb/tipi";
import { BIANCO, contrasto, CONTRASTO_TESTO, QUASI_NERO } from "../../lib/sitoWeb/veste/contrasto";
import { variabiliInsegna, variabiliTinta } from "./stile";

const TINTE = ["#1d3f72", "#f3c300", "#8c1127", "#000000", "#ffffff"];

describe("variabili di stile", () => {
  it("sul velo di ogni tinta si leggono il testo e i prezzi", () => {
    for (const tinta of TINTE) {
      const variabili = variabiliTinta({ tinta, testo: "#ffffff" }, "#e2001a") as Record<string, string>;
      expect(contrasto(variabili["--sito-velo"], QUASI_NERO), tinta).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
      expect(contrasto(variabili["--sito-velo-chiaro"], variabili["--sito-prezzo-velo"]), tinta).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
    }
  });

  it("il filo attorno alle schede bianche si vede anche con una veste bianca", () => {
    const filo = (tinta: string, testo: string) => (variabiliTinta({ tinta, testo }, "#e2001a") as Record<string, string>)["--sito-filo"];
    expect(filo("#ffffff", QUASI_NERO)).toBe(QUASI_NERO);
    expect(filo("#f3c300", QUASI_NERO)).toBe("#f3c300");
  });

  it("un prezzo chiaro si scurisce quanto basta a leggere anche unità e sconto, uno che si legge resta com'è", () => {
    const testo = (prezzo: string) => (variabiliInsegna({ ...STILE_PREDEFINITO, prezzo }) as Record<string, string>)["--sito-prezzo-testo"];
    expect(testo("#e2001a")).toBe("#e2001a");
    expect(contrasto(testo("#f08a00"), BIANCO)).toBeGreaterThanOrEqual(CONTRASTO_TESTO);
  });

  it("un corsivo da titoli non arriva ai testi", () => {
    const { fontFamily, ...variabili } = variabiliInsegna({ ...STILE_PREDEFINITO, fontTitoli: "Allura", fontTesto: "Allura" });
    expect(variabili).toMatchObject({ "--sito-titoli": "Allura, cursive" });
    expect(fontFamily).toContain("Urbanist");
  });
});
