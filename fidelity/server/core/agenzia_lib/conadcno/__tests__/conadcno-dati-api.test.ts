import { describe, expect, it, vi } from "vitest";
import type { IUserService } from "../../../interfaces/IUserService";
import { NOMI_LIBERI, nomiLiberiDi } from "../../../utils/apiQuery";
import { catalogoDi, descrivi, type CampoCatalogo, type OpzioniLettura, type PdfLetto, type SorgentiDati, type VolantinoLetto } from "../../../utils/catalogoDatiApi";
import type { RichiestaRitaglio } from "../../../utils/ritaglioBox";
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

/** Due foto Olimpo: la prima della referenza con l'EAN, l'altra di un altro prodotto. */
const G1 = "11111111-1111-4111-8111-111111111111";
const G2 = "22222222-2222-4222-8222-222222222222";
const G3 = "33333333-3333-4333-8333-333333333333";
/** La foto di un prodotto come la scrivono gli insight (urlFoto del VolantinoService). */
const foto = (guid: string) => `/olimpo/foto/getThumbNailOnDemand?guidId=${guid}&performante=true`;
/** Il PDF in Olimpo dei volantini finti, di 4 pagine. */
const PDF = "44444444-4444-4444-8444-444444444444";
/** L'indirizzo del ritaglio grande di un box, come lo restituisce il dato (relativo al proxy). */
const ritaglioUrl = (pagina: number, riquadro: string, proporzione?: string, pdf = PDF) =>
  `/olimpo/materiali/getThumbnailMaterialePdfs?id=${pdf}&page=${pagina}&ritaglio=${riquadro.replaceAll(",", "%2C")}&lato=1200${proporzione ? `&proporzione=${proporzione}` : ""}`;

/** Un prodotto del box come lo scrivono gli insight; prezzo è quello dei suoi dati, o quello del box se non ne ha uno suo. */
const prodotto = (ean: unknown, nome = "Pasta", codice = "R1", fotoProdotto: string | null = null, prezzo: number | null = null) =>
  ({ nome, marca: "Marca", formato: "500 g", gusto: null, codice, ean, foto: fotoProdotto, prezzo });

const box = (id: string, pagina: number | null, prodotti: unknown[], parziale: Riga = {}) => ({
  id, codiceBox: `B${id}`, pagina, geometria: { x: 0.1, y: 0.2, w: 0.3, h: 0.25 }, spazio: 7.5,
  prezzo: 0.89, barrato: "1,19", sconto: 25.2134, prezzoAlKg: "€ 1,78 al kg", punti: null, sottocosto: false, meccanica: "sconto",
  reparto: { codice: "10", descrizione: "Pasta e riso" }, linea: null, dettaglioProdotti: prodotti, ...parziale,
});

type Miniatura = (guid: string) => Promise<string | null>;
type Ritaglio = (richiesta: RichiestaRitaglio) => Promise<string | null>;

/**
 * Le sorgenti finte. `insight` dà, per volantino, i box come li scrivono gli insight: la sorgente li restituisce
 * tutti insieme per id in minuscolo, come la vera (che legge solo i box con l'EAN; qui il filtro è del dato).
 */
const sorgenti = (
  volantini: VolantinoLetto[],
  insight: Record<string, Riga>,
  {
    miniatura = async (guid: string) => `data:image/webp;base64,${guid.slice(0, 4)}`,
    ritaglio = async (r: RichiestaRitaglio) => `data:image/jpeg;base64,${r.pagina}`,
    altrove = null,
    pdf = {},
  }: { miniatura?: Miniatura; ritaglio?: Ritaglio; altrove?: string | null; pdf?: Record<string, PdfLetto | null> } = {}
) => ({
  volantini: {
    conEan: vi.fn(async () => volantini),
    fotoDellEan: vi.fn(async (): Promise<string | null> => altrove),
    // Ogni volantino ha il PDF di 4 pagine, salvo quelli indicati (null: senza PDF)
    pdf: vi.fn(async (ids: readonly string[]) => new Map(ids.flatMap(id => {
      const suo = id in pdf ? pdf[id] : { idOlimpo: PDF, pagine: 4 };
      return suo ? [[id.toLowerCase(), suo] as const] : [];
    }))),
  },
  insight: {
    boxConEan: vi.fn(async (ids: readonly string[]) =>
      new Map(ids.flatMap(id => (insight[id] ? [[id.toLowerCase(), insight[id].box as Riga[]] as const] : [])))),
  },
  immagini: { miniatura: vi.fn(miniatura), ritaglio: vi.fn(ritaglio) },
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

  it("l'EAN è obbligatorio, le date facoltative e senza validità; ritaglio e foto in base64 si calcolano dopo la pagina; niente pagina intera", () => {
    expect(storia.parametri.map(p => [p.nome, p.obbligatorio === true])).toEqual([["ean", true], ["dal", false], ["al", false]]);
    expect(storia.validita).toBeUndefined();
    expect(storia.campi.find(c => c.campo === "immagine")).toMatchObject({ tipo: "url" });
    expect(storia.campi.find(c => c.campo === "immagine_base64")).toMatchObject({ tipo: "testo", dopoLaPagina: true });
    expect(storia.campi.find(c => c.campo === "foto_referenza")).toMatchObject({ tipo: "url" });
    expect(storia.campi.find(c => c.campo === "foto_referenza_base64")).toMatchObject({ tipo: "testo", dopoLaPagina: true });
    expect(storia.campi.find(c => c.campo === "immagine")!.calcolo).toContain("tagliato da Olimpo dalla pagina del PDF del volantino");
    expect(storia.campi.find(c => c.campo === "immagine")!.calcolo).toContain("senza l'abbondanza");
    expect(storia.campi.map(c => c.campo)).not.toEqual(expect.arrayContaining(["immagine_pagina"]));
    expect(storia.campi.map(c => c.campo)).not.toContain("ritaglio");
    expect(storia.descrizione).toContain("8000000000017");
  });

  it("i campi dell'installazione non sono nel catalogo: il dato li ha al primo livello, in snake_case, e niente dati_installazione", () => {
    expect(storia.campi.map(c => c.campo.split(".")[0])).not.toContain("dati_installazione");
    expect(storia.campiLiberi).toBe(true);
    expect(storia.descrizione).not.toContain("dati_installazione");
    expect(storia.descrizione).toContain("snake_case");
  });

  it("storia_referenza ha l'interfaccia dimostrativa, e la pagina Dati API lo sa senza ricevere la funzione", () => {
    expect(typeof storia.interfaccia).toBe("function");
    const [descritto] = catalogoDi(DATI_API_CONADCNO).map(descrivi);
    expect(descritto.interfaccia).toBe(true);
    expect(JSON.parse(JSON.stringify(descritto)).interfaccia).toBe(true);
    const { interfaccia: _pagina, ...senzaInterfaccia } = storia;
    expect(descrivi(senzaInterfaccia).interfaccia).toBe(false);
  });
});

describe("storia_referenza: lettura", () => {
  const insightBase = (boxes: unknown[], pdf: unknown = { idOlimpoCloud: "pdf-1", pagine: 4 }) => ({ box: boxes, pdf });

  it("un box con l'EAN esce nella forma comune, con la promozione, il volantino, il ritaglio del box e la foto della referenza, le immagini piccole ancora da fare", async () => {
    const s = sorgenti([volantino("20", "2026-10-26", { statoPromo: "VALIDA", validitaAl: "2026-11-12" })], { 20: insightBase([box("1", 3, [prodotto([EAN], "Pasta", "R1", foto(G1))])]) });

    const [riga] = await leggi(s, { ean: EAN });

    // I campi della riga; il guid per la miniatura ancora da fare resta nascosto e non esce in JSON
    expect(Object.fromEntries(Object.entries(riga))).toEqual({
      id: "1", ean: EAN, pilota: true, codice_referenza: "R1", nome: "Pasta", marca: "Marca", formato: "500 g", gusto: null,
      prezzo_referenza: 0.89,
      periodo: "attivi",
      promozione: { id: "p-20", nome: "P2620_KIT", codice_iniziativa: "P2620", valida_dal: "2026-10-26", valida_al: "2026-11-12" },
      volantino: { id: "20", codice: "VOL_20", nome: "Superstore Toscana" },
      area: { id: "a1", nome: "Toscana" }, canale: { id: "c1", nome: "Superstore" },
      pagina: 3, codice_box: "B1", prodotti_nel_box: 1,
      prezzo: 0.89, prezzo_barrato: 1.19, sconto_percentuale: 25.21, prezzo_al_kg: "€ 1,78 al kg", punti: null, sottocosto: false, meccanica: "sconto",
      reparto: { codice: "10", nome: "Pasta e riso" }, linea: null, spazio_percentuale: 7.5,
      posizione: { x: 0.1, y: 0.2, larghezza: 0.3, altezza: 0.25 },
      immagine: ritaglioUrl(3, "0.1,0.2,0.3,0.25"),
      immagine_base64: null,
      foto_referenza: foto(G1),
      foto_referenza_base64: null,
    });
    // Senza campi dell'installazione la riga non ne dichiara
    expect(nomiLiberiDi(riga)).toEqual([]);
    expect(JSON.parse(JSON.stringify(riga))).toEqual(Object.fromEntries(Object.entries(riga)));
    expect(s.volantini.conEan).toHaveBeenCalledWith("gdo-1", EAN, { dal: null, al: null });
    // I box con l'EAN si leggono per tutti i volantini in una volta, non gli insight di ogni volantino
    expect(s.insight.boxConEan).toHaveBeenCalledTimes(1);
    expect(s.insight.boxConEan).toHaveBeenCalledWith(["20"], EAN, { idGdo: "gdo-1" });
    // Anche i PDF dei volantini in una lettura sola
    expect(s.volantini.pdf).toHaveBeenCalledTimes(1);
    expect(s.volantini.pdf).toHaveBeenCalledWith(["20"]);
    // Ha la sua foto: niente lettura della foto in altri volantini
    expect(s.volantini.fotoDellEan).not.toHaveBeenCalled();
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

  it("la riga ha al primo livello, dopo i suoi campi, tutti quelli dell'installazione della referenza con l'EAN, in snake_case e con i valori dell'installazione", async () => {
    // 57 campi come una referenza vera di Conad CNO, con nomi non in snake_case, testi vuoti, null ed elenchi
    const datiPilota: Riga = {
      ...Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`campo_${i}`, i])),
      ean_referenza: EAN, combinazioneAssegnata: "TP_MM_KgL", M_MM: 0, punti2: "", range2: null, data_da: "2026-09-24T00:00:00", allEtichette: ["FOOD", "TP_MM"],
    };
    const liberiPilota: Riga = {
      ...Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`campo_${i}`, i])),
      ean_referenza: EAN, combinazione_assegnata: "TP_MM_KgL", m_mm: 0, punti2: "", range2: null, data_da: "2026-09-24T00:00:00", all_etichette: ["FOOD", "TP_MM"],
    };
    const datiVariante: Riga = { ean_referenza: ALTRO, sezione: "DISPENSA" };
    const s = sorgenti([volantino("20", "2026-10-26")], {
      20: insightBase([
        box("pilota", 1, [prodotto([EAN])], { datiDellEan: datiPilota }),
        box("variante", 2, [prodotto([EAN]), prodotto([ALTRO], "Pasta integrale", "R2")], { datiDellEan: datiVariante }),
      ]),
    });

    const [pilota] = await leggi(s, { ean: EAN });
    const variante = (await leggi(s, { ean: ALTRO }))[0];

    const delDato = storia.campi.map(c => c.campo.split(".")[0]).filter((n, i, tutti) => tutti.indexOf(n) === i);
    // Prima i campi del dato, poi i 57 dell'installazione, nell'ordine dell'installazione
    expect(Object.keys(pilota)).toEqual([...delDato, ...Object.keys(liberiPilota)]);
    expect(nomiLiberiDi(pilota)).toEqual(Object.keys(liberiPilota));
    expect(nomiLiberiDi(pilota)).toHaveLength(57);
    expect(Object.fromEntries(nomiLiberiDi(pilota).map(n => [n, pilota[n]]))).toEqual(liberiPilota);
    expect(pilota).not.toHaveProperty("dati_installazione");
    expect(pilota).not.toHaveProperty("combinazioneAssegnata");
    // I campi dell'installazione sono quelli dell'elemento del gruppo con l'EAN, non della pilota
    expect([variante.id, variante.pilota, variante.ean_referenza, variante.sezione, variante.combinazione_assegnata]).toEqual(["variante", false, ALTRO, "DISPENSA", undefined]);
    // In JSON escono come gli altri campi; i nomi dichiarati no
    expect(JSON.parse(JSON.stringify(pilota))).toMatchObject(liberiPilota);
    expect(Object.keys(JSON.parse(JSON.stringify(pilota)))).toHaveLength(delDato.length + 57);
    expect(Object.getOwnPropertySymbols(pilota)).toContain(NOMI_LIBERI);
  });

  it("un campo dell'installazione con il nome di un campo del dato non esce; fra due nomi uguali in snake_case vince quello già scritto così", async () => {
    // Come nel volantino P2620: il box stampa meccanica "prezzo", l'installazione scrive TP_MM_KgL e il reparto come numero
    const dati: Riga = { M_FID: 1, meccanica: "TP_MM_KgL", reparto: 24, prezzo: 2.39, codice_referenza: "R1", ean: `${EAN}_${ALTRO}`, m_fid: 0, sezione: "TANTE ALTRE OFFERTE" };
    const s = sorgenti([volantino("20", "2026-10-26")], { 20: insightBase([box("1", 1, [prodotto([EAN])], { datiDellEan: dati, prezzo: 2.05 })]) });

    const [riga] = await leggi(s, { ean: EAN });

    expect([riga.meccanica, riga.reparto, riga.prezzo, riga.codice_referenza, riga.ean]).toEqual(["sconto", { codice: "10", nome: "Pasta e riso" }, 2.05, "R1", EAN]);
    expect(nomiLiberiDi(riga)).toEqual(["m_fid", "sezione"]);
    expect([riga.m_fid, riga.sezione]).toEqual([0, "TANTE ALTRE OFFERTE"]);
    expect(riga).not.toHaveProperty("M_FID");
  });

  it("prezzo_referenza è il prezzo della singola referenza con l'EAN; senza uno suo, quello del box", async () => {
    // Un box a 2,05: la variante con l'EAN ha nei suoi dati 1,99, l'altra variante non ha un prezzo suo
    const doppio = (id: string) => box(id, 1, [prodotto([EAN], "Pasta", "R1", null, 1.99), prodotto([ALTRO], "Pasta integrale", "R2")], { prezzo: 2.05 });
    const s = sorgenti([volantino("20", "2026-10-26")], { 20: insightBase([doppio("1")]) });

    const [propria] = await leggi(s, { ean: EAN });
    const [delBox] = await leggi(s, { ean: ALTRO });

    expect([propria.prezzo_referenza, propria.prezzo]).toEqual([1.99, 2.05]);
    expect([delBox.prezzo_referenza, delBox.prezzo]).toEqual([2.05, 2.05]);
    expect(storia.campi.find(c => c.campo === "prezzo_referenza")).toMatchObject({ tipo: "numero" });
  });

  it("i volantini escono dal più vecchio, a parità di inizio per codice; senza data in fondo", async () => {
    const s = sorgenti(
      [volantino("c", null), volantino("b", "2026-10-01"), volantino("a", "2026-03-01"), volantino("a2", "2026-10-01", { titolo: "VOL_a" })],
      Object.fromEntries(["a", "a2", "b", "c"].map(id => [id, insightBase([box(id, 1, [prodotto([EAN])])])]))
    );

    expect((await leggi(s, { ean: EAN })).map(r => (r.volantino as Riga).id)).toEqual(["a", "a2", "b", "c"]);
    // Una lettura sola dei box per tutti e quattro i volantini
    expect(s.insight.boxConEan).toHaveBeenCalledTimes(1);
    expect(s.insight.boxConEan).toHaveBeenCalledWith(["a", "a2", "b", "c"], EAN, { idGdo: "gdo-1" });
  });

  it("i box arrivano per id del volantino in minuscolo, anche se il volantino ha l'id in maiuscolo", async () => {
    const s = sorgenti([volantino("AB", "2026-01-01")], { AB: insightBase([box("1", 1, [prodotto([EAN])])]) });
    expect((await leggi(s, { ean: EAN })).map(r => r.id)).toEqual(["1"]);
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

  it("senza volantini con l'EAN nessuna riga, senza leggere i box", async () => {
    const s = sorgenti([], {});
    expect(await leggi(s, { ean: EAN })).toEqual([]);
    expect(s.insight.boxConEan).not.toHaveBeenCalled();
  });

  it("un volantino di cui la lettura dei box non trova niente non dà righe", async () => {
    const s = sorgenti([volantino("1", "2026-01-01"), volantino("2", "2026-02-01")], { 2: insightBase([box("b", 1, [prodotto([EAN])])]) });
    expect((await leggi(s, { ean: EAN })).map(r => r.id)).toEqual(["b"]);
  });

  it("la foto è quella della referenza con l'EAN, anche senza il PDF del volantino; mai quella di un altro prodotto del box", async () => {
    const s = sorgenti([volantino("1", "2026-01-01"), volantino("2", "2026-02-01")], {
      1: insightBase([box("senza-pdf", 1, [prodotto([EAN], "Pasta", "R1", foto(G1))])]),
      // La variante con l'EAN non ha una foto sua nel box: non prende quella del prodotto davanti
      2: insightBase([box("variante", 2, [prodotto([ALTRO], "Altro", "R9", foto(G2)), prodotto([EAN], "Pasta", "R1", null)])]),
    }, { pdf: { 1: null } });

    const righe = await leggi(s, { ean: EAN });

    expect(righe.map(r => [r.id, r.foto_referenza])).toEqual([["senza-pdf", foto(G1)], ["variante", null]]);
    // Il ritaglio c'è solo dove c'è il PDF: quello della variante è il suo box, con il prodotto davanti
    expect(righe.map(r => r.immagine)).toEqual([null, ritaglioUrl(2, "0.1,0.2,0.3,0.25")]);
    expect(s.volantini.fotoDellEan).toHaveBeenCalledTimes(1);
    expect(s.volantini.fotoDellEan).toHaveBeenCalledWith("gdo-1", EAN);
  });

  it("senza una foto sua nel box, la foto dello stesso EAN da un altro volantino, letta una volta sola", async () => {
    const s = sorgenti([volantino("1", "2026-01-01"), volantino("2", "2026-02-01")], {
      1: insightBase([box("a", 1, [prodotto([ALTRO], "Altro", "R9", foto(G2)), prodotto([EAN])]), box("b", 2, [prodotto([EAN])])]),
      2: insightBase([box("c", 1, [prodotto([EAN], "Pasta", "R1", foto(G1))])]),
    }, { altrove: G3 });

    const righe = await leggi(s, { ean: EAN });

    const indirizzoAltrove = `/olimpo/foto/getThumbNailOnDemand?guidId=${G3}&performante=true`;
    expect(righe.map(r => [r.id, r.foto_referenza])).toEqual([["a", indirizzoAltrove], ["b", indirizzoAltrove], ["c", foto(G1)]]);
    expect(s.volantini.fotoDellEan).toHaveBeenCalledTimes(1);
    // La miniatura si fa con il guid della foto presa altrove; il ritaglio resta quello del box della riga
    const complete = await storia.completaPagina!(s, righe, "gdo-1", tutto) as Riga[];
    expect(complete.map(r => r.foto_referenza_base64)).toEqual(["data:image/webp;base64,3333", "data:image/webp;base64,3333", "data:image/webp;base64,1111"]);
    expect(complete.map(r => r.immagine)).toEqual([ritaglioUrl(1, "0.1,0.2,0.3,0.25"), ritaglioUrl(2, "0.1,0.2,0.3,0.25"), ritaglioUrl(1, "0.1,0.2,0.3,0.25")]);
  });

  it("un EAN senza foto in nessun volantino ha foto_referenza e foto_referenza_base64 null, e comunque il ritaglio del box", async () => {
    const s = sorgenti([volantino("1", "2026-01-01")], { 1: insightBase([box("1", 1, [prodotto([EAN])])]) });

    const righe = await leggi(s, { ean: EAN });
    const complete = await storia.completaPagina!(s, righe, "gdo-1", tutto) as Riga[];

    expect(complete.map(r => [r.foto_referenza, r.foto_referenza_base64])).toEqual([[null, null]]);
    expect(complete.map(r => [r.immagine, r.immagine_base64])).toEqual([[ritaglioUrl(1, "0.1,0.2,0.3,0.25"), "data:image/jpeg;base64,1"]]);
    expect(s.immagini.miniatura).not.toHaveBeenCalled();
  });

  it("troppi volantini oltre il tempo della chiamata: BUDGET_SUPERATO che dice di restringere le date", async () => {
    const s = sorgenti([volantino("1", "2026-01-01")], { 1: insightBase([box("1", 1, [prodotto([EAN])])]) });
    await expect(leggi(s, { ean: EAN }, { chiesto: () => true, scadenza: Date.now() - 1 })).rejects.toMatchObject({ httpStatus: 422, codice: "BUDGET_SUPERATO", parametro: "dal" });
  });
});

describe("storia_referenza: ritaglio del box", () => {
  const leggiBox = async (boxes: unknown[], opzioni: { pdf?: Record<string, PdfLetto | null> } = {}) => {
    const s = sorgenti([volantino("1", "2026-01-01")], { 1: { box: boxes } }, opzioni);
    return { s, righe: await leggi(s, { ean: EAN }) };
  };

  it("il ritaglio è la posizione del box sulla pagina del PDF del volantino, con la proporzione della pagina rifilata", async () => {
    const { righe } = await leggiBox([box("1", 2, [prodotto([EAN])], { proporzionePagina: 0.7070707 })]);

    expect(righe[0].immagine).toBe(ritaglioUrl(2, "0.1,0.2,0.3,0.25", "0.707071"));
  });

  it("un box che esce dalla pagina si taglia al bordo della pagina rifilata", async () => {
    const { righe } = await leggiBox([
      box("destra", 1, [prodotto([EAN])], { geometria: { x: 0.8, y: -0.05, w: 0.4, h: 0.3 } }),
    ]);

    expect(righe[0].immagine).toBe(ritaglioUrl(1, "0.8,0,0.2,0.25"));
  });

  it("una proporzione della pagina che non ha senso non va a Olimpo: vale l'immagine intera", async () => {
    const { righe } = await leggiBox([box("1", 1, [prodotto([EAN])], { proporzionePagina: 9 })]);

    expect(righe[0].immagine).toBe(ritaglioUrl(1, "0.1,0.2,0.3,0.25"));
  });

  it("senza PDF, senza posizione, con la pagina fuori dal PDF o fuori dalla pagina il ritaglio non c'è", async () => {
    const { s, righe } = await leggiBox([
      box("senza-posizione", 1, [prodotto([EAN])], { geometria: null }),
      box("posizione-vuota", 1, [prodotto([EAN])], { geometria: { x: 0.1, y: 0.2, w: 0, h: 0.3 } }),
      box("fuori-dal-pdf", 5, [prodotto([EAN])]),
      box("fuori-dalla-pagina", 2, [prodotto([EAN])], { geometria: { x: 1.2, y: 0.2, w: 0.3, h: 0.3 } }),
      box("senza-pagina", null, [prodotto([EAN])]),
    ]);

    expect(righe.map(r => [r.id, r.immagine])).toEqual([
      ["senza-posizione", null], ["posizione-vuota", null], ["fuori-dalla-pagina", null], ["fuori-dal-pdf", null], ["senza-pagina", null],
    ]);
    const complete = await storia.completaPagina!(s, righe, "gdo-1", tutto) as Riga[];
    expect(complete.every(r => r.immagine_base64 === null)).toBe(true);
    expect(s.immagini.ritaglio).not.toHaveBeenCalled();
  });

  it("un PDF che non dice quante pagine ha non esclude nessuna pagina; senza PDF nessun ritaglio", async () => {
    const conPagineIgnote = await leggiBox([box("1", 9, [prodotto([EAN])])], { pdf: { 1: { idOlimpo: PDF, pagine: 0 } } });
    const senza = await leggiBox([box("1", 1, [prodotto([EAN])])], { pdf: { 1: null } });

    expect(conPagineIgnote.righe[0].immagine).toBe(ritaglioUrl(9, "0.1,0.2,0.3,0.25"));
    expect(senza.righe[0].immagine).toBeNull();
  });
});

describe("storia_referenza: ritaglio in base64 dopo la pagina", () => {
  const conTre = (ritaglio?: Ritaglio) => sorgenti(
    [volantino("1", "2026-01-01")],
    {
      1: {
        box: [
          box("1", 1, [prodotto([EAN])]),
          box("2", 1, [prodotto([EAN])]),
          box("3", 3, [prodotto([EAN])], { geometria: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 } }),
        ],
      },
    },
    { ritaglio }
  );

  it("il ritaglio si chiede solo se il campo è chiesto, una volta per box uguale", async () => {
    const s = conTre();
    const lette = await leggi(s, { ean: EAN });

    expect(await storia.completaPagina!(s, lette, "gdo-1", { chiesto: c => c !== "immagine_base64" && c !== "foto_referenza_base64" })).toBe(lette);
    expect(s.immagini.ritaglio).not.toHaveBeenCalled();

    const complete = await storia.completaPagina!(s, lette, "gdo-1", { chiesto: c => c === "immagine_base64" }) as Riga[];
    expect(complete.map(r => r.immagine_base64)).toEqual(["data:image/jpeg;base64,1", "data:image/jpeg;base64,1", "data:image/jpeg;base64,3"]);
    expect(s.immagini.ritaglio).toHaveBeenCalledTimes(2);
    expect(s.immagini.ritaglio).toHaveBeenNthCalledWith(1, { idPdf: PDF, pagina: 1, riquadro: { x: 0.1, y: 0.2, w: 0.3, h: 0.25 }, proporzione: null });
    expect(s.immagini.ritaglio).toHaveBeenNthCalledWith(2, { idPdf: PDF, pagina: 3, riquadro: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, proporzione: null });
    expect(s.immagini.miniatura).not.toHaveBeenCalled();
    // Il ritaglio da fare resta nascosto: non è un campo e non esce in JSON
    expect(Object.keys(complete[0]).sort()).toEqual(Object.keys(lette[0]).sort());
    expect(JSON.parse(JSON.stringify(complete[0]))).toEqual(Object.fromEntries(Object.entries(complete[0])));
  });

  it("un ritaglio che Olimpo non dà resta null nel base64, con l'indirizzo del ritaglio", async () => {
    const s = conTre(async () => null);
    const complete = await storia.completaPagina!(s, await leggi(s, { ean: EAN }), "gdo-1", tutto) as Riga[];
    expect(complete.map(r => r.immagine_base64)).toEqual([null, null, null]);
    expect(complete.map(r => r.immagine)).toEqual([ritaglioUrl(1, "0.1,0.2,0.3,0.25"), ritaglioUrl(1, "0.1,0.2,0.3,0.25"), ritaglioUrl(3, "0.5,0.5,0.5,0.5")]);
  });
});

describe("storia_referenza: foto in base64 dopo la pagina", () => {
  const righe = async (s: SorgentiDati) => leggi(s, { ean: EAN });
  const conTre = (miniatura?: Miniatura) => sorgenti(
    [volantino("1", "2026-01-01")],
    {
      1: {
        box: [
          box("1", 1, [prodotto([EAN], "Pasta", "R1", foto(G1))]),
          box("2", 2, [prodotto([EAN], "Pasta", "R1", foto(G1))]),
          box("3", 3, [prodotto([EAN], "Pasta", "R1", foto(G2))]),
        ],
      },
    },
    { miniatura }
  );

  it("la miniatura si chiede solo se il campo è chiesto, una volta per foto anche se è in più box", async () => {
    const s = conTre();
    const lette = await righe(s);

    expect(await storia.completaPagina!(s, lette, "gdo-1", { chiesto: c => c !== "immagine_base64" && c !== "foto_referenza_base64" })).toBe(lette);
    expect(s.immagini.miniatura).not.toHaveBeenCalled();

    const complete = await storia.completaPagina!(s, lette, "gdo-1", { chiesto: c => c === "foto_referenza_base64" }) as Riga[];
    expect(complete.map(r => r.foto_referenza_base64)).toEqual(["data:image/webp;base64,1111", "data:image/webp;base64,1111", "data:image/webp;base64,2222"]);
    // Il ritaglio non è chiesto: resta null e non si chiede a Olimpo
    expect(complete.map(r => r.immagine_base64)).toEqual([null, null, null]);
    expect(s.immagini.ritaglio).not.toHaveBeenCalled();
    expect(s.immagini.miniatura).toHaveBeenCalledTimes(2);
    expect(s.immagini.miniatura).toHaveBeenNthCalledWith(1, G1);
    expect(s.immagini.miniatura).toHaveBeenNthCalledWith(2, G2);
    // Il guid della foto resta nascosto: non è un campo e non esce in JSON
    expect(Object.keys(complete[0]).sort()).toEqual(Object.keys(lette[0]).sort());
    expect(JSON.parse(JSON.stringify(complete[0]))).toEqual(Object.fromEntries(Object.entries(complete[0])));
  });

  it("una foto che Olimpo non dà resta null nel base64, con l'indirizzo della foto", async () => {
    const s = conTre(async () => null);
    const complete = await storia.completaPagina!(s, await righe(s), "gdo-1", tutto) as Riga[];
    expect(complete.map(r => [r.foto_referenza, r.foto_referenza_base64])).toEqual([[foto(G1), null], [foto(G1), null], [foto(G2), null]]);
  });

  it("oltre il tempo della chiamata: BUDGET_SUPERATO che dice di ridurre le righe per pagina", async () => {
    const s = conTre();
    await expect(storia.completaPagina!(s, await righe(s), "gdo-1", { chiesto: () => true, scadenza: Date.now() - 1 }))
      .rejects.toMatchObject({ httpStatus: 422, codice: "BUDGET_SUPERATO", parametro: "righe_per_pagina" });
  });
});
