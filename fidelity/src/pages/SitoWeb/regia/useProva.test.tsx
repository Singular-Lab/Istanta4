// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRegia } from "../../../../lib/sitoWeb/percorsi";
import type { AnteprimaRegia, RichiestaAnteprimaRegia } from "../../../../lib/sitoWeb/regia/tipi";
import { anteprimaDiProva, contenutoDiProva } from "./datiDiProva";
import { useProva } from "./useProva";

// L'anteprima dal vivo: aspetta una pausa, scarta le risposte vecchie e in caso di errore tiene l'ultima buona.

vi.mock("../../../../lib/server_call", () => ({ ServerCall: { post: vi.fn() } }));
// Gli indirizzi restano relativi, come in produzione
vi.hoisted(() => vi.stubEnv("VITE_API_URL", "/api"));

import { ServerCall } from "../../../../lib/server_call";

const conFondo = (fondo: string | null) => contenutoDiProva({ fondo });
const PARTENZA = conFondo(null);

/** Le richieste arrivate al server, con il fondo chiesto e come rispondere. */
let arrivate: Array<{ percorso: string; fondo: string | null; rispondi: (prova: AnteprimaRegia) => void; rifiuta: (errore: Error) => void }>;

const apri = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Contorno = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(({ idKit, contenuto }) => useProva(idKit, contenuto, "2027-01-20", null), {
    initialProps: { idKit: "k1", contenuto: PARTENZA },
    wrapper: Contorno,
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  arrivate = [];
  vi.mocked(ServerCall.post).mockImplementation(
    (percorso: string, corpo: unknown) =>
      new Promise((rispondi, rifiuta) =>
        arrivate.push({ percorso, fondo: (corpo as RichiestaAnteprimaRegia).regia.fondo, rispondi: rispondi as (prova: AnteprimaRegia) => void, rifiuta })
      )
  );
});

describe("useProva", () => {
  it("chi cambia tre volte di fila fa una richiesta sola, con l'ultima scelta", async () => {
    const { result, rerender } = apri();
    ["#110000", "#220000", "#330000"].forEach(fondo => rerender({ idKit: "k1", contenuto: conFondo(fondo) }));
    expect(result.current.inArrivo).toBe(true);
    await waitFor(() => expect(arrivate.map(({ fondo }) => fondo)).toEqual([null, "#330000"]));
    expect(arrivate[1].percorso).toBe(apiRegia.prova("k1"));
  });

  it("una risposta arrivata tardi non prende il posto di quella giusta", async () => {
    const { result, rerender } = apri();
    rerender({ idKit: "k1", contenuto: conFondo("#110000") });
    await waitFor(() => expect(arrivate).toHaveLength(2));
    const giusta = anteprimaDiProva();
    await act(async () => arrivate[1].rispondi(giusta));
    await waitFor(() => expect(result.current.prova).toBe(giusta));
    await act(async () => arrivate[0].rispondi(anteprimaDiProva({ voci: [] })));
    expect(result.current.prova).toBe(giusta);
  });

  it("se non riesce resta l'ultima pagina buona, con il motivo; cambiando volantino no", async () => {
    const { result, rerender } = apri();
    const buona = anteprimaDiProva();
    await act(async () => arrivate[0].rispondi(buona));
    await waitFor(() => expect(result.current.prova).toBe(buona));

    rerender({ idKit: "k1", contenuto: conFondo("#110000") });
    await waitFor(() => expect(arrivate).toHaveLength(2));
    await act(async () => arrivate[1].rifiuta(new Error("Servizio non raggiungibile")));
    await waitFor(() => expect(result.current.errore?.message).toBe("Servizio non raggiungibile"));
    expect(result.current.prova).toBe(buona);

    rerender({ idKit: "k2", contenuto: PARTENZA });
    expect(result.current.prova).toBeNull();
  });
});
