// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { urlPaginaDaLeggere } from "@/utils/materiali";
import { ATTESA_NUOVO_TENTATIVO, esitoPaginaAlta, TENTATIVI_MASSIMI, usePaginaAltaPronta } from "./paginaAlta";

// La pagina a 300 dpi di Olimpo si mette sopra quella a 150 solo quando Olimpo dichiara di fornirla
// davvero a 300 dpi; finché fornisce il ripiego a 150 la si richiede a intervalli (task a169f847)

describe("esitoPaginaAlta: cosa fare della risposta di Olimpo", () => {
  it("pronta quando Olimpo dichiara 300 dpi, o non dichiara niente (Olimpo precedente ai 300 dpi)", () => {
    expect(esitoPaginaAlta(200, "300")).toBe("pronta");
    expect(esitoPaginaAlta(200, null)).toBe("pronta");
  });

  it("da richiedere quando Olimpo fornisce ancora la pagina a 150 dpi, quando non risponde o ha un guasto", () => {
    expect(esitoPaginaAlta(200, "150")).toBe("riprova");
    expect(esitoPaginaAlta(200, " 150 ")).toBe("riprova");
    expect(esitoPaginaAlta(null, null)).toBe("riprova");
    expect(esitoPaginaAlta(502, null)).toBe("riprova");
    expect(esitoPaginaAlta(504, null)).toBe("riprova");
  });

  it("assente quando Olimpo rifiuta la richiesta: la pagina resta a 150 dpi", () => {
    expect(esitoPaginaAlta(400, null)).toBe("assente");
    expect(esitoPaginaAlta(404, "300")).toBe("assente");
  });
});

describe("usePaginaAltaPronta", () => {
  const URL_ALTA = urlPaginaDaLeggere("olimpo-1", 2);
  /** Le risposte di Olimpo in ordine: risoluzione dichiarata, stato HTTP o rete assente. */
  let risposte: Array<{ dpi?: string | null; stato?: number } | "rete">;
  let richiesta: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    risposte = [];
    richiesta = vi.fn(async () => {
      const risposta = risposte.length > 1 ? risposte.shift() : risposte[0];
      if (risposta === "rete" || risposta === undefined) throw new TypeError("Failed to fetch");
      const dpi = risposta.dpi === undefined ? "300" : risposta.dpi;
      return { status: risposta.stato ?? 200, headers: { get: (nome: string) => (nome.toLowerCase() === "x-olimpo-dpi" ? dpi : null) } };
    });
    vi.stubGlobal("fetch", richiesta);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Lascia rispondere Olimpo e passare il tempo indicato. */
  const passa = async (millisecondi = 0) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(millisecondi);
    });
  };

  it("chiede a Olimpo solo l'intestazione, senza cache, e dà la pagina quando è a 300 dpi", async () => {
    risposte = [{ dpi: "300" }];
    const { result } = renderHook(() => usePaginaAltaPronta(URL_ALTA));
    expect(result.current).toBeNull();

    await passa();
    expect(result.current).toBe(URL_ALTA);
    expect(richiesta).toHaveBeenCalledTimes(1);
    expect(richiesta).toHaveBeenCalledWith(URL_ALTA, expect.objectContaining({ method: "HEAD", cache: "no-store", credentials: "include" }));
  });

  it("finché Olimpo fornisce il ripiego a 150 dpi niente pagina; la richiede dopo l'attesa e la dà appena è a 300", async () => {
    risposte = [{ dpi: "150" }, { dpi: "150" }, { dpi: "300" }];
    const { result } = renderHook(() => usePaginaAltaPronta(URL_ALTA));

    await passa();
    expect(result.current).toBeNull();
    expect(richiesta).toHaveBeenCalledTimes(1);

    // Prima dell'attesa nessuna nuova richiesta
    await passa(ATTESA_NUOVO_TENTATIVO - 1);
    expect(richiesta).toHaveBeenCalledTimes(1);

    await passa(1);
    expect(richiesta).toHaveBeenCalledTimes(2);
    expect(result.current).toBeNull();

    await passa(ATTESA_NUOVO_TENTATIVO);
    expect(richiesta).toHaveBeenCalledTimes(3);
    expect(result.current).toBe(URL_ALTA);

    // Pronta: nessun'altra richiesta
    await passa(5 * ATTESA_NUOVO_TENTATIVO);
    expect(richiesta).toHaveBeenCalledTimes(3);
  });

  it("senza rete riprova più tardi", async () => {
    risposte = ["rete", { dpi: "300" }];
    const { result } = renderHook(() => usePaginaAltaPronta(URL_ALTA));

    await passa();
    expect(result.current).toBeNull();
    await passa(ATTESA_NUOVO_TENTATIVO);
    expect(result.current).toBe(URL_ALTA);
  });

  it("smette di chiedere quando la pagina non serve più (pagina girata o zoom tornato indietro)", async () => {
    risposte = [{ dpi: "150" }];
    const { result, rerender } = renderHook(({ url }: { url: string | null }) => usePaginaAltaPronta(url), {
      initialProps: { url: URL_ALTA as string | null },
    });
    await passa();
    expect(richiesta).toHaveBeenCalledTimes(1);

    rerender({ url: null });
    await passa(3 * ATTESA_NUOVO_TENTATIVO);
    expect(richiesta).toHaveBeenCalledTimes(1);
    expect(result.current).toBeNull();
  });

  it("smette anche quando il componente sparisce", async () => {
    risposte = [{ dpi: "150" }];
    const { unmount } = renderHook(() => usePaginaAltaPronta(URL_ALTA));
    await passa();
    unmount();

    await passa(3 * ATTESA_NUOVO_TENTATIVO);
    expect(richiesta).toHaveBeenCalledTimes(1);
  });

  it("dopo i tentativi massimi la pagina resta a 150 dpi", async () => {
    risposte = [{ dpi: "150" }];
    const { result } = renderHook(() => usePaginaAltaPronta(URL_ALTA));

    await passa((TENTATIVI_MASSIMI + 5) * ATTESA_NUOVO_TENTATIVO);
    expect(richiesta).toHaveBeenCalledTimes(TENTATIVI_MASSIMI);
    expect(result.current).toBeNull();
  });

  it("con la richiesta rifiutata da Olimpo non riprova", async () => {
    risposte = [{ stato: 400, dpi: null }];
    const { result } = renderHook(() => usePaginaAltaPronta(URL_ALTA));

    await passa(3 * ATTESA_NUOVO_TENTATIVO);
    expect(richiesta).toHaveBeenCalledTimes(1);
    expect(result.current).toBeNull();
  });

  it("senza pagina da leggere non chiede niente", async () => {
    const { result } = renderHook(() => usePaginaAltaPronta(null));

    await passa(ATTESA_NUOVO_TENTATIVO);
    expect(richiesta).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
  });
});
