// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { temaScuroApplicato, useTemaScuro } from "./useTemaScuro";

// Il tema scuro e' la classe "dark" su <html>: chi disegna con colori letti al momento (grafici,
// worker) si ridisegna quando cambia, senza ricaricare la pagina.

const radice = () => document.documentElement.classList;

afterEach(() => {
  radice().remove("dark", "altra");
  vi.restoreAllMocks();
});

describe("useTemaScuro", () => {
  it("vale il tema applicato su <html> e lo segue quando cambia", async () => {
    radice().add("dark");
    const { result } = renderHook(() => useTemaScuro());
    expect(result.current).toBe(true);

    act(() => radice().remove("dark"));
    await waitFor(() => expect(result.current).toBe(false));

    act(() => radice().add("dark"));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("le altre classi di <html> non ridisegnano il componente", async () => {
    let disegni = 0;
    const { result } = renderHook(() => {
      disegni++;
      return useTemaScuro();
    });
    expect(disegni).toBe(1);

    // L'osservatore avvisa dopo il cambio (microtask): l'attesa lo lascia arrivare
    await act(async () => {
      radice().add("altra");
    });
    expect(disegni).toBe(1);

    act(() => radice().add("dark"));
    await waitFor(() => expect(result.current).toBe(true));
    // Un solo disegno in piu': quello del tema scuro
    expect(disegni).toBe(2);
  });

  it("un solo osservatore per tutti i componenti, spento quando l'ultimo smette di ascoltare", () => {
    const osserva = vi.spyOn(MutationObserver.prototype, "observe");
    const spegni = vi.spyOn(MutationObserver.prototype, "disconnect");

    const primo = renderHook(() => useTemaScuro());
    const secondo = renderHook(() => useTemaScuro());
    expect(osserva).toHaveBeenCalledTimes(1);
    expect(osserva).toHaveBeenCalledWith(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    primo.unmount();
    expect(spegni).not.toHaveBeenCalled();

    secondo.unmount();
    expect(spegni).toHaveBeenCalledTimes(1);
  });

  it("riaccende l'osservatore per chi torna ad ascoltare", async () => {
    renderHook(() => useTemaScuro()).unmount();

    const { result } = renderHook(() => useTemaScuro());
    act(() => radice().add("dark"));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("lato server vale il tema chiaro, anche con la classe dark", () => {
    radice().add("dark");
    const Tema = () => (useTemaScuro() ? "scuro" : "chiaro");
    expect(renderToString(createElement(Tema))).toBe("chiaro");
  });
});

describe("temaScuroApplicato", () => {
  it("legge la classe dark di <html> al momento della chiamata", () => {
    expect(temaScuroApplicato()).toBe(false);
    radice().add("dark");
    expect(temaScuroApplicato()).toBe(true);
  });
});
