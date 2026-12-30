// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vesteDiProva } from "../../../sito/datiDiProva";
import { adatta, componiImmagine, estremi } from "./immagineMessaggio";

const SPAZIO = { x: 10, y: 20, w: 200, h: 100 };

describe("adatta", () => {
  it("intera e al centro, per il lato che la ferma", () => {
    expect(adatta({ width: 400, height: 100 }, SPAZIO)).toEqual({ x: 10, y: 45, w: 200, h: 50 });
    expect(adatta({ width: 50, height: 100 }, SPAZIO)).toEqual({ x: 85, y: 20, w: 50, h: 100 });
  });

  it("riempiendo copre tutto lo spazio, e quello che avanza resta fuori in parti uguali", () => {
    expect(adatta({ width: 100, height: 100 }, SPAZIO, true)).toEqual({ x: 10, y: -30, w: 200, h: 200 });
  });
});

describe("estremi", () => {
  const vicini = ([x, y]: [number, number], attesi: [number, number]) => {
    expect(x).toBeCloseTo(attesi[0]);
    expect(y).toBeCloseTo(attesi[1]);
  };

  it("180 gradi va dall'alto in basso, 90 da sinistra a destra", () => {
    const inBasso = estremi(180, { width: 200, height: 100 });
    vicini(inBasso.da, [100, 0]);
    vicini(inBasso.a, [100, 100]);
    const aDestra = estremi(90, { width: 200, height: 100 });
    vicini(aDestra.da, [0, 50]);
    vicini(aDestra.a, [200, 50]);
  });
});

describe("componiImmagine", () => {
  const contesto = { fillRect: vi.fn(), drawImage: vi.fn(), fillText: vi.fn(), createLinearGradient: vi.fn(), fillStyle: "", textAlign: "", font: "" };
  let chieste: { indirizzo: string; crossOrigin: string | null }[] = [];
  const scritte = () => contesto.fillText.mock.calls.map(([testo]) => testo);
  const DATI = { nome: "Speciale inverno", insegna: "Superprova", periodo: "dal 15 al 28 gennaio", carattere: "Jost" };

  beforeEach(() => {
    vi.clearAllMocks();
    chieste = [];
    // jsdom non carica immagini e non disegna: qui conta che cosa si mette nell'immagine
    vi.stubGlobal(
      "Image",
      class {
        width = 600;
        height = 200;
        crossOrigin: string | null = null;
        onload?: () => void;
        set src(indirizzo: string) {
          chieste.push({ indirizzo, crossOrigin: this.crossOrigin });
          queueMicrotask(() => this.onload?.());
        }
      }
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(contesto as unknown as null);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(ricevi => ricevi(new Blob(["png"], { type: "image/png" })));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("con il titolo disegnato non riscrive il nome", async () => {
    const titolo = { src: "/prova/titolo.png", larghezza: 600, altezza: 200, testo: "Speciale inverno" };
    const png = await componiImmagine({ veste: vesteDiProva({ titolo }), ...DATI });
    expect(png.type).toBe("image/png");
    expect(contesto.drawImage).toHaveBeenCalledOnce();
    expect(scritte()).toEqual(["Superprova", "dal 15 al 28 gennaio"]);
  });

  it("un'immagine di un'altra porta si chiede con il permesso, o il disegno non si potrebbe scaricare", async () => {
    const titolo = (src: string) => ({ src, larghezza: 600, altezza: 200, testo: "Speciale inverno" });
    await componiImmagine({ veste: vesteDiProva({ titolo: titolo("http://server.test:3710/titolo.png") }), ...DATI });
    await componiImmagine({ veste: vesteDiProva({ titolo: titolo("/prova/titolo.png") }), ...DATI });
    expect(chieste).toEqual([
      { indirizzo: "http://server.test:3710/titolo.png", crossOrigin: "use-credentials" },
      { indirizzo: "/prova/titolo.png", crossOrigin: null },
    ]);
  });

  it("senza titolo né copertina scrive il nome della promozione", async () => {
    await componiImmagine({ veste: vesteDiProva(), ...DATI });
    expect(contesto.drawImage).not.toHaveBeenCalled();
    expect(scritte()).toEqual(["Speciale inverno", "Superprova", "dal 15 al 28 gennaio"]);
  });
});
