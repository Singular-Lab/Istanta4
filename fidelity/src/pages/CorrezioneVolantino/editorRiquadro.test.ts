import { describe, expect, it } from "vitest";
import { problemaDelRiquadro } from "../../../lib/correzioneVolantino/geometria";
import {
  daPercentuale,
  fuoriPagina,
  inPercentuale,
  LATO_MINIMO_EDITOR,
  MANIGLIE,
  puntoNellaPagina,
  ridimensiona,
  riquadroDisegnato,
  sposta,
  spostaConTasto,
  stessoRiquadro,
  trascina,
} from "./editorRiquadro";

const BOX = { x: 0.2, y: 0.3, w: 0.4, h: 0.2 };

describe("editor della posizione del box", () => {
  it("il punto sotto il puntatore è in frazioni della pagina, anche fuori dalla pagina", () => {
    const pagina = { left: 100, top: 50, width: 400, height: 800 };
    expect(puntoNellaPagina(pagina, 300, 450)).toEqual({ x: 0.5, y: 0.5 });
    expect(puntoNellaPagina(pagina, 60, 50)).toEqual({ x: -0.1, y: 0 });
    // Pagina senza misure (non ancora disegnata): nessuno spostamento
    expect(puntoNellaPagina({ left: 0, top: 0, width: 0, height: 0 }, 10, 10)).toEqual({ x: 0, y: 0 });
  });

  it("spostare muove il riquadro senza cambiarne le misure", () => {
    expect(trascina(BOX, "sposta", { x: 0.1, y: -0.05 })).toEqual({ x: 0.3, y: 0.25, w: 0.4, h: 0.2 });
  });

  it("il riquadro spostato resta dentro la pagina: si ferma ai bordi con le sue misure", () => {
    expect(sposta(BOX, -5, 0)).toEqual({ ...BOX, x: 0 });
    expect(sposta(BOX, 5, 0)).toEqual({ ...BOX, x: 0.6 });
    expect(sposta(BOX, 0, 5)).toEqual({ ...BOX, y: 0.8 });
    expect(sposta(BOX, 0, -5)).toEqual({ ...BOX, y: 0 });
    for (const riquadro of [sposta(BOX, -5, -5), sposta(BOX, 5, 5)]) {
      expect(problemaDelRiquadro(riquadro)).toBeNull();
      expect(fuoriPagina(riquadro)).toBe(false);
    }
  });

  it("un box fuori pagina dai dati del volantino è segnato e rientra alla prima mossa", () => {
    const fuori = { x: -0.1, y: 0.95, w: 0.3, h: 0.2 };
    expect(fuoriPagina(fuori)).toBe(true);
    expect(problemaDelRiquadro(fuori)).toBe("Il riquadro esce dalla pagina");
    expect(sposta(fuori, 0, 0)).toEqual({ x: 0, y: 0.8, w: 0.3, h: 0.2 });
    expect(problemaDelRiquadro(spostaConTasto(fuori, "ArrowRight", false))).toBeNull();
    expect(problemaDelRiquadro(ridimensiona(fuori, "e", 0.05, 0))).toBeNull();
    // Più grande della pagina: si riduce alla pagina
    expect(sposta({ x: -0.2, y: 0, w: 1.4, h: 0.5 }, 0, 0)).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
    // L'arrotondamento che il server tollera non conta come fuori pagina
    expect(fuoriPagina({ x: -0.0005, y: 0, w: 0.5, h: 0.5 })).toBe(false);
  });

  it("una maniglia muove solo i suoi lati: l'angolo in basso a destra allarga, il lato sinistro sposta il bordo sinistro", () => {
    expect(trascina(BOX, "se", { x: 0.1, y: 0.1 })).toEqual({ x: 0.2, y: 0.3, w: 0.5, h: 0.3 });
    expect(trascina(BOX, "o", { x: 0.1, y: 0.4 })).toEqual({ x: 0.3, y: 0.3, w: 0.3, h: 0.2 });
    expect(trascina(BOX, "n", { x: 0.3, y: -0.1 })).toEqual({ x: 0.2, y: 0.2, w: 0.4, h: 0.3 });
    expect(trascina(BOX, "no", { x: -0.1, y: -0.1 })).toEqual({ x: 0.1, y: 0.2, w: 0.5, h: 0.3 });
  });

  it("ridimensionando oltre il lato opposto il riquadro si ferma al lato minimo, senza rovesciarsi", () => {
    const stretto = ridimensiona(BOX, "e", -1, 0);
    expect(stretto.x).toBe(BOX.x);
    expect(stretto.w).toBeCloseTo(LATO_MINIMO_EDITOR);
    const basso = ridimensiona(BOX, "n", 0, 1);
    expect(basso.y + basso.h).toBeCloseTo(BOX.y + BOX.h);
    expect(basso.h).toBeCloseTo(LATO_MINIMO_EDITOR);
  });

  it("ridimensionando non si esce dalla pagina: ogni lato si ferma al bordo", () => {
    for (const maniglia of MANIGLIE) {
      const riquadro = ridimensiona(BOX, maniglia, maniglia.includes("o") ? -5 : 5, maniglia.includes("n") ? -5 : 5);
      expect(problemaDelRiquadro(riquadro)).toBeNull();
      expect(fuoriPagina(riquadro)).toBe(false);
    }
    expect(ridimensiona(BOX, "se", 5, 5)).toEqual({ x: 0.2, y: 0.3, w: 0.8, h: 0.7 });
    expect(ridimensiona(BOX, "no", -5, -5)).toEqual({ x: 0, y: 0, w: 0.6, h: 0.5 });
  });

  it("le frecce spostano di un millesimo della pagina, con Maiusc di un centesimo, fino al bordo; gli altri tasti niente", () => {
    expect(spostaConTasto(BOX, "ArrowRight", false)).toEqual({ ...BOX, x: 0.201 });
    expect(spostaConTasto(BOX, "ArrowUp", true)).toEqual({ ...BOX, y: 0.29 });
    expect(spostaConTasto(BOX, "ArrowDown", false)).toEqual({ ...BOX, y: 0.301 });
    expect(spostaConTasto(BOX, "ArrowLeft", true)).toEqual({ ...BOX, x: 0.19 });
    expect(spostaConTasto(BOX, "Enter", false)).toBeNull();
    // Al bordo la freccia non lo porta fuori
    expect(spostaConTasto({ ...BOX, x: 0.6 }, "ArrowRight", true)).toEqual({ ...BOX, x: 0.6 });
    expect(spostaConTasto({ ...BOX, y: 0.005 }, "ArrowUp", true)).toEqual({ ...BOX, y: 0 });
  });

  it("disegnare un box: il rettangolo fra i due punti, in qualunque verso; un clic senza trascinare non disegna niente", () => {
    expect(riquadroDisegnato({ x: 0.6, y: 0.5 }, { x: 0.2, y: 0.1 })).toEqual({ x: 0.2, y: 0.1, w: 0.4, h: 0.4 });
    expect(riquadroDisegnato({ x: 0.3, y: 0.3 }, { x: 0.301, y: 0.302 })).toBeNull();
    // Tutto fuori dalla pagina: no
    expect(riquadroDisegnato({ x: 1.1, y: 0.1 }, { x: 1.3, y: 0.3 })).toBeNull();
    // Oltre il bordo si ferma al bordo
    expect(riquadroDisegnato({ x: -2, y: 0.1 }, { x: 0.2, y: 0.3 })).toEqual({ x: 0, y: 0.1, w: 0.2, h: 0.2 });
    expect(riquadroDisegnato({ x: 0.8, y: 0.9 }, { x: 1.4, y: 1.2 })).toEqual({ x: 0.8, y: 0.9, w: 0.2, h: 0.1 });
  });

  it("i campi sono in percentuale della pagina, con la virgola", () => {
    expect(inPercentuale(0.125)).toBe("12,5");
    expect(inPercentuale(-0.0333333)).toBe("-3,33");
    expect(daPercentuale("12,5")).toBe(0.125);
    expect(daPercentuale(" 40 ")).toBe(0.4);
    expect(daPercentuale("")).toBeNull();
    expect(daPercentuale("abc")).toBeNull();
  });

  it("valori scritti che portano il riquadro fuori dalla pagina non si salvano: 90% da sinistra e 20% di larghezza", () => {
    const scritto = { ...BOX, x: daPercentuale("90") as number, w: daPercentuale("20") as number };
    expect(problemaDelRiquadro(scritto)).toBe("Il riquadro esce dalla pagina");
    expect(fuoriPagina(scritto)).toBe(true);
    expect(problemaDelRiquadro({ ...BOX, x: daPercentuale("80") as number, w: daPercentuale("20") as number })).toBeNull();
  });

  it("due riquadri uguali a meno degli arrotondamenti sono lo stesso", () => {
    expect(stessoRiquadro(BOX, { x: 0.2000000001, y: 0.3, w: 0.4, h: 0.2 })).toBe(true);
    expect(stessoRiquadro(BOX, { ...BOX, w: 0.41 })).toBe(false);
    expect(stessoRiquadro(null, null)).toBe(true);
    expect(stessoRiquadro(BOX, null)).toBe(false);
  });
});
