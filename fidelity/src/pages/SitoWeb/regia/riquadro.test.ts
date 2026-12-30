import { expect, it } from "vitest";
import { fraDuePunti, isAbbastanzaGrande, pezzoIn, ridimensionato, spostato } from "./riquadro";

it("si disegna in qualunque verso, dentro la pagina", () => {
  const atteso = { x: 0.2, y: 0.1, w: 0.6, h: 0.3 };
  const vicino = (r: ReturnType<typeof fraDuePunti>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Number(v.toFixed(6))]));
  expect(vicino(fraDuePunti({ x: 0.2, y: 0.1 }, { x: 0.8, y: 0.4 }))).toEqual(atteso);
  expect(vicino(fraDuePunti({ x: 0.8, y: 0.4 }, { x: 0.2, y: 0.1 }))).toEqual(atteso);
  expect(fraDuePunti({ x: 0.5, y: 0.5 }, { x: 1.4, y: -1 })).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
});

it("dai tasti si sposta e si allarga senza uscire dalla pagina", () => {
  const riquadro = { x: 0.7, y: 0, w: 0.2, h: 0.2 };
  expect(spostato(riquadro, 0.5, -0.1)).toEqual({ x: 0.8, y: 0, w: 0.2, h: 0.2 });
  expect(ridimensionato(riquadro, 0.5, -0.5)).toEqual({ x: 0.7, y: 0, w: 1 - 0.7, h: 0.02 });
});

it("un tocco senza trascinare non è un riquadro", () => {
  expect(isAbbastanzaGrande(fraDuePunti({ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.505 }))).toBe(false);
});

it("si prende il pezzo più piccolo sotto il dito", () => {
  const fondo = { n: 1, riquadro: { x: 0, y: 0, w: 1, h: 1 } };
  const lettera = { n: 2, riquadro: { x: 0.4, y: 0.4, w: 0.1, h: 0.1 } };
  expect(pezzoIn([lettera, fondo], { x: 0.45, y: 0.45 })).toBe(lettera);
  expect(pezzoIn([lettera, fondo], { x: 0.1, y: 0.1 })).toBe(fondo);
  expect(pezzoIn([lettera], { x: 0.1, y: 0.1 })).toBeNull();
});
