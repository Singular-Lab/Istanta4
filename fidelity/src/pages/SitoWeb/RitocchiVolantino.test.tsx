// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiSito } from "../../../lib/sitoWeb/percorsi";
import type { OffertaPubblica, ProdottoRitoccabile, Ritocco, RitocchiVolantino as DatiRitocchi } from "../../../lib/sitoWeb/tipi";

// I ritocchi di un volantino: cosa mettere in evidenza, nascondere o annotare, salvati insieme.

const { notifica } = vi.hoisted(() => ({ notifica: { successo: vi.fn(), errore: vi.fn(), avviso: vi.fn(), info: vi.fn() } }));
vi.mock("@/context/NotificationContext", () => ({ useNotification: () => ({ showNotification: vi.fn(), notifica }) }));
vi.mock("../../../lib/server_call", () => ({ ServerCall: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() } }));

import { ServerCall } from "../../../lib/server_call";
import { RitocchiVolantino } from "./RitocchiVolantino";

const KIT = "11111111-0000-4000-8000-000000000000";

const offerta = (id: number, nome: string, pagina: number): OffertaPubblica => ({
  id: String(id).padStart(16, "0"),
  nome,
  marca: null,
  tipo: null,
  formato: null,
  condizioni: [],
  prezzo: 1.5,
  prezzoIncerto: false,
  barrato: null,
  unita: "pezzo",
  prezzoAlKg: null,
  sconto: null,
  punti: null,
  sottocosto: false,
  conCarta: false,
  etichettaMeccanica: null,
  reparto: null,
  dal: null,
  al: null,
  posizioni: [{ pagina, riquadro: null }],
  foto: [],
  haRitaglio: false,
});

const prodotto = (chiave: string, offerte: OffertaPubblica[], ...ritocchi: Array<Omit<Ritocco, "chiave"> & { chiave?: string }>): ProdottoRitoccabile => ({
  chiave,
  offerte,
  ritocchi: ritocchi.map((ritocco) => ({ chiave, ...ritocco })),
});

const PASTA = prodotto("c-1", [offerta(1, "Pasta corta", 1), offerta(2, "Pasta corta", 4)], { tipo: "evidenza", valore: "1" });
const OLIO = prodotto("c-2", [offerta(3, "Olio di semi", 1)], { tipo: "evidenza", valore: "2" });
const CAFFE = prodotto("c-3", [offerta(4, "Caffè macinato", 2)]);
const MELE = prodotto("c-4", [offerta(5, "Mele rosse", 3)], { tipo: "nota", valore: "Solo nel fine settimana" });

const DATI: DatiRitocchi = { baseImmagini: "/immagini", prodotti: [PASTA, OLIO, CAFFE, MELE], orfani: [] };

let client: QueryClient;

const apri = async (dati: DatiRitocchi = DATI) => {
  vi.mocked(ServerCall.get).mockResolvedValue(dati);
  const onModifiche = vi.fn();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RitocchiVolantino idKit={KIT} volantino={undefined} onModifiche={onModifiche} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await screen.findByRole("region", { name: "Offerte del volantino" });
  return onModifiche;
};

const ritocchiDi = (nome: string) => within(screen.getByRole("group", { name: `Ritocchi di ${nome}` }));
const inEvidenza = () =>
  within(screen.getByRole("region", { name: "In evidenza" }))
    .getAllByRole("listitem")
    .map((voce) => voce.textContent);
/** Un'altra persona ha salvato: i dati si rileggono, e le modifiche di chi scrive si tengono sopra i suoi. */
const tieniLeMie = async (salvatiDaAltri: DatiRitocchi) => {
  vi.mocked(ServerCall.get).mockResolvedValue(salvatiDaAltri);
  await client.invalidateQueries();
  await userEvent.click(await screen.findByRole("button", { name: "Tieni le mie modifiche" }));
};
const salva = async () => {
  vi.mocked(ServerCall.put).mockResolvedValue(DATI);
  await userEvent.click(screen.getByRole("button", { name: "Salva" }));
  await waitFor(() => expect(ServerCall.put).toHaveBeenCalled());
  const [percorso, corpo] = vi.mocked(ServerCall.put).mock.calls[0];
  expect(percorso).toBe(apiSito.ritocchi(KIT));
  return corpo;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("RitocchiVolantino", () => {
  it("cambia l'ordine delle offerte in evidenza e salva solo quelle spostate", async () => {
    const onModifiche = await apri();
    expect(inEvidenza()).toEqual(["1Pasta corta", "2Olio di semi"]);
    expect(screen.getByRole("button", { name: "Sposta su Pasta corta" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Sposta giù Pasta corta" }));
    expect(inEvidenza()).toEqual(["1Olio di semi", "2Pasta corta"]);
    // In fondo "Sposta giù" si spegne: chi usa la tastiera resta sulla stessa riga
    await waitFor(() => expect(screen.getByRole("button", { name: "Sposta su Pasta corta" })).toHaveFocus());

    await userEvent.click(ritocchiDi("Caffè macinato").getByRole("button", { name: "In evidenza" }));
    expect(onModifiche).toHaveBeenLastCalledWith(true);
    expect(await salva()).toEqual({
      salva: [
        { chiave: "c-1", tipo: "evidenza", valore: "2" },
        { chiave: "c-2", tipo: "evidenza", valore: "1" },
        { chiave: "c-3", tipo: "evidenza", valore: "3" },
      ],
      togli: [],
    });
    await waitFor(() => expect(onModifiche).toHaveBeenLastCalledWith(false));
  });

  it("nascondere dice che l'offerta resta stampata, e la toglie dall'evidenza", async () => {
    await apri();
    expect(screen.getByText("Il ritocco vale per tutte e 2 le offerte.")).toBeInTheDocument();
    expect(screen.queryByText("Resta stampato nella pagina del volantino.")).not.toBeInTheDocument();

    await userEvent.click(ritocchiDi("Olio di semi").getByRole("button", { name: "Nascosta" }));
    expect(screen.getByText("Resta stampato nella pagina del volantino.")).toBeInTheDocument();
    expect(inEvidenza()).toEqual(["1Pasta corta"]);

    expect(await salva()).toEqual({ salva: [{ chiave: "c-2", tipo: "nascondi", valore: null }], togli: [{ chiave: "c-2", tipo: "evidenza" }] });
  });

  it("una nota si scrive, si toglie, e non può contenere un prezzo", async () => {
    await apri();
    await userEvent.click(ritocchiDi("Mele rosse").getByRole("button", { name: "Nota" }));
    await userEvent.click(ritocchiDi("Caffè macinato").getByRole("button", { name: "Nota" }));
    const nota = screen.getByLabelText("Nota breve");
    expect(nota).toHaveFocus();
    expect(screen.getByRole("button", { name: "Salva" })).toBeDisabled();

    await userEvent.type(nota, "Solo 2 euro");
    expect(nota).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Salva" })).toBeDisabled();

    await userEvent.clear(nota);
    await userEvent.type(nota, "Fino a esaurimento ");
    expect(await salva()).toEqual({ salva: [{ chiave: "c-3", tipo: "nota", valore: "Fino a esaurimento" }], togli: [{ chiave: "c-4", tipo: "nota" }] });
  });

  it("trova un'offerta senza accenti, e mostra solo quelle ritoccate", async () => {
    await apri();
    const elenco = within(screen.getByRole("region", { name: "Offerte del volantino" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Cerca un'offerta" }), "caffe");
    await waitFor(() => expect(elenco.getAllByRole("group")).toHaveLength(1));
    expect(ritocchiDi("Caffè macinato")).toBeDefined();

    await userEvent.click(elenco.getByRole("button", { name: /Solo quelle ritoccate/ }));
    expect(elenco.getByText("Nessuna offerta trovata.")).toBeInTheDocument();
  });

  it("toglie un ritocco rimasto senza prodotto, con un nome leggibile", async () => {
    // La chiave di un prodotto senza codice: i testi stampati, in base64url
    const chiave = `d-${Buffer.from("|crème caramel|4 pezzi|").toString("base64url")}`;
    await apri({ ...DATI, orfani: [{ chiave, tipo: "nascondi", valore: null }] });
    const orfani = within(screen.getByRole("region", { name: "Ritocchi senza il loro prodotto" }));

    await userEvent.click(orfani.getByRole("button", { name: "Togli il ritocco Nascosta: crème caramel, 4 pezzi" }));
    expect(screen.queryByRole("region", { name: "Ritocchi senza il loro prodotto" })).not.toBeInTheDocument();
    expect(await salva()).toEqual({ salva: [], togli: [{ chiave, tipo: "nascondi" }] });
  });

  it("un ritocco arrivato con la chiave di un altro prodotto del box si toglie da quella", async () => {
    await apri({ ...DATI, prodotti: [prodotto("c-1", [offerta(1, "Pasta corta", 1)], { chiave: "c-9", tipo: "nascondi", valore: null })] });
    await userEvent.click(ritocchiDi("Pasta corta").getByRole("button", { name: "Nascosta" }));
    expect(await salva()).toEqual({ salva: [], togli: [{ chiave: "c-9", tipo: "nascondi" }] });
  });

  it("tenere le proprie modifiche non rimette sul sito quello che un altro ha nascosto", async () => {
    await apri();
    await userEvent.click(ritocchiDi("Mele rosse").getByRole("button", { name: "Nascosta" }));
    await userEvent.click(ritocchiDi("Caffè macinato").getByRole("button", { name: "In evidenza" }));
    await tieniLeMie({
      ...DATI,
      prodotti: [{ ...PASTA, ritocchi: [{ chiave: "c-1", tipo: "nascondi", valore: null }] }, OLIO, prodotto("c-3", CAFFE.offerte, { tipo: "nascondi", valore: null }), MELE],
    });

    expect(ritocchiDi("Pasta corta").getByRole("button", { name: "Nascosta" })).toHaveAttribute("aria-pressed", "true");
    expect(inEvidenza()).toEqual(["1Olio di semi"]);
    expect(await salva()).toEqual({
      salva: [
        { chiave: "c-2", tipo: "evidenza", valore: "1" },
        { chiave: "c-4", tipo: "nascondi", valore: null },
      ],
      togli: [],
    });
  });

  it("un ritocco che ritrova il suo prodotto mentre lo si toglieva resta", async () => {
    const nascosto: Ritocco = { chiave: "c-5", tipo: "nascondi", valore: null };
    await apri({ ...DATI, orfani: [nascosto] });
    await userEvent.click(screen.getByRole("button", { name: "Togli il ritocco Nascosta: codice 5" }));
    await userEvent.click(ritocchiDi("Mele rosse").getByRole("button", { name: "Nascosta" }));
    await tieniLeMie({ ...DATI, prodotti: [...DATI.prodotti, prodotto("c-5", [offerta(6, "Riso", 3)], nascosto)] });

    expect(await salva()).toEqual({ salva: [{ chiave: "c-4", tipo: "nascondi", valore: null }], togli: [] });
  });

  it("se il salvataggio non riesce i ritocchi scelti restano", async () => {
    await apri();
    vi.mocked(ServerCall.put).mockRejectedValue(new Error("Volantino non trovato"));
    await userEvent.click(ritocchiDi("Caffè macinato").getByRole("button", { name: "Nascosta" }));
    await userEvent.click(screen.getByRole("button", { name: "Salva" }));

    await waitFor(() => expect(notifica.errore).toHaveBeenCalledWith("Ritocchi non salvati", "Volantino non trovato"));
    expect(ritocchiDi("Caffè macinato").getByRole("button", { name: "Nascosta" })).toHaveAttribute("aria-pressed", "true");
  });
});
