// @vitest-environment jsdom
import type { RouteObject } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { paginaPer } from "../../lib/accessi/pagine";

vi.mock("@/components/AppErrorFallback", () => ({ RouteErrorFallback: () => null }));
vi.mock("@/components/ErrorPage", () => ({ default: () => null }));
vi.mock("@/components/NotFoundPage", () => ({ default: () => null }));

import routes from ".";

/** Rotte a schermo intero, fuori dal layout, che verificano comunque la sessione e la pagina. */
const PROTETTE_FUORI_DAL_LAYOUT = [
  "/promozioni/in-corso/dettagli/:idPromo/menabo",
  "/promozioni/storico/dettagli/:idPromo/menabo",
  "/promozioni/in-corso/dettagli/:idPromo/anteprima-tracciato/:idTracciato",
  "/promozioni/storico/dettagli/:idPromo/anteprima-tracciato/:idTracciato",
  "webliant/workspace/editor",
  "/sito-web",
  "/anteprima-sito/kit/:idKit",
];

const unisci = (base: string, path?: string) =>
  path === undefined ? base : `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;

/** Percorsi delle pagine vere (con componente) dentro il layout principale. */
const pagineDelLayout = (nodi: RouteObject[], base: string): string[] =>
  nodi.flatMap((r) => {
    const percorso = unisci(base, r.path);
    const figli = r.children ? pagineDelLayout(r.children, percorso) : [];
    const ePagina = !!(r.lazy || r.Component || r.element) && r.path !== "*" && !r.index;
    return ePagina && r.path !== undefined ? [percorso, ...figli] : figli;
  });

describe("catalogo delle pagine", () => {
  const layout = routes.find((r) => r.path === "/")!;
  const percorsi = [...pagineDelLayout(layout.children ?? [], "/"), ...PROTETTE_FUORI_DAL_LAYOUT];

  it("ogni pagina protetta del router ha una voce nel catalogo dei permessi", () => {
    const mancanti = percorsi.filter((p) => !paginaPer(p.replace(/:[^/]+/g, "x")));
    expect(mancanti).toEqual([]);
  });

  it("i punti vendita hanno consultazione e gestione, ciascuna col suo permesso", () => {
    expect(percorsi).toEqual(expect.arrayContaining([
      "/punti-vendita",
      "/punti-vendita/:id",
      "/gestione-interna/punti-vendita",
      "/gestione-interna/punti-vendita/:id",
    ]));
    expect(paginaPer("/punti-vendita/x")?.permesso).toBe("gdo.visualizza");
    expect(paginaPer("/gestione-interna/punti-vendita/x")?.permesso).toBe("gdo.gestisci_punti_vendita");
  });

  it("il sito web e l'anteprima di un kit stanno fuori dal layout, ciascuno col suo permesso", () => {
    const dentro = pagineDelLayout(layout.children ?? [], "/");
    expect(dentro.filter((p) => /^\/(anteprima-sito|sito-web)/.test(p))).toEqual([]);
    expect(paginaPer("/sito-web")?.permesso).toBe("webpliant.cura_sito");
    expect(paginaPer("/anteprima-sito/kit/x")?.permesso).toBe("kit_runtime.visualizza");
  });

  it("le rotte fuori dal layout esistono davvero nel router", () => {
    const radici = routes.map((r) => r.path);
    for (const p of PROTETTE_FUORI_DAL_LAYOUT) expect(radici).toContain(p);
  });
});
