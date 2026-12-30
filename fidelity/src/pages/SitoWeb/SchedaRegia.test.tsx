// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { giornoDaNumero, giornoDiRoma, numeroGiorno } from "../../../lib/pianificazione/lineaDelTempo";
import { apiRegia, apiSito, paginaRegia } from "../../../lib/sitoWeb/percorsi";
import { VISIBILE_A_TUTTI, type PromoInRegia, type RegiaAperta, type RegiaDaSalvare, type RichiestaAnteprimaRegia, type VersioniDaPubblicare } from "../../../lib/sitoWeb/regia/tipi";
import type { FaseSito } from "../../../lib/sitoWeb/tipi";
import { conBlocco } from "./regia/contenuto";
import { anteprimaDiProva, conScrittaIncerta, contenutoDiProva, negozioDiProva, promoDiProva, regiaDiProva } from "./regia/datiDiProva";

// La regia intera: il volantino, l'area e il giorno nell'indirizzo, le modifiche che restano finché non si
// lasciano apposta, e che cosa succede quando un'altra persona ha salvato prima.

const { notifica, showNotification } = vi.hoisted(() => ({ notifica: { successo: vi.fn(), errore: vi.fn(), info: vi.fn() }, showNotification: vi.fn() }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification, notifica }) }));
vi.mock("@/context/PermissionContext", () => ({ usePermission: () => false }));
vi.mock("@/sito/PaginaSito", () => ({ PaginaSito: () => <p>La pagina del sito</p> }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));

import { ServerCall } from "../../../lib/server_call";
import { SchedaRegia } from "./SchedaRegia";

const OGGI = giornoDiRoma(new Date());
const fra = (giorni: number) => giornoDaNumero(numeroGiorno(OGGI) + giorni);
const DI_OGGI = promoDiProva("k1", { dal: fra(-3), al: fra(10) });
const PROSSIMA = promoDiProva("k2", { dal: fra(11), al: fra(24) });

let server: { elenco: PromoInRegia[] | Error; regie: Record<string, RegiaAperta> };

/** La regia è una sola per tutte le aree della promozione. */
const conRegia = (regia: Partial<RegiaAperta>) => {
  for (const idKit of ["k1", "k1-umbria"]) server.regie[idKit] = { ...server.regie[idKit], ...regia };
};

const apri = (indirizzo = "/sito-web?scheda=regia", fase: FaseSito = "in-linea") => {
  const router = createMemoryRouter(
    [
      { path: "/sito-web", element: <SchedaRegia fase={fase} /> },
      { path: "/altrove", element: <p>Un'altra pagina</p> },
    ],
    { initialEntries: [indirizzo] }
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  const parametro = (nome: string) => new URLSearchParams(router.state.location.search).get(nome);
  return { router, client, parametro };
};

/** Il volantino aperto, con la sua pagina già arrivata: mentre si carica la barra ha solo il nome. */
const titolo = (nome: string) =>
  waitFor(() => {
    screen.getByRole("radiogroup", { name: "Guarda la pagina su" });
    return screen.getByRole("heading", { level: 2, name: nome });
  });
const pulsante = (nome: string) => screen.getByRole("button", { name: nome });
const nascondiCantina = async () => {
  await userEvent.click(await screen.findByRole("tab", { name: "Sezioni" }));
  await userEvent.click(pulsante("Nascondi Cantina"));
};
/** Risponde con quello che riceve, come il server quando la versione è giusta. */
const accettaBozza = () =>
  vi.mocked(ServerCall.put).mockImplementation(async (_percorso, corpo) => {
    const { versioni, ...bozza } = corpo as RegiaDaSalvare;
    conRegia({ versioni: { ...versioni, regia: versioni.regia + 1 }, bozza });
    return server.regie.k1;
  });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  server = {
    elenco: [DI_OGGI, PROSSIMA],
    regie: Object.fromEntries(["k1", "k1-umbria", "k2", "k2-umbria"].map(idKit => [idKit, regiaDiProva(idKit)])),
  };
  vi.mocked(ServerCall.get).mockImplementation(async (percorso: string) => {
    if (percorso === apiRegia.elenco) {
      if (server.elenco instanceof Error) throw server.elenco;
      return server.elenco;
    }
    if (percorso === apiSito.negozi) return [negozioDiProva("n1", "Prova Centro")];
    const trovata = Object.values(server.regie).find(({ idKit }) => percorso === apiRegia.regia(idKit));
    if (!trovata) throw new Error(`Lettura non prevista: ${percorso}`);
    return trovata;
  });
  vi.mocked(ServerCall.post).mockImplementation(async (percorso: string) => {
    if (["k1", "k1-umbria", "k2", "k2-umbria"].some(idKit => percorso === apiRegia.prova(idKit))) return anteprimaDiProva();
    throw new Error(`Scrittura non prevista: ${percorso}`);
  });
});

describe("il volantino nell'indirizzo", () => {
  it("senza una scelta si apre quello di oggi; toccandone un altro l'indirizzo lo segue, nella stessa area", async () => {
    const { parametro } = apri();
    expect(await titolo("Promo k1")).toBeInTheDocument();
    await userEvent.selectOptions(await screen.findByLabelText("Area da guardare"), "Umbria");
    expect(parametro("volantino")).toBe("k1-umbria");

    await userEvent.click(screen.getByRole("button", { name: /^Promo k2/ }));
    expect(await titolo("Promo k2")).toBeInTheDocument();
    expect(parametro("volantino")).toBe("k2-umbria");
    await waitFor(() => expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.prova("k2-umbria"), expect.objectContaining({ giorno: PROSSIMA.dal })));
  });

  it("spostando il giorno si apre il volantino di quel giorno; dove non ce n'è uno lo dice", async () => {
    const { parametro } = apri(`${paginaRegia("k1")}&giorno=${fra(10)}`);
    await titolo("Promo k1");
    const testina = screen.getByRole("slider", { name: "Giorno in cui guardare la pagina" });
    testina.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(await titolo("Promo k2")).toBeInTheDocument();
    // È il giorno da cui si parte per quel volantino: non serve scriverlo
    expect(parametro("giorno")).toBeNull();

    // Il volantino è un altro, la testina è la stessa: si continua con le frecce
    expect(testina).toHaveFocus();
    await userEvent.keyboard("{PageUp}{PageUp}");
    expect(await screen.findByText(/In questo giorno Superprova non ha un volantino: vedi ancora Promo k2/)).toBeInTheDocument();
  });

  it("un collegamento a un volantino che non c'è più lo dice e apre quello di oggi", async () => {
    apri(paginaRegia("sparito"));
    expect(await screen.findByText(/Il volantino del collegamento non è fra quelli sul sito/)).toBeInTheDocument();
    expect(await titolo("Promo k1")).toBeInTheDocument();
  });

  it("a sito spento si lavora lo stesso, e si legge che i clienti non vedono niente", async () => {
    apri(undefined, "spento");
    expect(await titolo("Promo k1")).toBeInTheDocument();
    expect(screen.getByText(/Il sito non è attivo: i clienti non vedono niente/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vai alle impostazioni" })).toHaveAttribute("href", "/sito-web?scheda=impostazioni");
  });

  it("a sito acceso nessun avviso", async () => {
    apri();
    await titolo("Promo k1");
    expect(screen.queryByText(/Il sito non è attivo/)).not.toBeInTheDocument();
  });

  it("senza volantini spiega da dove arrivano; se l'elenco non si carica fa riprovare", async () => {
    server.elenco = new Error("Servizio non raggiungibile");
    apri();
    expect(await screen.findByText("Servizio non raggiungibile")).toBeInTheDocument();
    server.elenco = [];
    await userEvent.click(pulsante("Riprova"));
    expect(await screen.findByText("Non ci sono ancora volantini da mettere in pagina")).toBeInTheDocument();
  });
});

describe("i pannelli intorno alla pagina", () => {
  const LINEA = { name: "Promozioni nel tempo" };

  it("si chiudono per lasciarle posto e restano come li si è lasciati; le modifiche non si perdono", async () => {
    apri();
    await nascondiCantina();
    await userEvent.click(pulsante("Nascondi gli strumenti"));
    // jsdom non carica Tailwind: il pannello resta nella pagina, nascosto con la sua classe
    expect(screen.getByRole("tab", { name: "Sezioni" }).closest(".hidden")).not.toBeNull();
    await userEvent.click(pulsante("Nascondi le promozioni nel tempo"));
    expect(screen.queryByRole("region", LINEA)).not.toBeInTheDocument();
    expect(screen.getByText("Modifiche da salvare")).toBeInTheDocument();

    await userEvent.click(pulsante("Mostra gli strumenti"));
    expect(screen.getByRole("tab", { name: "Sezioni" }).closest(".hidden")).toBeNull();
    expect(pulsante("Rimetti Cantina")).toBeInTheDocument();

    cleanup();
    apri();
    await screen.findByText("Pubblicata");
    expect(screen.queryByRole("region", LINEA)).not.toBeInTheDocument();
    await userEvent.click(pulsante("Mostra le promozioni nel tempo"));
    expect(screen.getByRole("region", LINEA)).toBeInTheDocument();
  });

  it("guardando un giorno scelto la linea si vede anche se era chiusa; chiudendola si torna al giorno di partenza", async () => {
    localStorage.setItem("fidelity.regia-pannelli", JSON.stringify({ linea: false }));
    const { parametro } = apri(`${paginaRegia("k1")}&giorno=${fra(5)}`);
    expect(await screen.findByRole("region", LINEA)).toBeInTheDocument();
    await screen.findByText("Pubblicata");
    await userEvent.click(pulsante("Nascondi le promozioni nel tempo"));
    await waitFor(() => expect(screen.queryByRole("region", LINEA)).not.toBeInTheDocument());
    expect(parametro("giorno")).toBeNull();
  });

  it("gli strumenti chiusi si riaprono quando c'è una sezione da completare", async () => {
    apri();
    await userEvent.click(await screen.findByRole("tab", { name: "Sezioni" }));
    await userEvent.click(pulsante("Buono"));
    await userEvent.click(pulsante("Nascondi gli strumenti"));
    await userEvent.click(pulsante("Salva la bozza"));
    expect(screen.getByLabelText(/^Valore/).closest(".hidden")).toBeNull();
  });

  it("se il volantino non si apre, con la linea chiusa si può ancora passare a un altro", async () => {
    localStorage.setItem("fidelity.regia-pannelli", "un valore rovinato");
    delete server.regie.k1;
    apri();
    expect(await screen.findByText("Impossibile aprire Promo k1")).toBeInTheDocument();
    await userEvent.click(pulsante("Nascondi le promozioni nel tempo"));
    await userEvent.click(pulsante("Mostra le promozioni nel tempo"));
    await userEvent.click(screen.getByRole("button", { name: /^Promo k2/ }));
    expect(await screen.findByText("Pubblicata")).toBeInTheDocument();
  });
});

describe("salvare e pubblicare", () => {
  it("le modifiche valgono per tutte le aree: cambiando area restano, e si salvano con la versione letta", async () => {
    accettaBozza();
    apri();
    await nascondiCantina();
    expect(screen.getByText("Modifiche da salvare")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Area da guardare"), "Umbria");
    expect(await screen.findByRole("button", { name: "Rimetti Cantina" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await userEvent.click(pulsante("Salva la bozza"));
    expect(await screen.findByText("Bozza da pubblicare")).toBeInTheDocument();
    const [percorso, corpo] = vi.mocked(ServerCall.put).mock.calls[0];
    expect(percorso).toBe(apiRegia.bozza("k1-umbria"));
    expect(corpo).toMatchObject({ versioni: { regia: 1, sito: 1 }, regia: { capitoli: { "g-1": { nascosto: true } } } });
  });

  it("se un'altra persona ha salvato prima avvisa, non perde il lavoro e unisce le modifiche", async () => {
    apri();
    await nascondiCantina();
    vi.mocked(ServerCall.put).mockImplementationOnce(async () => {
      conRegia({ versioni: { regia: 2, sito: 1 }, bozza: contenutoDiProva({ forma: "festa" }) });
      throw Object.assign(new Error("Versione superata"), { httpStatus: 409 });
    });
    await userEvent.click(pulsante("Salva la bozza"));

    expect(await screen.findByText("Un'altra persona ha cambiato questa pagina")).toBeInTheDocument();
    expect(showNotification).toHaveBeenCalledWith(
      { titolo: "Bozza non salvata", dettaglio: "Un'altra persona ha salvato prima di te. Le tue modifiche sono ancora qui: controllale e riprova." },
      { variant: "error" }
    );
    expect(pulsante("Salva la bozza")).toBeDisabled();
    expect(pulsante("Pubblica")).toBeDisabled();

    accettaBozza();
    await userEvent.click(pulsante("Tieni le mie modifiche"));
    await userEvent.click(pulsante("Salva la bozza"));
    await waitFor(() =>
      expect(ServerCall.put).toHaveBeenLastCalledWith(
        apiRegia.bozza("k1"),
        expect.objectContaining({ versioni: { regia: 2, sito: 1 }, regia: expect.objectContaining({ forma: "festa", capitoli: { "g-1": expect.objectContaining({ nascosto: true }) } }) })
      )
    );
  });

  it("se intanto sono cambiate solo le impostazioni del sito non c'è niente da scegliere: si riprova e basta", async () => {
    apri();
    await nascondiCantina();
    vi.mocked(ServerCall.put).mockImplementationOnce(async () => {
      conRegia({ versioni: { regia: 1, sito: 2 } });
      throw Object.assign(new Error("Versione superata"), { httpStatus: 409 });
    });
    await userEvent.click(pulsante("Salva la bozza"));
    await waitFor(() => expect(pulsante("Salva la bozza")).toBeEnabled());
    expect(screen.queryByText("Un'altra persona ha cambiato questa pagina")).not.toBeInTheDocument();

    accettaBozza();
    await userEvent.click(pulsante("Salva la bozza"));
    expect(await screen.findByText("Bozza da pubblicare")).toBeInTheDocument();
    expect(ServerCall.put).toHaveBeenLastCalledWith(apiRegia.bozza("k1"), expect.objectContaining({ versioni: { regia: 1, sito: 2 } }));
  });

  it("se la sezione scelta non c'è più nel volantino riletto lo dice com'è, senza parlare di altre persone", async () => {
    apri();
    await nascondiCantina();
    const message = "Il volantino è stato letto nel frattempo.";
    vi.mocked(ServerCall.put).mockRejectedValueOnce(Object.assign(new Error(message), { httpStatus: 409, code: "SITO_WEB_CAPITOLO_SUPERATO" }));
    await userEvent.click(pulsante("Salva la bozza"));
    await waitFor(() => expect(showNotification).toHaveBeenCalledWith({ titolo: "Bozza non salvata", dettaglio: message }, { variant: "error" }));
    expect(screen.queryByText("Un'altra persona ha cambiato questa pagina")).not.toBeInTheDocument();
    expect(pulsante("Salva la bozza")).toBeEnabled();
  });

  it("se una sezione sta già in un'altra promozione mostra quello che dice il server, anche salvando", async () => {
    apri();
    await nascondiCantina();
    const message = 'La sezione "Orari" adesso è solo in Promo k2.';
    vi.mocked(ServerCall.put).mockRejectedValueOnce(Object.assign(new Error(message), { httpStatus: 422, code: "SITO_WEB_BLOCCO_SPOSTATO" }));
    await userEvent.click(pulsante("Salva la bozza"));
    await waitFor(() => expect(showNotification).toHaveBeenCalledWith({ titolo: "Bozza non salvata", dettaglio: message }, { variant: "error" }));
  });

  it("pubblica dopo la conferma, salvando prima quello che manca", async () => {
    accettaBozza();
    apri();
    expect(await screen.findByText("Pubblicata")).toBeInTheDocument();
    expect(pulsante("Pubblica")).toBeDisabled();
    await nascondiCantina();
    await userEvent.click(pulsante("Pubblica"));
    const domanda = await screen.findByRole("dialog");
    expect(domanda).toHaveTextContent("Chi apre il sito vedrà subito queste scelte, in tutte le aree di Superprova.");
    // Le sezioni di tutte le promozioni non cambiano: non c'è niente da scegliere
    expect(within(domanda).queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(ServerCall.put).not.toHaveBeenCalled();

    vi.mocked(ServerCall.post).mockImplementation(async (percorso: string) => {
      if (percorso !== apiRegia.pubblica("k1")) return anteprimaDiProva();
      conRegia({ versioni: { regia: 3, sito: 1 }, pubblicata: server.regie.k1.bozza!, bozza: null });
      return server.regie.k1;
    });
    await userEvent.click(within(domanda).getByRole("button", { name: "Pubblica" }));
    expect(await screen.findByText("Pubblicata")).toBeInTheDocument();
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.pubblica("k1"), { versioni: { regia: 2, sito: 1 }, fissi: true });
    expect(pulsante("Rimetti Cantina")).toBeInTheDocument();
  });

  it("una sezione da completare si apre e dice che cosa manca, senza chiamare il server", async () => {
    apri();
    await userEvent.click(await screen.findByRole("tab", { name: "Sezioni" }));
    await userEvent.click(pulsante("Buono"));
    await userEvent.click(screen.getByRole("tab", { name: "Letto dal volantino" }));
    await userEvent.click(pulsante("Salva la bozza"));
    expect(screen.getByRole("tab", { name: "Sezioni" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText(/^Valore/)).toBeInTheDocument();
    expect(showNotification).toHaveBeenCalledWith({ titolo: "Manca ancora qualcosa", dettaglio: expect.any(String) }, { variant: "warning" });
    expect(ServerCall.put).not.toHaveBeenCalled();
  });

  it("torna alla pubblicata dopo la conferma", async () => {
    conRegia({ versioni: { regia: 5, sito: 1 }, bozza: contenutoDiProva({ forma: "festa" }) });
    apri();
    await userEvent.click(await screen.findByRole("button", { name: "Torna alla pubblicata" }));
    vi.mocked(ServerCall.post).mockImplementation(async (percorso: string) => {
      if (percorso !== apiRegia.ripristina("k1")) return anteprimaDiProva();
      conRegia({ versioni: { regia: 6, sito: 1 }, bozza: null });
      return server.regie.k1;
    });
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Torna alla pubblicata" }));
    expect(await screen.findByText("Pubblicata")).toBeInTheDocument();
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.ripristina("k1"), { versioni: { regia: 5, sito: 1 }, fissi: true });
  });
});

it("una sezione nascosta guardando un'area non è da ritrovare nell'altra, neanche prima di salvare", async () => {
  server.regie["k1-umbria"] = { ...regiaDiProva("k1-umbria"), capitoli: regiaDiProva("k1").capitoli.slice(1) };
  vi.mocked(ServerCall.post).mockImplementation(async (percorso: string, corpo) => {
    const { regia } = corpo as RichiestaAnteprimaRegia;
    const orfani = percorso === apiRegia.prova("k1-umbria") ? Object.entries(regia.capitoli).map(([idCapitolo, scelta]) => ({ idCapitolo, scelta, blocca: true })) : [];
    return anteprimaDiProva({ orfani });
  });
  apri();
  await nascondiCantina();
  await userEvent.selectOptions(screen.getByLabelText("Area da guardare"), "Umbria");
  expect(await screen.findByText("Sezioni di altre aree")).toBeInTheDocument();
  expect(screen.getByText(/C'è solo nel volantino di Lazio/)).toBeInTheDocument();
  expect(screen.queryByText("Sezioni che non ritrovo")).not.toBeInTheDocument();
});

describe("le sezioni di tutte le promozioni", () => {
  const SENZA_FISSI = { ...contenutoDiProva().fissi, blocchi: [] };
  /** Risponde come il server: con `fissi` falso la loro bozza resta. */
  const accetta = (percorsoAtteso: string, regia: (aperta: RegiaAperta, fissi: boolean) => Partial<RegiaAperta>) =>
    vi.mocked(ServerCall.post).mockImplementation(async (percorso: string, corpo) => {
      if (percorso !== percorsoAtteso) return anteprimaDiProva();
      const { versioni, fissi } = corpo as VersioniDaPubblicare;
      conRegia({ versioni: { ...versioni, regia: versioni.regia + 1 }, ...regia(server.regie.k1, fissi) });
      return server.regie.k1;
    });

  it("pubblicando insieme a questa chiede quali; di suo si pubblica solo questa, e le altre restano da pubblicare", async () => {
    conRegia({ bozza: { ...contenutoDiProva({ forma: "festa" }), fissi: SENZA_FISSI } });
    accetta(apiRegia.pubblica("k1"), ({ bozza, pubblicata }) => {
      const nuova = { regia: bozza!.regia, fissi: pubblicata.fissi };
      return { pubblicata: nuova, bozza: { ...nuova, fissi: SENZA_FISSI } };
    });
    apri();
    await userEvent.click(await screen.findByRole("button", { name: "Pubblica" }));
    const domanda = await screen.findByRole("dialog", { name: "Pubblicare la pagina?" });
    expect(within(domanda).getByRole("radio", { name: "Solo questa promozione" })).toBeChecked();
    await userEvent.click(within(domanda).getByRole("button", { name: "Pubblica" }));

    expect(await screen.findByText("Sezioni di tutte le promozioni da pubblicare")).toBeInTheDocument();
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.pubblica("k1"), { versioni: { regia: 1, sito: 1 }, fissi: false });
    expect(showNotification).toHaveBeenCalledWith(
      { titolo: "Pagina pubblicata", dettaglio: "Le sezioni di tutte le promozioni restano nella bozza, da pubblicare." },
      { variant: "success" }
    );
  });

  it.each([
    ["Pubblica", apiRegia.pubblica("k1")],
    ["Torna alla pubblicata", apiRegia.ripristina("k1")],
  ])("con una sezione passata a tutte non si sceglie: %s vale per tutte e due", async (nome, percorso) => {
    const testo = { id: "b-1", tipo: "testo" as const, titolo: "Orari", testo: "Aperti la domenica", visibilita: VISIBILE_A_TUTTI };
    const pubblicata = contenutoDiProva({ blocchi: [testo] });
    conRegia({ pubblicata, bozza: conBlocco(pubblicata, { blocco: testo, posizione: "fine" }) });
    accetta(percorso, () => ({ bozza: null }));
    apri();
    await userEvent.click(await screen.findByRole("button", { name: nome }));
    const domanda = await screen.findByRole("dialog");
    expect(domanda).toHaveTextContent('La sezione "Orari" è stata spostata fra "Solo questa" e "Tutte"');
    expect(within(domanda).queryByRole("radio")).not.toBeInTheDocument();
    await userEvent.click(within(domanda).getByRole("button", { name: nome }));
    await waitFor(() => expect(ServerCall.post).toHaveBeenCalledWith(percorso, { versioni: { regia: 1, sito: 1 }, fissi: true }));
  });

  it("scegliendole tutte si pubblicano anche loro", async () => {
    conRegia({ bozza: { ...contenutoDiProva({ forma: "festa" }), fissi: SENZA_FISSI } });
    accetta(apiRegia.pubblica("k1"), ({ bozza }) => ({ pubblicata: bozza!, bozza: null }));
    apri();
    await userEvent.click(await screen.findByRole("button", { name: "Pubblica" }));
    const domanda = await screen.findByRole("dialog");
    await userEvent.click(within(domanda).getByRole("radio", { name: "Anche le sezioni di tutte le promozioni" }));
    await userEvent.click(within(domanda).getByRole("button", { name: "Pubblica" }));
    expect(await screen.findByText("Pubblicata")).toBeInTheDocument();
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.pubblica("k1"), { versioni: { regia: 1, sito: 1 }, fissi: true });
  });

  it("se cambiano solo loro non c'è da scegliere, ma si dice che cambia ogni volantino", async () => {
    conRegia({ bozza: { ...contenutoDiProva(), fissi: SENZA_FISSI } });
    accetta(apiRegia.pubblica("k1"), ({ bozza }) => ({ pubblicata: bozza!, bozza: null }));
    apri();
    expect(await screen.findByText("Sezioni di tutte le promozioni da pubblicare")).toBeInTheDocument();
    await userEvent.click(pulsante("Pubblica"));
    const domanda = await screen.findByRole("dialog", { name: "Pubblicare le sezioni di tutte le promozioni?" });
    expect(domanda).toHaveTextContent("in ogni volantino di tutte le insegne");
    expect(within(domanda).queryByRole("radio")).not.toBeInTheDocument();
    await userEvent.click(within(domanda).getByRole("button", { name: "Pubblica" }));
    expect(await screen.findByText("Pubblicata")).toBeInTheDocument();
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.pubblica("k1"), { versioni: { regia: 1, sito: 1 }, fissi: true });
  });

  it("tornando alla pubblicata solo per questa promozione, le loro modifiche restano nella bozza", async () => {
    conRegia({ bozza: { ...contenutoDiProva({ forma: "festa" }), fissi: SENZA_FISSI } });
    accetta(apiRegia.ripristina("k1"), ({ pubblicata }) => ({ bozza: { regia: pubblicata.regia, fissi: SENZA_FISSI } }));
    apri();
    await userEvent.click(await screen.findByRole("button", { name: "Torna alla pubblicata" }));
    const domanda = await screen.findByRole("dialog");
    expect(within(domanda).getByRole("radio", { name: "Solo questa promozione" })).toBeChecked();
    await userEvent.click(within(domanda).getByRole("button", { name: "Torna alla pubblicata" }));
    expect(await screen.findByText("Sezioni di tutte le promozioni da pubblicare")).toBeInTheDocument();
    expect(ServerCall.post).toHaveBeenCalledWith(apiRegia.ripristina("k1"), { versioni: { regia: 1, sito: 1 }, fissi: false });
    expect(showNotification).toHaveBeenCalledWith(
      { titolo: "La pagina è tornata a quella pubblicata", dettaglio: "Le sezioni di tutte le promozioni restano come sono nella bozza." },
      { variant: "success" }
    );
  });
});

it("il testo di una scritta va all'anteprima mentre si scrive, senza salvare", async () => {
  conRegia({ capitoli: [conScrittaIncerta("g-1", "Ortofrutta")] });
  apri();
  await userEvent.click(await screen.findByRole("tab", { name: "Sezioni" }));
  await userEvent.click(pulsante("Comincia"));
  await userEvent.keyboard("I freschissimi");
  const capitoli = { "g-1": expect.objectContaining({ nome: "I freschissimi", senzaTestata: false }) };
  await waitFor(() => expect(ServerCall.post).toHaveBeenLastCalledWith(apiRegia.prova("k1"), expect.objectContaining({ regia: expect.objectContaining({ capitoli }) })));
  expect(ServerCall.put).not.toHaveBeenCalled();
});

it("un titolo indicato adesso resta scelto cambiando scheda", async () => {
  const grafica = { id: "t1", ruolo: "titolo", segni: [], testo: "Sapori d'inverno", immagine: null, confermata: false };
  vi.mocked(ServerCall.post).mockImplementation(async (percorso: string) => (percorso === apiRegia.grafica("k1") ? grafica : anteprimaDiProva()));
  apri();
  await userEvent.click(await screen.findByRole("button", { name: /^Titolo/ }));
  await userEvent.click(pulsante("Indica il titolo sulla copertina"));
  await userEvent.type(await screen.findByLabelText(/Che cosa c'è scritto/), "Sapori d'inverno");
  await userEvent.click(pulsante("Usa questo titolo"));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  await userEvent.click(screen.getByRole("tab", { name: "Sezioni" }));
  await userEvent.click(screen.getByRole("tab", { name: "Letto dal volantino" }));
  await userEvent.click(screen.getByRole("button", { name: /^Titolo.*Sapori d'inverno/ }));
  expect(screen.getByRole("radio", { name: "Indicato sulla copertina" })).toBeChecked();
});

describe("modifiche non salvate", () => {
  it.each<[string, () => PromoInRegia[]]>([
    ["esce un volantino che si aprirebbe prima", () => [promoDiProva("k2", { dal: fra(-5), al: fra(8) }), DI_OGGI]],
    [
      "esce un altro formato della stessa promozione",
      () => [{ ...DI_OGGI, formato: "Rivista" }, promoDiProva("k3", { promo: DI_OGGI.promo, formato: "Tabloid", dal: DI_OGGI.dal, al: DI_OGGI.al })],
    ],
  ])("restano quando %s", async (_caso, elenco) => {
    const { client } = apri();
    await nascondiCantina();
    server.elenco = elenco();
    await client.invalidateQueries();
    expect(await screen.findByRole("button", { name: new RegExp(`^${elenco()[1].promo}, `) })).toBeInTheDocument();
    expect(await titolo("Promo k1")).toBeInTheDocument();
    expect(screen.getByText("Modifiche da salvare")).toBeInTheDocument();
    expect(pulsante("Rimetti Cantina")).toBeInTheDocument();
  });

  it("restano anche se il volantino viene ritirato, e lo si dice", async () => {
    const { client } = apri(paginaRegia("k1"));
    await nascondiCantina();
    server.elenco = [PROSSIMA];
    await client.invalidateQueries();
    expect(await screen.findByText("Promo k1 non è più fra i volantini del sito: forse è stato ritirato.")).toBeInTheDocument();
    expect(pulsante("Rimetti Cantina")).toBeInTheDocument();
  });

  it("aprendo un altro volantino o un'altra pagina chiede conferma; annullando si resta", async () => {
    const { router, parametro } = apri();
    await nascondiCantina();
    await userEvent.click(screen.getByRole("button", { name: /^Promo k2/ }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Annulla" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(parametro("volantino")).toBeNull();
    expect(pulsante("Rimetti Cantina")).toBeInTheDocument();

    void router.navigate("/altrove");
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Esci senza salvare" }));
    expect(await screen.findByText("Un'altra pagina")).toBeInTheDocument();
  });

  it("quando la lettura del volantino finisce la pagina si aggiorna, senza toccare le modifiche", async () => {
    conRegia({ veste: { ...regiaDiProva("k1").veste, stato: "in-lettura", titolo: null } });
    const { client } = apri();
    expect(await screen.findByText(/Intanto puoi già lavorare/)).toBeInTheDocument();
    await nascondiCantina();

    conRegia({ veste: regiaDiProva("k1").veste });
    // È quello che fa l'avviso "dati:cambiato" con la risorsa della regia
    await client.invalidateQueries();
    await userEvent.click(screen.getByRole("tab", { name: "Letto dal volantino" }));
    expect(await screen.findByRole("button", { name: "Rileggi il volantino" })).toBeInTheDocument();
    expect(screen.getByText("Modifiche da salvare")).toBeInTheDocument();
  });
});
