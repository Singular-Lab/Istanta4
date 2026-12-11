// @vitest-environment jsdom
import { matchRoutes, type RouteObject } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const finti = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/components/AppErrorFallback", () => ({ RouteErrorFallback: () => null }));
vi.mock("@/components/ErrorPage", () => ({ default: () => null }));
vi.mock("@/components/NotFoundPage", () => ({ default: () => null }));
vi.mock("../../lib/server_call", () => ({ ServerCall: { get: finti.get, getUrl: () => "" } }));

import routes from ".";

const indirizzoPrincipale = async () => {
  const indice = routes.find((r) => r.index) as RouteObject;
  return (await (indice.loader as () => Promise<Response>)()) as Response;
};

describe("indirizzo principale", () => {
  beforeEach(() => {
    finti.get.mockReset();
  });

  it("porta alla pagina iniziale del menu dell'utente", async () => {
    finti.get.mockResolvedValue({ percorso: "/category/dashboard" });

    const risposta = await indirizzoPrincipale();

    expect(finti.get).toHaveBeenCalledWith("/menu/pagina-iniziale");
    expect(risposta.status).toBe(302);
    expect(risposta.headers.get("Location")).toBe("/category/dashboard");
  });

  it.each([
    ["senza pagina iniziale", { percorso: null }],
    ["con un indirizzo esterno", { percorso: "//sito-esterno.example/x" }],
    ["con un indirizzo non relativo", { percorso: "https://sito-esterno.example" }],
  ])("%s porta allo Storico volantini", async (_caso, risposta) => {
    finti.get.mockResolvedValue(risposta);

    expect((await indirizzoPrincipale()).headers.get("Location")).toBe("/storico-volantini");
  });

  it("se la richiesta fallisce, sessione scaduta compresa, porta allo Storico volantini", async () => {
    finti.get.mockRejectedValue(new Error("401"));

    expect((await indirizzoPrincipale()).headers.get("Location")).toBe("/storico-volantini");
  });
});

describe("vecchi indirizzi della panoramica dei volantini", () => {
  beforeEach(() => {
    finti.get.mockReset();
  });

  const vaiA = async (percorso: string) => {
    const rotta = matchRoutes(routes, percorso)!.at(-1)!.route as RouteObject;
    expect(rotta.path).not.toBe("*");
    expect(rotta.lazy ?? rotta.Component ?? rotta.element).toBeUndefined();
    return (await (rotta.loader as () => Promise<Response>)()) as Response;
  };

  it.each(["/gdo/dashboard", "/dashboard"])("%s apre la pagina iniziale dell'utente, senza una pagina propria", async (percorso) => {
    finti.get.mockResolvedValue({ percorso: "/category/dashboard" });

    const risposta = await vaiA(percorso);

    expect(finti.get).toHaveBeenCalledWith("/menu/pagina-iniziale");
    expect(risposta.status).toBe(302);
    expect(risposta.headers.get("Location")).toBe("/category/dashboard");
  });
});
