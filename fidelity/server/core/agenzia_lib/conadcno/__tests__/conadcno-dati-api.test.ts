import { describe, expect, it, vi } from "vitest";
import type { IUserService } from "../../../interfaces/IUserService";
import { catalogoDi, type CampoCatalogo, type OpzioniLettura, type RichiestaRitaglio, type SorgentiDati, type VolantinoLetto } from "../../../utils/catalogoDatiApi";
import { CoopfiAgenziaLib } from "../../coopfi/index.js";
import { DefaultAgenziaLib } from "../../default/index.js";
import type { IAgenziaLib } from "../../types.js";
import { DATI_API_CONADCNO } from "../dati-api.js";
import { ConadcnoAgenziaLib } from "../index.js";

// Spec api-per-gdo, "Storia di una referenza per EAN": il dato che solo Conad CNO ha.

type Riga = Record<string, unknown>;
const userService = {} as IUserService;
const EAN = "8001234567890";
const ALTRO = "8009876543210";
const storia = DATI_API_CONADCNO.find(d => d.codice === "storia_referenza")!;

const volantino = (id: string, validitaDal: string | null, parziale: Partial<VolantinoLetto> = {}): VolantinoLetto => ({
  id, titolo: `VOL_${id}`, idPromo: `p-${id}`, nomePromo: `P26${id}_KIT`, statoPromo: "ARCHIVIATA", validitaDal, validitaAl: null,
  idArea: "a1", area: "Toscana", idCanale: "c1", canale: "Superstore", ...parziale,
});

const prodotto = (ean: unknown, nome = "Pasta", codice = "R1") => ({ nome, marca: "Marca", formato: "500 g", gusto: null, codice, ean });

const box = (id: string, pagina: number | null, prodotti: unknown[], parziale: Riga = {}) => ({
  id, codiceBox: `B${id}`, pagina, geometria: { x: 0.1, y: 0.2, w: 0.3, h: 0.25 }, spazio: 7.5,
  prezzo: 0.89, barrato: "1,19", sconto: 25.2134, prezzoAlKg: "€ 1,78 al kg", punti: null, sottocosto: false, meccanica: "sconto",
  reparto: { codice: "10", descrizione: "Pasta e riso" }, linea: null, dettaglioProdotti: prodotti, ...parziale,
});

type Ritaglio = (richiesta: RichiestaRitaglio) => Promise<string | null>;

const sorgenti = (volantini: VolantinoLetto[], insight: Record<string, Riga>, ritaglio: Ritaglio = async () => "data:image/jpeg;base64,AAA") => ({
  volantini: { conEan: vi.fn(async () => volantini) },
  insight: { getFlyerInsights: vi.fn(async (id: string) => insight[id] ?? {}) },
  immagini: { ritaglio: vi.fn(ritaglio) },
  codiceIniziativa: vi.fn((nome: string) => nome.split("_")[0]),
}) satisfies SorgentiDati;

const tutto: OpzioniLettura = { chiesto: () => true };
const leggi = (s: SorgentiDati, parametri: Riga, opzioni: OpzioniLettura = tutto) => storia.leggi(s, parametri, "gdo-1", opzioni) as Promise<Riga[]>;

describe("catalogo delle API per installazione", () => {
  it("solo la libreria di Conad CNO dichiara storia_referenza; le altre installazioni hanno il catalogo vuoto", () => {
    // Come le legge il container: dall'interfaccia della libreria dell'installazione
    const datiDi = (libreria: IAgenziaLib) => catalogoDi(libreria.datiApi);
    expect(datiDi(new ConadcnoAgenziaLib(userService)).map(d => d.codice)).toEqual(["storia_referenza"]);
    expect(datiDi(new DefaultAgenziaLib(userService))).toEqual([]);
    expect(datiDi(new CoopfiAgenziaLib(userService))).toEqual([]);
  });

  it("parametri e campi sono in snake_case, nel linguaggio della GDO, e ogni calcolo è spiegato con una frase", () => {
    const nomi = [...storia.parametri.map(p => p.nome), ...storia.campi.flatMap(c => c.campo.split("."))];
    for (const nome of nomi) {
      expect(nome, nome).toMatch(/^[a-z0-9_]+$/);
      expect(nome, nome).not.toMatch(/(^|_)(kit|promo)(_|$)/);
    }
    const spiegati = storia.campi.filter((c: CampoCatalogo) => c.calcolo !== undefined);
    expect(spiegati.length).toBeGreaterThan(3);
    for (const c of spiegati) expect(c.calcolo!.trim(), c.campo).toMatch(/^[A-Z].*\.$/s);
  });

  it("l'EAN è obbligatorio, le date facoltative e senza validità; il ritaglio si calcola dopo la pagina", () => {
    expect(storia.parametri.map(p => [p.nome, p.obbligatorio === true])).toEqual([["ean", true], ["dal", false], ["al", false]]);
    expect(storia.validita).toBeUndefined();
    expect(storia.campi.find(c => c.campo === "ritaglio")).toMatchObject({ tipo: "testo", dopoLaPagina: true });
    expect(storia.campi.find(c => c.campo === "immagine_pagina")?.tipo).toBe("url");
    expect(storia.descrizione).toContain("8000000000017");
  });
});

describe("storia_referenza: lettura", () => {
  const insightBase = (boxes: unknown[], pdf: unknown = { idOlimpoCloud: "pdf-1", pagine: 4 }) => ({ box: boxes, pdf });

  it("un box con l'EAN esce nella forma comune, con la promozione, il volantino, l'immagine della pagina e il ritaglio ancora da fare", async () => {
    const s = sorgenti([volantino("20", "2026-10-26", { statoPromo: "VALIDA", validitaAl: "2026-11-12" })], { 20: insightBase([box("1", 3, [prodotto([EAN])])]) });

    const [riga] = await leggi(s, { ean: EAN });

    // I campi della riga; la richiesta del ritaglio ancora da fare resta nascosta e non esce in JSON
    expect(Object.fromEntries(Object.entries(riga))).toEqual({
      id: "1", ean: EAN, pilota: true, codice_referenza: "R1", nome: "Pasta", marca: "Marca", formato: "500 g", gusto: null,
      periodo: "attivi",
      promozione: { id: "p-20", nome: "P2620_KIT", codice_iniziativa: "P2620", valida_dal: "2026-10-26", valida_al: "2026-11-12" },
      volantino: { id: "20", codice: "VOL_20", nome: "Superstore · Toscana" },
      area: { id: "a1", nome: "Toscana" }, canale: { id: "c1", nome: "Superstore" },
      pagina: 3, codice_box: "B1", prodotti_nel_box: 1,
      prezzo: 0.89, prezzo_barrato: 1.19, sconto_percentuale: 25.21, prezzo_al_kg: "€ 1,78 al kg", punti: null, sottocosto: false, meccanica: "sconto",
      reparto: { codice: "10", nome: "Pasta e riso" }, linea: null, spazio_percentuale: 7.5,
      posizione: { x: 0.1, y: 0.2, larghezza: 0.3, altezza: 0.25 },
      immagine_pagina: "/olimpo/materiali/getThumbnailMaterialePdfs?id=pdf-1&page=3&dpi=300",
      ritaglio: null,
    });
    expect(JSON.parse(JSON.stringify(riga))).toEqual(Object.fromEntries(Object.entries(riga)));
    expect(s.volantini.conEan).toHaveBeenCalledWith("gdo-1", EAN, { dal: null, al: null });
    expect(s.insight.getFlyerInsights).toHaveBeenCalledWith("20", { idGdo: "gdo-1" });
  });

  it("ogni box che contiene l'EAN, anche come prodotto non pilota o fra più EAN nello stesso campo; un EAN simile non vale", async () => {
    const s = sorgenti([volantino("20", "2026-10-26")], {
      20: insightBase([
        box("doppio", 2, [prodotto([ALTRO], "Altro", "R9"), prodotto(`${ALTRO}_${EAN}`, "Pasta integrale", "R2")]),
        box("pilota", 1, [prodotto([EAN])]),
        box("simile", 1, [prodotto([`${EAN}1`])]),
        box("senza", 4, [prodotto([ALTRO])]),
      ]),
    });

    const righe = await leggi(s, { ean: ` ${EAN} ` });

    expect(righe.map(r => [r.id, r.pilota, r.codice_referenza, r.prodotti_nel_box])).toEqual([["pilota", true, "R1", 1], ["doppio", false, "R2", 2]]);
  });

  it("i volantini escono dal più vecchio, a parità di inizio per codice; senza data in fondo", async () => {
    const s = sorgenti(
      [volantino("c", null), volantino("b", "2026-10-01"), volantino("a", "2026-03-01"), volantino("a2", "2026-10-01", { titolo: "VOL_a" })],
      Object.fromEntries(["a", "a2", "b", "c"].map(id => [id, insightBase([box(id, 1, [prodotto([EAN])])])]))
    );

    expect((await leggi(s, { ean: EAN })).map(r => (r.volantino as Riga).id)).toEqual(["a", "a2", "b", "c"]);
  });

  it("dal e al arrivano alla lettura dei volantini; dal dopo al è un errore su al", async () => {
    const s = sorgenti([], {});
    await leggi(s, { ean: EAN, dal: "2026-01-01", al: "2026-06-30" });
    expect(s.volantini.conEan).toHaveBeenCalledWith("gdo-1", EAN, { dal: "2026-01-01", al: "2026-06-30" });

    await expect(leggi(s, { ean: EAN, dal: "2026-07-01", al: "2026-06-30" })).rejects.toMatchObject({ details: { codice: "PARAMETRO_NON_VALIDO", parametro: "al" } });
  });

  it.each([["abc"], ["1234567"], ["123456789012345"], ["8001234 567890"], [""]])("un EAN non valido (%p) è un errore sul parametro ean, senza leggere niente", async (ean) => {
    const s = sorgenti([], {});
    await expect(leggi(s, { ean })).rejects.toMatchObject({ details: { codice: "PARAMETRO_NON_VALIDO", parametro: "ean" } });
    expect(s.volantini.conEan).not.toHaveBeenCalled();
  });

  it("senza volantini con l'EAN nessuna riga", async () => {
    expect(await leggi(sorgenti([], {}), { ean: EAN })).toEqual([]);
  });

  it("senza PDF, con la pagina oltre il PDF o senza pagina non c'è l'immagine; senza posizione l'immagine c'è ma niente ritaglio", async () => {
    const s = sorgenti([volantino("1", "2026-01-01"), volantino("2", "2026-02-01"), volantino("3", "2026-03-01")], {
      1: insightBase([box("senza-pdf", 1, [prodotto([EAN])])], null),
      2: insightBase([box("oltre", 9, [prodotto([EAN])]), box("nessuna", null, [prodotto([EAN])])], { idOlimpoCloud: "pdf-2", pagine: 4 }),
      3: insightBase([box("senza-posizione", 2, [prodotto([EAN])], { geometria: null })], { idOlimpoCloud: "pdf-3" }),
    });

    const righe = await leggi(s, { ean: EAN });
    const completate = await storia.completaPagina!(s, righe, "gdo-1", tutto) as Riga[];

    expect(completate.map(r => [r.id, r.immagine_pagina, r.posizione, r.ritaglio])).toEqual([
      ["senza-pdf", null, { x: 0.1, y: 0.2, larghezza: 0.3, altezza: 0.25 }, null],
      ["oltre", null, expect.any(Object), null],
      ["nessuna", null, expect.any(Object), null],
      ["senza-posizione", "/olimpo/materiali/getThumbnailMaterialePdfs?id=pdf-3&page=2&dpi=300", null, null],
    ]);
    expect(s.immagini.ritaglio).not.toHaveBeenCalled();
  });

  it("troppi volantini oltre il tempo della chiamata: BUDGET_SUPERATO che dice di restringere le date", async () => {
    const s = sorgenti([volantino("1", "2026-01-01")], { 1: insightBase([box("1", 1, [prodotto([EAN])])]) });
    await expect(leggi(s, { ean: EAN }, { chiesto: () => true, scadenza: Date.now() - 1 })).rejects.toMatchObject({ httpStatus: 422, codice: "BUDGET_SUPERATO", parametro: "dal" });
  });
});

describe("storia_referenza: ritaglio dopo la pagina", () => {
  const righe = async (s: SorgentiDati) => leggi(s, { ean: EAN });
  const conDue = (ritaglio?: Ritaglio) => sorgenti(
    [volantino("1", "2026-01-01")],
    { 1: { box: [box("1", 1, [prodotto([EAN])]), box("2", 2, [prodotto([EAN])], { geometria: { x: 0.5, y: 0.5, w: "0,5", h: 0.5 } })], pdf: { idOlimpoCloud: "pdf-1", pagine: 2 } } },
    ritaglio
  );

  it("si ritaglia solo se il campo è chiesto, con il PDF, la pagina e la posizione del box", async () => {
    const s = conDue();
    const lette = await righe(s);

    expect(await storia.completaPagina!(s, lette, "gdo-1", { chiesto: c => c !== "ritaglio" })).toBe(lette);
    expect(s.immagini.ritaglio).not.toHaveBeenCalled();

    const complete = await storia.completaPagina!(s, lette, "gdo-1", tutto) as Riga[];
    expect(complete.map(r => r.ritaglio)).toEqual(["data:image/jpeg;base64,AAA", "data:image/jpeg;base64,AAA"]);
    expect(s.immagini.ritaglio).toHaveBeenNthCalledWith(1, { idOlimpo: "pdf-1", pagina: 1, geometria: { x: 0.1, y: 0.2, w: 0.3, h: 0.25 } });
    expect(s.immagini.ritaglio).toHaveBeenNthCalledWith(2, { idOlimpo: "pdf-1", pagina: 2, geometria: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 } });
    // La richiesta del ritaglio resta nascosta: non è un campo e non esce in JSON
    expect(Object.keys(complete[0])).not.toContain("da_ritagliare");
    expect(JSON.stringify(complete)).not.toContain("pdf-1\",\"pagina");
  });

  it("un ritaglio che Olimpo non dà resta null", async () => {
    const s = conDue(async () => null);
    expect((await storia.completaPagina!(s, await righe(s), "gdo-1", tutto) as Riga[]).map(r => r.ritaglio)).toEqual([null, null]);
  });

  it("oltre il tempo della chiamata: BUDGET_SUPERATO che dice di ridurre le righe per pagina", async () => {
    const s = conDue();
    await expect(storia.completaPagina!(s, await righe(s), "gdo-1", { chiesto: () => true, scadenza: Date.now() - 1 }))
      .rejects.toMatchObject({ httpStatus: 422, codice: "BUDGET_SUPERATO", parametro: "righe_per_pagina" });
  });
});
