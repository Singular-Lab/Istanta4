import { afterEach, describe, expect, it, vi } from "vitest";
import { baseImmaginiAnteprima, percorsoFoto } from "../../lib/sitoWeb/percorsi";
import { conImmaginiDelServer, indirizzoSulServer } from "./indirizziServer";

// Immagini e collegamenti vanno al server delle chiamate, mai a Vite.

const BASE = baseImmaginiAnteprima("k1", "0123456789abcdef");
const RISPOSTA = {
  pagina: { volantino: { baseImmagini: BASE, proporzioni: [1.4] }, voci: [{ src: `${BASE}/veste/abc` }, null], foto: percorsoFoto("g1", 320) },
  testo: "Le immagini stanno in /api/edizioni-web/",
};

afterEach(() => vi.unstubAllEnvs());

describe("indirizziServer", () => {
  it("in sviluppo porta tutto sul server delle chiamate", () => {
    vi.stubEnv("VITE_API_URL", "http://server.test:3710/api");
    expect(conImmaginiDelServer(RISPOSTA)).toEqual({
      pagina: {
        ...RISPOSTA.pagina,
        volantino: { baseImmagini: `http://server.test:3710${BASE}`, proporzioni: [1.4] },
        voci: [{ src: `http://server.test:3710${BASE}/veste/abc` }, null],
      },
      testo: RISPOSTA.testo,
    });
    expect(indirizzoSulServer("/offerte")).toBe("http://server.test:3710/offerte");
  });

  it.each(["/api", "/api/"])("con %s gli indirizzi restano relativi", api => {
    vi.stubEnv("VITE_API_URL", api);
    expect(conImmaginiDelServer(RISPOSTA)).toBe(RISPOSTA);
    expect(indirizzoSulServer("/offerte")).toBe("/offerte");
  });
});
