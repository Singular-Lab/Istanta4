import { readFileSync } from "node:fs";
import { parse, type Root, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

const stili = parse(readFileSync(new URL("../../assets/css/themes/echo.css", import.meta.url), "utf8"));

function regolaDentro(contenitore: Root | Rule, selettore: string): Rule {
  const regola = contenitore.nodes.find(
    (nodo): nodo is Rule => nodo.type === "rule" && nodo.selector === selettore,
  );
  if (!regola) throw new Error(`Regola CSS non trovata: ${selettore}`);
  return regola;
}

function dichiarazioni(regola: Rule) {
  return regola.nodes.filter((nodo) => nodo.type === "decl");
}

const menu = regolaDentro(regolaDentro(stili, ".echo"), ".side-menu");
const voce = regolaDentro(menu, "&__link");
const hover = regolaDentro(voce, "&:hover:not(.side-menu__link--disabled):not(.side-menu__link--active)");
const icona = regolaDentro(voce, "&__icon");
const iconaHover = regolaDentro(hover, ".side-menu__link__icon");

describe("stili del menu laterale Echo", () => {
  it("cambia subito sfondo, testo e opacità dell'icona durante l'hover", () => {
    expect(dichiarazioni(hover).map(({ prop }) => prop)).toEqual(expect.arrayContaining(["background", "color"]));
    expect(dichiarazioni(iconaHover).find(({ prop }) => prop === "opacity")?.value).toBe("1");

    for (const stato of [voce, hover, icona, iconaHover]) {
      const proprieta = dichiarazioni(stato).map(({ prop }) => prop);
      expect(proprieta.filter((prop) => /^transition(?:-|$)/.test(prop)), stato.selector).toEqual([]);
    }
  });

  it("mantiene distinti il focus e la voce attiva e anima ancora il sottomenu", () => {
    const focus = regolaDentro(voce, "&:focus-visible");
    const attiva = regolaDentro(voce, "&--active");
    const sottomenu = regolaDentro(menu, "&__submenu");

    expect(dichiarazioni(focus).some(({ prop }) => prop === "outline")).toBe(true);
    expect(dichiarazioni(attiva).some(({ prop }) => prop === "background")).toBe(true);
    expect(dichiarazioni(sottomenu).find(({ prop }) => prop === "transition")?.value).toContain("grid-template-rows");
  });
});
