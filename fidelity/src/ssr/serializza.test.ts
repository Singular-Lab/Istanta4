import { describe, expect, it } from "vitest";
import { serializzaDatiSsr } from "./serializza";

describe("serializzaDatiSsr", () => {
  it("serializza i dati senza sequenze capaci di chiudere un tag script", () => {
    const originale = { titolo: "</script><img src=x>&\u2028\u2029" };
    const serializzato = serializzaDatiSsr(originale);

    expect(serializzato).not.toContain("<");
    expect(serializzato).not.toMatch(/[\u2028\u2029]/);
    expect(JSON.parse(serializzato)).toEqual(originale);
  });
});
