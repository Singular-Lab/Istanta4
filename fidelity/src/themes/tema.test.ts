// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInThisContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  avviaTema,
  CHIAVE_TEMA,
  leggiPreferenzaTema,
  PERCORSI_SENZA_TEMA,
  PREFERENZA_TEMA_PREDEFINITA,
  percorsoSenzaTema,
  temaScuro,
  type PreferenzaTema,
} from "./tema";

const SCRIPT_INIZIALE = readFileSync(resolve(__dirname, "../../public/tema.js"), "utf8");

/** matchMedia finto: `scuro` dice se il sistema operativo e' nel tema scuro, `cambia` lo modifica. */
function sistemaOperativo(scuro: boolean) {
  const ascoltatori = new Set<() => void>();
  const media = {
    matches: scuro,
    media: "(prefers-color-scheme: dark)",
    addEventListener: (_: string, f: () => void) => ascoltatori.add(f),
    removeEventListener: (_: string, f: () => void) => ascoltatori.delete(f),
  };
  vi.stubGlobal("matchMedia", vi.fn(() => media));
  return {
    cambia(nuovo: boolean) {
      media.matches = nuovo;
      ascoltatori.forEach((f) => f());
    },
    ascoltatori,
  };
}

/** Negozio e router minimi, con la stessa forma di quelli dell'app. */
function negozioERouter(preferenza: PreferenzaTema, percorso = "/promozioni/in-corso") {
  let stato = { tema: { preferenza } };
  const ascoltatoriNegozio = new Set<() => void>();
  const ascoltatoriRouter = new Set<() => void>();
  const router = { state: { location: { pathname: percorso } }, subscribe: (f: () => void) => (ascoltatoriRouter.add(f), () => ascoltatoriRouter.delete(f)) };
  return {
    negozio: { getState: () => stato, subscribe: (f: () => void) => (ascoltatoriNegozio.add(f), () => ascoltatoriNegozio.delete(f)) },
    router,
    scegli(nuova: PreferenzaTema) {
      stato = { tema: { preferenza: nuova } };
      ascoltatoriNegozio.forEach((f) => f());
    },
    vaiA(nuovo: string) {
      router.state = { location: { pathname: nuovo } };
      ascoltatoriRouter.forEach((f) => f());
    },
  };
}

const scuroSuHtml = () => document.documentElement.classList.contains("dark");

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  window.history.pushState({}, "", "/");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("preferenza del tema", () => {
  it("senza una scelta vale Chiaro", () => {
    expect(PREFERENZA_TEMA_PREDEFINITA).toBe("chiaro");
    expect(leggiPreferenzaTema()).toBe("chiaro");
  });

  it("una scelta Sistema gia' fatta resta Sistema", () => {
    localStorage.setItem(CHIAVE_TEMA, "sistema");
    expect(leggiPreferenzaTema()).toBe("sistema");
  });

  it("legge la scelta ricordata nel browser", () => {
    localStorage.setItem(CHIAVE_TEMA, "scuro");
    expect(leggiPreferenzaTema()).toBe("scuro");
  });

  it("un valore non valido vale Chiaro", () => {
    localStorage.setItem(CHIAVE_TEMA, "notte");
    expect(leggiPreferenzaTema()).toBe("chiaro");
  });
});

describe("tema da applicare", () => {
  it.each([
    ["chiaro", false, false],
    ["chiaro", true, false],
    ["scuro", false, true],
    ["scuro", true, true],
    ["sistema", false, false],
    ["sistema", true, true],
  ] as const)("con la scelta %s e il sistema scuro=%s la pagina e' scura=%s", (preferenza, sistema, atteso) => {
    expect(temaScuro(preferenza, sistema, "/volantini/attivi")).toBe(atteso);
  });

  it("il WebPliant pubblico e il display del punto vendita restano chiari", () => {
    for (const percorso of ["/webpliant", "/webpliant/volantino", "/display/files"]) {
      expect(percorsoSenzaTema(percorso)).toBe(true);
      expect(temaScuro("scuro", true, percorso)).toBe(false);
    }
    // Un percorso che comincia con le stesse lettere non e' escluso
    expect(percorsoSenzaTema("/webpliant-disponibili")).toBe(false);
    expect(percorsoSenzaTema("/webliant/workspace")).toBe(false);
    // L'editor dei workspace segue il tema: resta chiara solo la pagina in modifica
    expect(temaScuro("scuro", false, "/webliant/workspace/editor")).toBe(true);
  });
});

describe("avviaTema", () => {
  it("applica subito la scelta e la cambia senza ricaricare", () => {
    sistemaOperativo(false);
    const app = negozioERouter("sistema");
    avviaTema(app.negozio, app.router);
    expect(scuroSuHtml()).toBe(false);

    app.scegli("scuro");
    expect(scuroSuHtml()).toBe(true);

    app.scegli("chiaro");
    expect(scuroSuHtml()).toBe(false);
  });

  it("con Sistema segue il sistema operativo quando cambia", () => {
    const sistema = sistemaOperativo(false);
    const app = negozioERouter("sistema");
    avviaTema(app.negozio, app.router);

    sistema.cambia(true);
    expect(scuroSuHtml()).toBe(true);
    sistema.cambia(false);
    expect(scuroSuHtml()).toBe(false);
  });

  it("alla prima apertura resta chiara anche se il sistema operativo e' scuro", () => {
    const sistema = sistemaOperativo(true);
    const app = negozioERouter(leggiPreferenzaTema());
    avviaTema(app.negozio, app.router);
    expect(scuroSuHtml()).toBe(false);
    sistema.cambia(true);
    expect(scuroSuHtml()).toBe(false);
  });

  it("con Chiaro resta chiara anche se il sistema operativo e' scuro", () => {
    const sistema = sistemaOperativo(true);
    const app = negozioERouter("chiaro");
    avviaTema(app.negozio, app.router);
    sistema.cambia(true);
    expect(scuroSuHtml()).toBe(false);
  });

  it("passando al WebPliant pubblico torna chiara, e scura al ritorno", () => {
    sistemaOperativo(false);
    const app = negozioERouter("scuro");
    avviaTema(app.negozio, app.router);
    expect(scuroSuHtml()).toBe(true);

    app.vaiA("/webpliant/volantino");
    expect(scuroSuHtml()).toBe(false);

    app.vaiA("/volantini/attivi");
    expect(scuroSuHtml()).toBe(true);
  });

  it("smette di seguire preferenza, pagina e sistema quando viene fermato", () => {
    const sistema = sistemaOperativo(false);
    const app = negozioERouter("chiaro");
    const ferma = avviaTema(app.negozio, app.router);
    ferma();

    app.scegli("scuro");
    sistema.cambia(true);
    expect(scuroSuHtml()).toBe(false);
    expect(sistema.ascoltatori.size).toBe(0);
  });
});

describe("public/tema.js, prima di React", () => {
  // Come lo esegue il browser: uno script classico nel contesto globale della pagina
  const eseguiScript = () => runInThisContext(SCRIPT_INIZIALE);

  it("esclude gli stessi percorsi di tema.ts", () => {
    const elenco = /PERCORSI_SENZA_TEMA = (\[[^\]]*\])/.exec(SCRIPT_INIZIALE)?.[1];
    expect(elenco && JSON.parse(elenco)).toEqual([...PERCORSI_SENZA_TEMA]);
    expect(SCRIPT_INIZIALE).toContain(`getItem("${CHIAVE_TEMA}")`);
  });

  it.each([
    [null, false, "/hub"],
    [null, true, "/hub"],
    ["chiaro", true, "/promozioni/in-corso"],
    ["scuro", false, "/login"],
    ["sistema", true, "/volantini/attivi"],
    ["notte", true, "/volantini/attivi"],
    ["scuro", true, "/webpliant/volantino"],
    ["scuro", false, "/display/files"],
  ] as const)("con la scelta %s, sistema scuro=%s, su %s da' lo stesso tema di temaScuro", (salvata, sistema, percorso) => {
    sistemaOperativo(sistema);
    if (salvata !== null) localStorage.setItem(CHIAVE_TEMA, salvata);
    window.history.pushState({}, "", percorso);

    eseguiScript();

    expect(scuroSuHtml()).toBe(temaScuro(leggiPreferenzaTema(), sistema, percorso));
  });

  it.each([
    ["alla prima apertura", null],
    ["con una scelta non valida", "notte"],
  ] as const)("%s, con il sistema operativo scuro, la pagina parte chiara", (_, salvata) => {
    sistemaOperativo(true);
    if (salvata !== null) localStorage.setItem(CHIAVE_TEMA, salvata);
    window.history.pushState({}, "", "/hub");

    eseguiScript();

    expect(scuroSuHtml()).toBe(false);
  });

  it("con Sistema gia' scelto e il sistema operativo scuro la pagina parte scura", () => {
    sistemaOperativo(true);
    localStorage.setItem(CHIAVE_TEMA, "sistema");
    window.history.pushState({}, "", "/hub");

    eseguiScript();

    expect(scuroSuHtml()).toBe(true);
  });
});
