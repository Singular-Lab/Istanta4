import { describe, expect, it } from "vitest";
import {
  BLOCCHI_PREDEFINITI,
  CAPITOLO_SENZA_SCELTE,
  REGIA_VUOTA,
  type AnteprimaRegia,
  type CapitoloDelVolantino,
  type ContenutoRegia,
  type Regia,
  type SceltaCapitolo,
} from "../../../../lib/sitoWeb/regia/tipi";
import { problemaBlocco } from "../../../../lib/sitoWeb/regia/validatori";
import { conBlocco, conOfferteRimesse } from "./contenuto";
import { LAZIO, regiaDiProva, UMBRIA } from "./datiDiProva";
import { altroveDi, fondoCapitolo, nuovoBlocco, orfaniDaSistemare, sezioniDi, testoPagine } from "./sezioni";

const capitolo = (id: string, nome: string, altro: Partial<CapitoloDelVolantino> = {}): CapitoloDelVolantino => ({
  id,
  nome,
  nomeDaConfermare: false,
  pagine: [2, 3],
  testata: null,
  tinta: null,
  offerte: ["1", "2"],
  forma: "reparto",
  ...altro,
});
const CAPITOLI = [capitolo("g-1", "Cantina"), capitolo("g-2", "Dispensa", { pagine: [4], offerte: ["3"] })];
const contenuto = (regia: Partial<Regia> = {}): ContenutoRegia => ({ regia: { ...REGIA_VUOTA, ...regia }, fissi: BLOCCHI_PREDEFINITI });
const prova = (voci: AnteprimaRegia["voci"], orfani: AnteprimaRegia["orfani"] = []) => ({ voci, orfani }) as AnteprimaRegia;

describe("il fondo dietro una scritta del volantino", () => {
  const scritta = (colore: string | null, tinta: string | null) =>
    fondoCapitolo(capitolo("g-1", "Cantina", { tinta, testata: { impronta: "a".repeat(16), larghezza: 300, altezza: 90, colore } }));

  it("è la tinta della sezione, il bianco o il nero: il primo su cui la scritta si legge", () => {
    expect(scritta("#ffffff", "#6f131d")).toBe("#6f131d");
    expect(scritta("#1d4174", "#0a2a50")).toBe("#ffffff");
    expect(scritta("#ffffff", "#bcc4cc")).toBe("#16181d");
    expect(scritta("#ffffff", null)).toBe("#16181d");
    expect(scritta(null, "#bcc4cc")).toBe("#bcc4cc");
  });

  it("senza scritta è la tinta, se c'è", () => {
    expect(fondoCapitolo(capitolo("g-1", "Cantina", { tinta: "#6f131d" }))).toBe("#6f131d");
    expect(fondoCapitolo(capitolo("g-1", "Cantina"))).toBeUndefined();
  });
});

describe("le sezioni del pannello", () => {
  it("nomi, pagine e offerte dal volantino, con i nomi cambiati", () => {
    const sezioni = sezioniDi(contenuto({ capitoli: { "g-2": { ...CAPITOLO_SENZA_SCELTE, nome: "La dispensa" } } }), CAPITOLI, null);
    expect(sezioni.map(({ nome, dettaglio }) => [nome, dettaglio])).toEqual([
      ["Cantina", "pagine 2-3, 2 offerte"],
      ["La dispensa", "pagina 4, 1 offerta"],
      ["Sfoglia il volantino", ""],
    ]);
  });

  it("dice perché una sezione non si vede, e chi nasconde o rimette lo vede subito", () => {
    const voci: AnteprimaRegia["voci"] = [
      { id: "g-1", tipo: "capitolo", nonSiVede: "nascosto" },
      { id: "g-2", tipo: "capitolo", nonSiVede: "vuoto" },
      { id: "b-sfogliabile", tipo: "blocco-fisso", nonSiVede: null },
    ];
    // g-1 è appena stata rimessa: la risposta è di prima
    expect(sezioniDi(contenuto(), CAPITOLI, prova(voci)).map(({ nonSiVede }) => nonSiVede)).toEqual([null, "vuoto", null]);
    const nascosta = contenuto({ capitoli: { "g-2": { ...CAPITOLO_SENZA_SCELTE, nascosto: true } } });
    expect(sezioniDi(nascosta, CAPITOLI, prova(voci))[1].nonSiVede).toBe("nascosto");
  });

  it("le offerte tenute fuori si dicono finché non si rimettono; se mancano tutte il giorno non c'entra", () => {
    const voci: AnteprimaRegia["voci"] = [
      { id: "g-1", tipo: "capitolo", nonSiVede: "vuoto", trattenute: ["1", "2"] },
      { id: "g-2", tipo: "capitolo", nonSiVede: null },
    ];
    expect(sezioniDi(contenuto(), CAPITOLI, prova(voci))[0]).toMatchObject({ nonSiVede: null, trattenute: ["1", "2"] });
    expect(sezioniDi(contenuto(), CAPITOLI, prova(voci))[1].trattenute).toEqual([]);
    const rimessa = conOfferteRimesse(contenuto(), "g-1", ["1", "2"]);
    expect(sezioniDi(rimessa, CAPITOLI, prova(voci))[0]).toMatchObject({ nonSiVede: null, trattenute: [] });
  });

  it("una sezione da decidere non lo è più appena si sceglie", () => {
    const voci: AnteprimaRegia["voci"] = [{ id: "g-1", tipo: "capitolo", nonSiVede: "da-decidere" }];
    expect(sezioniDi(contenuto(), CAPITOLI, prova(voci))[0].nonSiVede).toBe("da-decidere");
    expect(sezioniDi(contenuto({ capitoli: { "g-1": CAPITOLO_SENZA_SCELTE } }), CAPITOLI, prova(voci))[0].nonSiVede).toBeNull();
  });

  it("la scritta disegnata è da confermare finché non se ne scrive il testo, o non si dice che non è un titolo", () => {
    const testata = { impronta: "a".repeat(16), larghezza: 300, altezza: 90, colore: null };
    const incerta = capitolo("g-1", "Ortofrutta", { testata, nomeDaConfermare: true });
    const scritta = (scelta: Partial<SceltaCapitolo>, altro: CapitoloDelVolantino = incerta) =>
      sezioniDi(contenuto({ capitoli: { "g-1": { ...CAPITOLO_SENZA_SCELTE, ...scelta } } }), [altro], null)[0].scritta;

    expect(scritta({})).toBe("da-confermare");
    expect(scritta({ nome: "  " })).toBe("da-confermare");
    expect(scritta({ nome: "I freschi" })).toBe("confermata");
    expect(scritta({ senzaTestata: true })).toBeNull();
    // Nascosta non va sul sito: non c'è fretta di leggerla
    expect(scritta({ nascosto: true })).toBeNull();
    expect(scritta({}, capitolo("g-1", "I freschi", { testata }))).toBeNull();
    expect(scritta({}, capitolo("g-1", "Ortofrutta", { nomeDaConfermare: true }))).toBeNull();
  });

  it("una sezione da completare dice che cosa manca", () => {
    const conTesto = conBlocco(contenuto(), { blocco: nuovoBlocco("testo"), posizione: null });
    expect(sezioniDi(conTesto, CAPITOLI, null).find(({ trovato }) => trovato?.blocco.tipo === "testo")).toMatchObject({ nome: "Testo", problema: "scrivi il testo." });
  });
});

it("le pagine di fila si dicono da... a, le altre una per una", () => {
  expect([[], [3], [3, 4, 5], [3, 7]].map(testoPagine)).toEqual(["", "pagina 3", "pagine 3-5", "pagine 3, 7"]);
});

it("un blocco nuovo è accettato dal server, o gli manca solo quello che si deve scrivere", () => {
  expect(problemaBlocco(nuovoBlocco("offerte"))).toBeNull();
  expect(problemaBlocco(nuovoBlocco("punti-vendita"))).toBeNull();
  expect(problemaBlocco(nuovoBlocco("sfogliabile"))).toBeNull();
  expect(problemaBlocco(nuovoBlocco("buono"))).toMatch(/valore del buono/);
});

it("fra le scelte rimaste senza sezione non ci sono quelle già tolte né quelle senza niente da perdere", () => {
  const nascosta = { ...CAPITOLO_SENZA_SCELTE, nascosto: true };
  const orfani = ["g-a", "g-b", "g-c", "g-d"].map(idCapitolo => ({ idCapitolo, scelta: nascosta, blocca: true }));
  const { regia, fissi } = contenuto({ capitoli: { "g-a": nascosta, "g-b": CAPITOLO_SENZA_SCELTE, "g-d": { ...CAPITOLO_SENZA_SCELTE, mostrate: ["1"] } } });
  expect(orfaniDaSistemare(prova([], orfani), { regia, fissi }).map(({ idCapitolo }) => idCapitolo)).toEqual(["g-a"]);
});

describe("dove c'è ancora una sezione che in quest'area manca", () => {
  const MARCHE = { id: "a3", nome: "Marche" };
  const aree = [LAZIO, UMBRIA, MARCHE].map(area => ({ idKit: `k-${area.id}`, area, veste: "certa" as const, sito: "online" as const }));
  const aperta = regiaDiProva("k-a1");

  it("di una scelta salvata lo dice il server; un'area taciuta non ce l'ha", () => {
    const conRisposta = { ...aperta, altrove: [{ idCapitolo: "g-9", presente: [UMBRIA.id], incerto: [] }] };
    expect(altroveDi("g-9", conRisposta, aree, [])).toEqual({ presente: ["Umbria"], incerto: [] });
    const incerta = { ...aperta, altrove: [{ idCapitolo: "g-9", presente: [], incerto: [MARCHE.id] }] };
    expect(altroveDi("g-9", incerta, aree, [])).toEqual({ presente: [], incerto: ["Marche"] });
  });

  it("di una non ancora salvata si guarda nei volantini già aperti; degli altri non si sa", () => {
    const umbria = regiaDiProva("k-a2");
    expect(altroveDi("g-1", aperta, aree, [aperta, umbria])).toEqual({ presente: ["Umbria"], incerto: ["Marche"] });
    expect(altroveDi("g-9", aperta, aree, [aperta, umbria])).toEqual({ presente: [], incerto: ["Marche"] });
  });
});
