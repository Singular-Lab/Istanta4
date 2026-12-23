// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "./sanitizeHtml";
import { haColoriPropri, haTesto } from "./testoFormattato";

describe("sanitizeHtml", () => {
  it("conserva la formattazione dell'editor", () => {
    expect(
      sanitizeHtml('<h2 style="text-align: center;"><span style="color: rgb(255, 0, 0); font-size: 24px;">Titolo</span></h2><p><s>via</s> H<sub>2</sub>O</p>')
    ).toBe('<h2 style="text-align: center;"><span style="color: rgb(255, 0, 0); font-size: 24px;">Titolo</span></h2><p><s>via</s> H<sub>2</sub>O</p>');
  });

  it("toglie gli stili che l'editor non applica", () => {
    expect(sanitizeHtml('<p style="position: fixed; inset: 0; z-index: 9999; color: red">x</p>')).toBe('<p style="color: red;">x</p>');
    expect(sanitizeHtml('<p style="background-color: url(https://esempio.it/a.png)">x</p>')).toBe("<p>x</p>");
    expect(sanitizeHtml('<p style="color: var(--x); font-size: 900px; constructor: a">x</p>')).toBe("<p>x</p>");
  });

  it("toglie script, gestori di eventi e indirizzi pericolosi", () => {
    const pulito = sanitizeHtml('<p onclick="a()">x</p><a href="javascript:a()">y</a><img src=x onerror="a()">');
    expect(pulito).toBe("<p>x</p><a>y</a>");
    expect(sanitizeHtml("<script>a()</script>")).not.toContain("<script");
  });
});

describe("testo formattato", () => {
  it("riconosce un testo vuoto con o senza classi", () => {
    expect(haTesto('<p class="editor-paragraph"><br></p>')).toBe(false);
    expect(haTesto('<p class="_editor-paragraph_1a2b3"><br></p>')).toBe(false);
    expect(haTesto(null)).toBe(false);
    expect(haTesto("<p>Ciao</p>")).toBe(true);
    expect(haTesto('<p><img src="a.png"></p>')).toBe(true);
  });

  it("riconosce i colori scelti da chi scrive", () => {
    expect(haColoriPropri('<span style="background-color: #ffff00;">x</span>')).toBe(true);
    expect(haColoriPropri('<p style="text-align: center;">color: x</p>')).toBe(false);
  });
});
