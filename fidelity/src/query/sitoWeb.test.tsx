// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApplicationError, BusinessError, serializeError } from "../../lib/errors";
import { BLOCCHI_PREDEFINITI, REGIA_VUOTA } from "../../lib/sitoWeb/regia/tipi";
import { STILE_PREDEFINITO } from "../../lib/sitoWeb/tipi";

// Gli hook del sito web, di kitWeb.ts, sitoWeb.ts e regiaWeb.ts: una scrittura degli uni fa rileggere
// i dati degli altri. ServerCall è quello vero e finta è solo la rete, perché il messaggio di un rifiuto
// deve attraversare tutta la catena.

vi.hoisted(() => vi.stubEnv("VITE_API_URL", "/api"));

import { ServerCall } from "../../lib/server_call";
import { INTERVALLO_QUERY_PESANTI_MS, intervalloMinimo, queryInteressata } from "@/realtime/aggiornamentoDati";
import { useAggiornaSito, useAggiornaSitoPiuKit, useAnteprimaKit, useConfrontoKit, useStatoSitoKit } from "./kitWeb";
import {
  useCreaGrafica,
  useElementiCopertina,
  usePromoInRegia,
  useProvaRegia,
  usePubblicaRegia,
  useRegia,
  useRileggiVolantino,
  useRipristinaRegia,
  useSalvaBozzaRegia,
} from "./regiaWeb";
import {
  useCaricaImmagineSito,
  useImpostazioniSito,
  useIndirizziSito,
  useModificaVolantino,
  useNegoziSito,
  useRitocchi,
  useSalvaImpostazioniSito,
  useSalvaPercorso,
  useSalvaRitocchi,
  useSalvaStileSito,
  useVolantiniSito,
} from "./sitoWeb";

type Richiesta = { metodo: string; percorso: string; corpo: unknown };
type Risposta = { stato?: number; corpo: unknown };

let richieste: Richiesta[] = [];
let rispondi: (richiesta: Richiesta) => Risposta;

// La prova della regia è un POST che legge soltanto
const isLettura = ({ metodo, percorso }: Richiesta) => metodo === "GET" || percorso.endsWith("/prova");
const letture = () => richieste.filter(isLettura).map(({ percorso }) => percorso).sort();
const scritture = () => richieste.filter(richiesta => !isLettura(richiesta));

const nuovoClient = () => {
  // Stessa staleTime dell'app
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
};

beforeEach(() => {
  richieste = [];
  rispondi = ({ percorso }) => ({ corpo: { da: percorso } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const richiesta = {
        metodo: init.method ?? "GET",
        percorso: url,
        corpo: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
      };
      richieste.push(richiesta);
      const { stato = 200, corpo } = rispondi(richiesta);
      return new Response(JSON.stringify(corpo), { status: stato });
    })
  );
  vi.spyOn(ServerCall, "ensureCSRFToken").mockResolvedValue(null);
  vi.spyOn(ServerCall, "getCSRFToken").mockReturnValue(null);
});

afterEach(() => {
  vi.stubEnv("VITE_API_URL", "/api");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Il server delle chiamate su un'altra porta, come in sviluppo: risponde sempre con un'immagine. */
const IMMAGINE = "/api/edizioni-web/kit/k1/immagini/0123456789abcdef/1/miniatura";
const conServerAltrove = () => {
  vi.stubEnv("VITE_API_URL", "http://server.test:3710/api");
  rispondi = () => ({ corpo: { immagine: IMMAGINE } });
};
const DAL_SERVER = { immagine: `http://server.test:3710${IMMAGINE}` };

const contenuto = { regia: REGIA_VUOTA, fissi: BLOCCHI_PREDEFINITI };
const prova = { ...contenuto, giorno: "2027-01-12", idPuntoVendita: null };

/** Tutte le letture, aperte insieme. */
const useLetture = () => ({
  stato: useStatoSitoKit("k1"),
  confronto: useConfrontoKit("k1"),
  anteprimaKit: useAnteprimaKit("k1"),
  impostazioni: useImpostazioniSito(),
  indirizzi: useIndirizziSito(),
  volantini: useVolantiniSito(),
  ritocchi: useRitocchi("k1"),
  negozi: useNegoziSito(),
  promo: usePromoInRegia(),
  regia: useRegia("k1"),
  prova: useProvaRegia("k1", prova),
  elementi: useElementiCopertina("k1", true),
});
type Letture = ReturnType<typeof useLetture>;
type Lettura = keyof Letture;

const PERCORSI: Record<Lettura, string> = {
  stato: "/api/edizioni-web/kit/k1",
  confronto: "/api/edizioni-web/kit/k1/confronto",
  anteprimaKit: "/api/edizioni-web/kit/k1/anteprima",
  impostazioni: "/api/sito-web/impostazioni",
  indirizzi: "/api/sito-web/indirizzi",
  volantini: "/api/sito-web/volantini",
  ritocchi: "/api/sito-web/volantini/k1/ritocchi",
  negozi: "/api/sito-web/negozi",
  promo: "/api/regia-web",
  regia: "/api/regia-web/kit/k1",
  prova: "/api/regia-web/kit/k1/prova",
  elementi: "/api/regia-web/kit/k1/elementi",
};
const TUTTI_I_PERCORSI = Object.values(PERCORSI).sort();

const ferme = (tutte: Letture) => Object.values(tutte).every(({ isSuccess, isFetching }) => isSuccess && !isFetching);
/** I dati di ogni lettura, quando il server finto risponde { [campo]: percorso }. */
const datiPer = (campo: string) => Object.fromEntries(Object.entries(PERCORSI).map(([nome, percorso]) => [nome, { [campo]: percorso }]));
const datiDi = (tutte: Letture) => Object.fromEntries(Object.entries(tutte).map(([nome, { data }]) => [nome, data]));

/** Una scrittura insieme a tutte le letture aperte, già arrivate. */
async function conLetture<S>(useScrittura: () => S) {
  const { wrapper } = nuovoClient();
  const { result } = renderHook(() => ({ letture: useLetture(), scrittura: useScrittura() }), { wrapper });
  await waitFor(() => expect(ferme(result.current.letture)).toBe(true));
  richieste = [];
  return { result };
}

describe("letture", () => {
  it("ognuna ha il suo indirizzo e il suo posto in memoria", async () => {
    const { wrapper } = nuovoClient();
    const { result } = renderHook(useLetture, { wrapper });

    await waitFor(() => expect(datiDi(result.current)).toEqual(datiPer("da")));
    expect(letture()).toEqual(TUTTI_I_PERCORSI);
  });

  it("le immagini delle anteprime si chiedono al server delle chiamate", async () => {
    conServerAltrove();
    const { wrapper } = nuovoClient();
    const { result } = renderHook(useLetture, { wrapper });

    await waitFor(() => expect(ferme(result.current)).toBe(true));
    const { anteprimaKit, ritocchi, promo, regia, prova: pagina } = datiDi(result.current);
    expect([anteprimaKit, ritocchi, promo, regia, pagina]).toEqual(Array(5).fill(DAL_SERVER));
  });

  it("senza un id non si chiede niente", () => {
    const { wrapper } = nuovoClient();
    renderHook(() => [useStatoSitoKit(undefined), useConfrontoKit(null), useAnteprimaKit(undefined), useRitocchi(null), useRegia(null), useElementiCopertina("k1", false), useNegoziSito(false)], { wrapper });

    expect(richieste).toEqual([]);
  });

  it("riaprendo una pagina si rilegge quello che dipende dai kit, che altre pagine cambiano, non impostazioni e punti vendita", async () => {
    const { wrapper } = nuovoClient();
    const apri = async () => {
      const { result, unmount } = renderHook(useLetture, { wrapper });
      await waitFor(() => expect(ferme(result.current)).toBe(true));
      unmount();
    };
    await apri();
    richieste = [];

    await apri();

    const inMemoria = [PERCORSI.impostazioni, PERCORSI.negozi];
    expect(letture()).toEqual(TUTTI_I_PERCORSI.filter(percorso => !inMemoria.includes(percorso)));
  });
});

describe("avvisi in tempo reale", () => {
  it("confronto, anteprima e punti vendita non si rileggono a ogni avviso degli altri", async () => {
    const { client, wrapper } = nuovoClient();
    renderHook(useLetture, { wrapper });

    const pesanti = client.getQueryCache().getAll().filter(query => intervalloMinimo(query) === INTERVALLO_QUERY_PESANTI_MS);
    expect(pesanti.map(({ queryKey }) => queryKey)).toEqual([
      ["sitoWeb", "confronto", "k1"],
      ["sitoWeb", "anteprima", "kit", "k1"],
      ["sitoWeb", "negozi"],
    ]);
    await waitFor(() => expect(client.isFetching()).toBe(0));
  });

  it("la regia e la prova si rileggono quando cambia il sito, non per ogni avviso", async () => {
    const { client, wrapper } = nuovoClient();
    renderHook(useLetture, { wrapper });
    const interessate = (risorsa: string) =>
      client.getQueryCache().getAll().filter(query => queryInteressata(query, new Set([risorsa]))).map(({ queryKey }) => queryKey[1]);

    expect(interessate("regia-web")).toEqual(expect.arrayContaining(["promo-in-regia", "regia", "prova"]));
    expect(interessate("utenti")).not.toEqual(expect.arrayContaining(["regia"]));
    expect(interessate("utenti")).not.toEqual(expect.arrayContaining(["prova"]));
    await waitFor(() => expect(client.isFetching()).toBe(0));
  });
});

const legale = { ragioneSociale: "Prova srl", privacy: "Testo", note: "" };
const impostazioni = { versione: 3, referente: "Ada", dataAvvio: "2027-01-11", urlPubblico: "https://offerte.esempio.it", legale };
const stile = { versione: 3, stile: { ...STILE_PREDEFINITO, logo: null } };
const versioni = { regia: 3, sito: 5 };
const bozza = { ...contenuto, versioni };
const titoloIndicato = { ruolo: "titolo" as const, scelta: { tipo: "elementi" as const, elementi: [4, 5] }, testo: "Grandi offerte" };
const modificaRitocchi = { salva: [{ chiave: "p1", tipo: "nota" as const, valore: "Solo sabato" }], togli: [{ chiave: "p2", tipo: "nascondi" as const }] };

interface Scrittura {
  nome: string;
  useScrittura: () => { mutateAsync: (variabili: never) => Promise<unknown> };
  variabili: unknown;
  richiesta: Richiesta;
  /** La lettura che riceve subito la risposta. */
  aggiorna?: Lettura;
}

const SCRITTURE: Scrittura[] = [
  {
    nome: "aggiornare il sito con un kit",
    useScrittura: useAggiornaSito,
    variabili: { idKit: "k1", impronta: "abc" },
    richiesta: { metodo: "POST", percorso: "/api/edizioni-web/kit/k1/aggiorna", corpo: { impronta: "abc" } },
  },
  {
    nome: "aggiornare il sito con più kit",
    useScrittura: useAggiornaSitoPiuKit,
    variabili: [{ idKit: "k1", impronta: "abc" }, { idKit: "k2", impronta: "def" }],
    richiesta: { metodo: "POST", percorso: "/api/edizioni-web/aggiorna", corpo: { kit: [{ idKit: "k1", impronta: "abc" }, { idKit: "k2", impronta: "def" }] } },
  },
  {
    nome: "salvare le impostazioni",
    useScrittura: useSalvaImpostazioniSito,
    variabili: impostazioni,
    richiesta: { metodo: "PUT", percorso: "/api/sito-web/impostazioni", corpo: impostazioni },
    aggiorna: "impostazioni",
  },
  {
    nome: "salvare lo stile",
    useScrittura: useSalvaStileSito,
    variabili: stile,
    richiesta: { metodo: "PUT", percorso: "/api/sito-web/stile", corpo: stile },
    aggiorna: "impostazioni",
  },
  {
    nome: "cambiare un indirizzo",
    useScrittura: useSalvaPercorso,
    variabili: { idIndirizzo: "i1", percorso: "superstore/lazio" },
    richiesta: { metodo: "PUT", percorso: "/api/sito-web/indirizzi/i1", corpo: { percorso: "superstore/lazio" } },
    aggiorna: "indirizzi",
  },
  {
    nome: "togliere un volantino",
    useScrittura: useModificaVolantino,
    variabili: { idKit: "k1", ritirato: true, motivo: "Errore di stampa" },
    richiesta: { metodo: "PATCH", percorso: "/api/sito-web/volantini/k1", corpo: { ritirato: true, motivo: "Errore di stampa" } },
  },
  {
    nome: "salvare i ritocchi",
    useScrittura: () => useSalvaRitocchi("k1"),
    variabili: modificaRitocchi,
    richiesta: { metodo: "PUT", percorso: "/api/sito-web/volantini/k1/ritocchi", corpo: modificaRitocchi },
    aggiorna: "ritocchi",
  },
  {
    nome: "salvare la bozza",
    useScrittura: () => useSalvaBozzaRegia("k1"),
    variabili: bozza,
    richiesta: { metodo: "PUT", percorso: "/api/regia-web/kit/k1/bozza", corpo: bozza },
    aggiorna: "regia",
  },
  {
    nome: "pubblicare la regia",
    useScrittura: () => usePubblicaRegia("k1"),
    variabili: { versioni },
    richiesta: { metodo: "POST", percorso: "/api/regia-web/kit/k1/pubblica", corpo: { versioni } },
    aggiorna: "regia",
  },
  {
    nome: "tornare alla versione pubblicata",
    useScrittura: () => useRipristinaRegia("k1"),
    variabili: { versioni },
    richiesta: { metodo: "POST", percorso: "/api/regia-web/kit/k1/ripristina", corpo: { versioni } },
    aggiorna: "regia",
  },
  {
    nome: "indicare il titolo",
    useScrittura: () => useCreaGrafica("k1"),
    variabili: titoloIndicato,
    richiesta: { metodo: "POST", percorso: "/api/regia-web/kit/k1/grafica", corpo: titoloIndicato },
  },
  {
    nome: "rileggere il volantino",
    useScrittura: () => useRileggiVolantino("k1"),
    variabili: undefined,
    richiesta: { metodo: "POST", percorso: "/api/regia-web/kit/k1/rileggi", corpo: {} },
    aggiorna: "regia",
  },
];

describe("scritture", () => {
  it.each(SCRITTURE)("$nome manda la sua richiesta e, quando finisce, le letture aperte sono aggiornate", async ({ useScrittura, variabili, richiesta }) => {
    const { result } = await conLetture(useScrittura);
    rispondi = ({ percorso }) => ({ corpo: { dopo: percorso } });

    await act(async () => {
      await expect(result.current.scrittura.mutateAsync(variabili as never)).resolves.toEqual({ dopo: richiesta.percorso });
    });

    expect(scritture()).toEqual([richiesta]);
    expect(letture()).toEqual(TUTTI_I_PERCORSI);
    await waitFor(() => expect(datiDi(result.current.letture)).toEqual(datiPer("dopo")));
  });

  it.each(SCRITTURE.filter(({ aggiorna }) => aggiorna))(
    "$nome: la risposta vale subito, anche se la rilettura non riesce",
    async ({ useScrittura, variabili, aggiorna }) => {
      const { result } = await conLetture(useScrittura);
      rispondi = richiesta => (isLettura(richiesta) ? { stato: 503, corpo: {} } : { corpo: { versione: 4 } });

      await act(async () => {
        await result.current.scrittura.mutateAsync(variabili as never);
      });

      await waitFor(() => expect(result.current.letture[aggiorna!].data).toEqual({ versione: 4 }));
    }
  );

  it.each(SCRITTURE.filter(({ aggiorna }) => aggiorna === "regia" || aggiorna === "ritocchi"))(
    "$nome: anche le immagini della risposta vengono dal server delle chiamate",
    async ({ useScrittura, variabili }) => {
      conServerAltrove();
      const { result } = await conLetture(useScrittura);
      await act(async () => {
        await expect(result.current.scrittura.mutateAsync(variabili as never)).resolves.toEqual(DAL_SERVER);
      });
    }
  );

  it.each(SCRITTURE.filter(({ aggiorna }) => aggiorna === "regia" || aggiorna === "ritocchi"))(
    "$nome: anche le immagini della risposta si chiedono al server delle chiamate",
    async ({ useScrittura, variabili }) => {
      conServerAltrove();
      const { result } = await conLetture(useScrittura);

      await act(async () => {
        await expect(result.current.scrittura.mutateAsync(variabili as never)).resolves.toEqual(DAL_SERVER);
      });
    }
  );

  it("un'immagine si carica come file e non fa rileggere niente: conta quando si salva chi la usa", async () => {
    const { result } = await conLetture(useCaricaImmagineSito);
    const file = new File(["x"], "logo.png", { type: "image/png" });

    await act(async () => {
      await result.current.scrittura.mutateAsync(file);
    });

    const [{ metodo, percorso, corpo }] = scritture();
    expect([metodo, percorso]).toEqual(["POST", "/api/sito-web/immagini"]);
    expect((corpo as FormData).get("immagine")).toMatchObject({ name: "logo.png", type: "image/png" });
    expect(letture()).toEqual([]);
  });
});

describe("rifiuti del server", () => {
  const superato = new ApplicationError({ name: "SitoWebConflitto", code: "SITO_DATI_CAMBIATI", message: "I dati sono cambiati, ricarica il confronto", httpStatus: 409 });
  const impedito = new BusinessError({ message: "Manca il PDF del volantino" });

  it.each(SCRITTURE.flatMap(scrittura => [superato, impedito].map(errore => ({ ...scrittura, errore, stato: errore.httpStatus }))))(
    "$nome: il motivo del $stato arriva a chi chiama e i dati si rileggono",
    async ({ useScrittura, variabili, errore }) => {
      const { result } = await conLetture(useScrittura);
      rispondi = richiesta =>
        isLettura(richiesta) ? { corpo: { dopo: richiesta.percorso } } : { stato: errore.httpStatus, corpo: serializeError(errore) };

      await act(async () => {
        await expect(result.current.scrittura.mutateAsync(variabili as never)).rejects.toMatchObject({ message: errore.message, httpStatus: errore.httpStatus });
      });

      expect(letture()).toEqual(TUTTI_I_PERCORSI);
    }
  );

  it("un altro errore non fa rileggere niente", async () => {
    const { result } = await conLetture(() => useSalvaBozzaRegia("k1"));
    rispondi = () => ({ stato: 500, corpo: { message: "Errore" } });

    await act(async () => {
      await expect(result.current.scrittura.mutateAsync(bozza)).rejects.toThrow("Errore");
    });

    expect(letture()).toEqual([]);
  });
});
