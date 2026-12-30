import { describe, expect, it } from "vitest";
import { REGIA_VUOTA, type Regia, type RegiaAperta } from "../../../../lib/sitoWeb/regia/tipi";
import type { GraficaConosciuta } from "../../../../lib/sitoWeb/veste/tipi";
import { comeLetto, opzioniTitolo, titoliIndicati, titoloInUso } from "./aspetto";
import { regiaDiProva } from "./datiDiProva";

const grafica = (id: string, testo: string | null, ruolo: GraficaConosciuta["ruolo"] = "titolo") => ({ id, testo, ruolo }) as GraficaConosciuta;
const veste = (altro: Partial<RegiaAperta["veste"]> = {}): RegiaAperta["veste"] => ({ ...regiaDiProva("k1").veste, ...altro });
const regia = (altro: Partial<Regia> = {}): Regia => ({ ...REGIA_VUOTA, ...altro });
const [LETTO, COPERTINA] = [0, 1];

describe("le scelte per il titolo", () => {
  it("il titolo letto, la copertina e quelli indicati a mano", () => {
    const opzioni = opzioniTitolo(veste(), [grafica("t1", "Speciale inverno")], "tutte", regia());
    expect(opzioni.map(({ valore, descrizione, scelta }) => [valore, descrizione, scelta])).toEqual([
      ["letto", "Il titolo disegnato della prima pagina.", null],
      ["copertina", "La prima pagina del volantino, com'è.", { tipo: "copertina" }],
      ["t1", '"Speciale inverno"', { tipo: "grafica", grafica: "t1" }],
    ]);
  });

  it.each([
    ["mentre si legge", veste({ stato: "in-lettura", titolo: null }), "Il volantino non è ancora letto."],
    ["senza un titolo", veste({ stato: "da-confermare", titolo: null }), "Nella prima pagina non ho trovato un titolo."],
    ["con un dubbio", veste({ stato: "da-confermare" }), "Non è sicuro: finché non lo controlli si vede la copertina."],
    ["un titolo già conosciuto", veste({ grafica: grafica("t9", "Sconti d'inverno") }), "\"Sconti d'inverno\""],
  ])("spiega quello letto: %s", (_caso, letta, attesa) => {
    expect(opzioniTitolo(letta, [], "tutte", regia())[LETTO].descrizione).toBe(attesa);
  });

  it("per una sola area quello letto si può rimettere solo se ha un nome suo: vuoto vuol dire come le altre", () => {
    const conCopertina = regia({ titolo: { tipo: "copertina" } });
    expect(opzioniTitolo(veste(), [], "area", conCopertina)[LETTO]).toMatchObject({ disabilitata: true, scelta: null });
    const conosciuto = opzioniTitolo(veste({ grafica: grafica("t9", null) }), [], "area", conCopertina)[LETTO];
    expect(conosciuto).toMatchObject({ disabilitata: false, scelta: { tipo: "grafica", grafica: "t9" } });
    // Se per tutte vale già quello letto, non c'è niente da scrivere
    expect(opzioniTitolo(veste(), [], "area", regia())[LETTO]).toMatchObject({ disabilitata: false, scelta: null });
    expect(opzioniTitolo(veste(), [], "area", conCopertina)[COPERTINA].disabilitata).toBe(false);
  });

  it("quello letto non compare due volte, e i riquadri di servizio non sono titoli", () => {
    const letto = grafica("t9", "Sconti d'inverno");
    expect(opzioniTitolo(veste({ grafica: letto }), [letto], "tutte", regia()).map(({ valore }) => valore)).toEqual(["letto", "copertina"]);
    expect(titoliIndicati([grafica("t1", "Uno"), grafica("t1", "Uno"), grafica("s1", null, "servizio")]).map(({ id }) => id)).toEqual(["t1"]);
  });

  it("riconosce l'opzione in uso", () => {
    const letta = veste({ grafica: grafica("t9", null) });
    expect(titoloInUso(null, letta)).toBe("letto");
    expect(titoloInUso({ tipo: "copertina" }, letta)).toBe("copertina");
    expect(titoloInUso({ tipo: "grafica", grafica: "t9" }, letta)).toBe("letto");
    expect(titoloInUso({ tipo: "grafica", grafica: "t1" }, letta)).toBe("t1");
  });
});

describe("tornare al fondo o alla forma del volantino", () => {
  it("per tutte si toglie la scelta; per una sola area si scrive il valore letto, se le altre ne hanno un altro", () => {
    const conFondo = regia({ fondo: "#aa0000" });
    expect(comeLetto("fondo", "#224466", "tutte", conFondo)).toBeNull();
    expect(comeLetto("fondo", "#224466", "area", conFondo)).toBe("#224466");
    expect(comeLetto("forma", "grande", "area", conFondo)).toBeNull();
  });
});
