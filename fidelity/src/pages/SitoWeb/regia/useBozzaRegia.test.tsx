// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRegia } from "../../../../lib/sitoWeb/percorsi";
import { BLOCCHI_PREDEFINITI, VISIBILE_A_TUTTI, type BlocchiFissi, type Regia, type RegiaAperta } from "../../../../lib/sitoWeb/regia/tipi";
import { conAspetto, conBlocco, senzaBlocco } from "./contenuto";
import { contenutoDiProva, regiaDiProva } from "./datiDiProva";
import { useBozzaRegia } from "./useBozzaRegia";

// Le modifiche non salvate di una promozione: non si perdono cambiando area, e non coprono quelle degli altri
// senza che nessuno le abbia viste.

vi.mock("../../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
import { ServerCall } from "../../../../lib/server_call";

const Contorno = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
const conBozza = (versione: number, regia: Partial<Regia>, sito = 1): RegiaAperta =>
  regiaDiProva("k1", { versioni: { regia: versione, sito }, bozza: contenutoDiProva(regia) });

const NIENTE = { regia: false, fissi: false, spostati: [] };
const SOLO_LA_REGIA = { regia: true, fissi: false, spostati: [] };
const SENZA_FISSI: BlocchiFissi = { ...BLOCCHI_PREDEFINITI, blocchi: [] };

const apri = (letta: RegiaAperta = regiaDiProva("k1")) =>
  renderHook(({ aperta, idKit }) => useBozzaRegia(aperta, idKit), { initialProps: { aperta: letta, idKit: "k1" }, wrapper: Contorno });
type Hook = ReturnType<typeof apri>["result"];
const scegliFondo = ({ current }: Hook, fondo: string) => act(() => current.cambia(attuale => conAspetto(attuale, { fondo }, null, "a1")));

beforeEach(() => vi.clearAllMocks());

describe("modifiche degli altri", () => {
  it("senza modifiche mie la pagina segue le loro da sola", () => {
    const { result, rerender } = apri();
    rerender({ aperta: conBozza(2, { fondo: "#aa0000" }), idKit: "k1" });
    expect(result.current).toMatchObject({ modificata: false, conflitto: false, daPubblicare: SOLO_LA_REGIA });
    expect(result.current.contenuto.regia.fondo).toBe("#aa0000");
  });

  it("con modifiche mie avvisa, tiene il mio lavoro e fa scegliere", () => {
    const { result, rerender } = apri();
    scegliFondo(result, "#00aa00");
    const loro = conBozza(2, { fondo: "#aa0000", forma: "festa" });
    rerender({ aperta: loro, idKit: "k1" });
    expect(result.current).toMatchObject({ modificata: true, conflitto: true });
    expect(result.current.contenuto.regia.fondo).toBe("#00aa00");

    act(() => result.current.uniscile());
    expect(result.current.conflitto).toBe(false);
    expect(result.current.contenuto.regia).toMatchObject({ fondo: "#00aa00", forma: "festa" });
  });

  it("scegliendo le loro le mie si lasciano", () => {
    const { result, rerender } = apri();
    scegliFondo(result, "#00aa00");
    rerender({ aperta: conBozza(2, { fondo: "#aa0000" }), idKit: "k1" });
    act(() => result.current.usaLeSue());
    expect(result.current).toMatchObject({ modificata: false, conflitto: false });
    expect(result.current.contenuto.regia.fondo).toBe("#aa0000");
  });

  it("se cambiano solo le impostazioni del sito non chiede niente, e salva con la versione nuova", async () => {
    const { result, rerender } = apri();
    scegliFondo(result, "#00aa00");
    rerender({ aperta: regiaDiProva("k1", { versioni: { regia: 1, sito: 2 } }), idKit: "k1" });
    expect(result.current).toMatchObject({ modificata: true, conflitto: false });

    vi.mocked(ServerCall.put).mockResolvedValue(conBozza(2, { fondo: "#00aa00" }, 2));
    await act(() => result.current.salva());
    expect(ServerCall.put).toHaveBeenCalledWith(apiRegia.bozza("k1"), expect.objectContaining({ versioni: { regia: 1, sito: 2 } }));
  });

  it("un'altra area rimasta in memoria con una versione vecchia non riporta indietro le modifiche", () => {
    const { result, rerender } = apri(conBozza(3, { fondo: "#00aa00" }));
    rerender({ aperta: { ...regiaDiProva("k1-umbria"), versioni: { regia: 2, sito: 1 } }, idKit: "k1-umbria" });
    expect(result.current).toMatchObject({ modificata: false, conflitto: false });
    expect(result.current.contenuto.regia.fondo).toBe("#00aa00");
  });
});

describe("salvare", () => {
  it("un rifiuto lascia tutto com'era", async () => {
    const { result } = apri();
    scegliFondo(result, "#00aa00");
    vi.mocked(ServerCall.put).mockRejectedValue(Object.assign(new Error("Versione superata"), { httpStatus: 409 }));
    await act(() => expect(result.current.salva()).rejects.toThrow("Versione superata"));
    expect(result.current).toMatchObject({ modificata: true, inCorso: null });
    expect(result.current.contenuto.regia.fondo).toBe("#00aa00");
  });

  it("quello che si cambia durante il salvataggio resta da salvare", async () => {
    const { result } = apri();
    scegliFondo(result, "#00aa00");
    let rispondi: (regia: RegiaAperta) => void = () => {};
    vi.mocked(ServerCall.put).mockReturnValue(new Promise(risolvi => (rispondi = risolvi)));
    let salvataggio = Promise.resolve();
    act(() => void (salvataggio = result.current.salva()));
    expect(result.current.inCorso).toBe("salva");
    scegliFondo(result, "#0000aa");
    await act(async () => {
      rispondi(conBozza(2, { fondo: "#00aa00" }));
      await salvataggio;
    });
    expect(result.current).toMatchObject({ modificata: true, daPubblicare: SOLO_LA_REGIA, inCorso: null });
    expect(result.current.contenuto.regia.fondo).toBe("#0000aa");
  });

  it("pubblicando salva prima le modifiche, e pubblica la versione appena salvata", async () => {
    const { result } = apri();
    scegliFondo(result, "#00aa00");
    vi.mocked(ServerCall.put).mockResolvedValue(conBozza(2, { fondo: "#00aa00" }));
    vi.mocked(ServerCall.post).mockResolvedValue(
      regiaDiProva("k1", { versioni: { regia: 3, sito: 1 }, pubblicata: contenutoDiProva({ fondo: "#00aa00" }) })
    );
    await act(() => result.current.pubblica(true));
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.pubblica("k1"), { versioni: { regia: 2, sito: 1 }, fissi: true });
    expect(result.current).toMatchObject({ modificata: false, daPubblicare: NIENTE, daScartare: NIENTE });
  });

  it("tornando alla pubblicata chiama il server solo se c'è una bozza da scartare", async () => {
    const { result } = apri();
    scegliFondo(result, "#00aa00");
    await act(() => result.current.ripristina(true));
    expect(ServerCall.post).not.toHaveBeenCalled();
    expect(result.current.contenuto.regia.fondo).toBeNull();

    const conUnaBozza = apri(conBozza(2, { fondo: "#aa0000" })).result;
    vi.mocked(ServerCall.post).mockResolvedValue(regiaDiProva("k1", { versioni: { regia: 3, sito: 1 } }));
    await act(() => conUnaBozza.current.ripristina(true));
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.ripristina("k1"), { versioni: { regia: 2, sito: 1 }, fissi: true });
    expect(conUnaBozza.current).toMatchObject({ modificata: false, daPubblicare: NIENTE, daScartare: NIENTE });
  });

  it("una bozza disfatta a mano non ha niente da pubblicare, ma si può ancora scartare", () => {
    const { result } = apri(conBozza(2, { fondo: "#aa0000" }));
    act(() => result.current.cambia(attuale => conAspetto(attuale, { fondo: null }, null, "a1")));
    expect(result.current).toMatchObject({ modificata: true, daPubblicare: NIENTE, daScartare: SOLO_LA_REGIA });
  });
});

it("una sezione passata a tutte nella bozza e riportata qui a mano non cambia il sito, ma la bozza si scarta insieme", () => {
  const testo = { id: "b-1", tipo: "testo" as const, titolo: "Orari", testo: "Aperti la domenica", visibilita: VISIBILE_A_TUTTI };
  const pubblicata = contenutoDiProva({ blocchi: [testo] });
  const { result } = apri(regiaDiProva("k1", { pubblicata, bozza: conBlocco(pubblicata, { blocco: testo, posizione: "fine" }) }));
  expect(result.current).toMatchObject({ daPubblicare: { spostati: [testo] }, daScartare: { spostati: [testo] } });
  act(() => result.current.cambia(attuale => conBlocco(attuale, { blocco: testo, posizione: null })));
  expect(result.current).toMatchObject({ daPubblicare: NIENTE, daScartare: { regia: true, fissi: true, spostati: [testo] } });
});

describe("le sezioni di tutte le promozioni", () => {
  const togliFisso = ({ current }: Hook) => act(() => current.cambia(attuale => senzaBlocco(attuale, "b-sfogliabile")));

  it("pubblicando solo questa promozione restano nella bozza, e si vedono a parte", async () => {
    const { result } = apri(regiaDiProva("k1", { versioni: { regia: 2, sito: 1 }, bozza: { ...contenutoDiProva({ fondo: "#aa0000" }), fissi: SENZA_FISSI } }));
    expect(result.current.daPubblicare).toEqual({ regia: true, fissi: true, spostati: [] });
    const pubblicata = contenutoDiProva({ fondo: "#aa0000" });
    vi.mocked(ServerCall.post).mockResolvedValue(regiaDiProva("k1", { versioni: { regia: 3, sito: 1 }, pubblicata, bozza: { ...pubblicata, fissi: SENZA_FISSI } }));
    await act(() => result.current.pubblica(false));
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.pubblica("k1"), { versioni: { regia: 2, sito: 1 }, fissi: false });
    expect(result.current).toMatchObject({ modificata: false, daPubblicare: { regia: false, fissi: true } });
  });

  it("tornando alla pubblicata solo per questa, le loro modifiche restano anche se non salvate", async () => {
    const { result } = apri(conBozza(2, { fondo: "#aa0000" }));
    togliFisso(result);
    vi.mocked(ServerCall.post).mockResolvedValue(regiaDiProva("k1", { versioni: { regia: 3, sito: 1 } }));
    await act(() => result.current.ripristina(false));
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.ripristina("k1"), { versioni: { regia: 2, sito: 1 }, fissi: false });
    expect(result.current.contenuto.regia.fondo).toBeNull();
    expect(result.current.contenuto.fissi).toEqual(SENZA_FISSI);
    expect(result.current).toMatchObject({ modificata: true, daPubblicare: { regia: false, fissi: true } });
  });
});
