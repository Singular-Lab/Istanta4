import type { GeometriaPagina } from "../../../../lib/insightVolantino/tipi";

/* Il riquadro del titolo disegnato sulla copertina: misure da 0 a 1, come quelle del contratto. */

/** Con meno di così il server non lo accetta. */
export const LATO_MINIMO = 0.02;

const fra = (valore: number, minimo: number, massimo: number): number => Math.min(massimo, Math.max(minimo, valore));

export interface Punto {
  x: number;
  y: number;
}

/** Da un angolo all'altro, in qualunque verso si trascini, sempre dentro la pagina. */
export function fraDuePunti(a: Punto, b: Punto): GeometriaPagina {
  const [x1, x2] = [fra(Math.min(a.x, b.x), 0, 1), fra(Math.max(a.x, b.x), 0, 1)];
  const [y1, y2] = [fra(Math.min(a.y, b.y), 0, 1), fra(Math.max(a.y, b.y), 0, 1)];
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export const spostato = ({ x, y, w, h }: GeometriaPagina, dx: number, dy: number): GeometriaPagina => ({
  x: fra(x + dx, 0, 1 - w),
  y: fra(y + dy, 0, 1 - h),
  w,
  h,
});

/** L'angolo in alto a sinistra resta fermo. */
export const ridimensionato = ({ x, y, w, h }: GeometriaPagina, dw: number, dh: number): GeometriaPagina => ({
  x,
  y,
  w: fra(w + dw, LATO_MINIMO, 1 - x),
  h: fra(h + dh, LATO_MINIMO, 1 - y),
});

export const isAbbastanzaGrande = ({ w, h }: GeometriaPagina): boolean => w >= LATO_MINIMO && h >= LATO_MINIMO;

const contiene = ({ x, y, w, h }: GeometriaPagina, punto: Punto): boolean => punto.x >= x && punto.x <= x + w && punto.y >= y && punto.y <= y + h;

/** Il pezzo toccato: il più piccolo sotto il punto, perché quelli grandi stanno dietro. */
export function pezzoIn<T extends { riquadro: GeometriaPagina }>(pezzi: readonly T[], punto: Punto): T | null {
  const sotto = pezzi.filter(({ riquadro }) => contiene(riquadro, punto));
  return sotto.reduce<T | null>((minimo, pezzo) => {
    const area = pezzo.riquadro.w * pezzo.riquadro.h;
    return minimo && minimo.riquadro.w * minimo.riquadro.h <= area ? minimo : pezzo;
  }, null);
}
