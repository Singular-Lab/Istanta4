// @vitest-environment jsdom
import { matchRoutes, type RouteObject } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/AppErrorFallback", () => ({ RouteErrorFallback: () => null }));
vi.mock("@/components/ErrorPage", () => ({ default: () => null }));
vi.mock("@/components/NotFoundPage", () => ({ default: () => null }));

import { paginaPer, VOCI_DI_MENU } from "../../lib/accessi/pagine";
import routes from ".";

const rotta = (percorso: string) => matchRoutes(routes, percorso)!.at(-1)!.route as RouteObject;

describe("pagine rimosse", () => {
  it("/promozioni porta alle promozioni in corso", async () => {
    const risposta = (await (rotta("/promozioni").loader as any)({})) as Response;

    expect(risposta.status).toBe(302);
    expect(risposta.headers.get("Location")).toBe("/promozioni/in-corso");
  });

  it.each(["/gdo/dashboard", "/dashboard"])("la panoramica dei volantini (%s) non è nel catalogo né fra le voci di menu", (percorso) => {
    expect(paginaPer(percorso)).toBeUndefined();
    expect(VOCI_DI_MENU.map(voce => voce.percorso)).not.toContain(percorso);
    expect(VOCI_DI_MENU.map(voce => voce.titolo)).not.toContain("Panoramica volantini");
  });

  it("la conferma dell'opt-in WhatsApp non esiste più", () => {
    expect(rotta("/whatsapp/confirm-opt-in/gdo-1").path).toBe("*");
  });

  describe("le pagine delle API esterne del plugin non esistono più", () => {
    const pagine = ["/gestione-api/keys", "/gestione-api/plugin"];
    const documentazione = [
      "/documentazione/panoramica",
      "/documentazione/guida-rapida",
      "/documentazione/api",
      "/documentazione/plugin",
      "/documentazione/filter-templates",
      "/documentazione/statistiche",
    ];

    it.each([...pagine, ...documentazione])("%s porta alla pagina non trovata", (percorso) => {
      expect(rotta(percorso).path).toBe("*");
    });

    it.each(pagine)("%s non è nel catalogo né fra le voci di menu", (percorso) => {
      expect(paginaPer(percorso)).toBeUndefined();
      expect(VOCI_DI_MENU.map(voce => voce.percorso)).not.toContain(percorso);
    });

    it("le altre pagine delle API e la documentazione dei dati restano", () => {
      for (const percorso of ["/gestione-api/query", "/gestione-api/statistiche", "/gestione-api/test", "/documentazione", "/documentazione/riferimento"]) {
        expect(rotta(percorso).path).not.toBe("*");
      }
    });
  });
});
