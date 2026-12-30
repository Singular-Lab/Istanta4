import { describe, expect, it } from "vitest";
import type { PromoInRegia } from "../../../../lib/sitoWeb/regia/tipi";
import { daAprire, giornoDiPartenza, isStessoVolantino, kitDellArea, lineaDi, promoDelKit, volantinoDaMostrare, volantinoDel } from "./linea";

const promo = (idKit: string, dal: string, al: string, altro: Partial<PromoInRegia> = {}): PromoInRegia => ({
  idKit,
  promo: `Promo ${idKit}`,
  insegna: { id: "i1", nome: "Superprova" },
  formato: null,
  dal,
  al,
  copertina: null,
  titolo: null,
  tinta: "#224466",
  modificata: false,
  aree: [{ idKit, area: { id: "a1", nome: "Lazio" }, veste: "certa", sito: "online" }],
  ...altro,
});

const VECCHIO = promo("k1", "2027-01-01", "2027-01-14");
const DI_OGGI = promo("k2", "2027-01-15", "2027-01-28");
const PROSSIMO = promo("k3", "2027-01-29", "2027-02-10");
const ELENCO = [PROSSIMO, VECCHIO, DI_OGGI];
const OGGI = "2027-01-20";

describe("la linea del tempo", () => {
  it("una riga per insegna, i volantini in ordine e al loro posto", () => {
    const mini = promo("m1", "2027-01-15", "2027-01-28", { insegna: { id: "i2", nome: "Miniprova" } });
    const linea = lineaDi([...ELENCO, mini], OGGI);
    expect(linea).toMatchObject({ dal: "2026-12-29", al: "2027-02-13", giorni: 47 });
    expect(linea.righe.map(({ insegna }) => insegna.nome)).toEqual(["Miniprova", "Superprova"]);
    expect(linea.righe[1].volantini.map(({ promo: { idKit }, inizio, giorni, corsia }) => [idKit, inizio, giorni, corsia])).toEqual([
      ["k1", 3, 14, 0],
      ["k2", 17, 14, 0],
      ["k3", 31, 13, 0],
    ]);
  });

  it("due volantini negli stessi giorni non si coprono", () => {
    const speciale = promo("k4", "2027-01-18", "2027-01-22", { formato: "Speciale" });
    const [riga] = lineaDi([...ELENCO, speciale], OGGI).righe;
    expect(riga.corsie).toBe(2);
    expect(riga.volantini.find(voce => voce.promo === speciale)?.corsia).toBe(1);
    expect(riga.volantini.find(voce => voce.promo === PROSSIMO)?.corsia).toBe(0);
  });

  it("oggi c'è sempre, anche quando le promozioni sono finite", () => {
    expect(lineaDi([VECCHIO], "2027-03-01").al).toBe("2027-03-04");
  });
});

describe("che cosa si apre", () => {
  it("in partenza il volantino di oggi, altrimenti il prossimo, altrimenti l'ultimo", () => {
    expect(daAprire(ELENCO, OGGI)).toBe(DI_OGGI);
    expect(daAprire([VECCHIO, PROSSIMO], OGGI)).toBe(PROSSIMO);
    expect(daAprire([VECCHIO], OGGI)).toBe(VECCHIO);
    expect(daAprire([], OGGI)).toBeNull();
  });

  it("in partenza non un volantino senza PDF, che non si apre, se ce n'è un altro", () => {
    const pronto = { ...VECCHIO, copertina: "/copertina" };
    expect(daAprire([pronto, DI_OGGI, PROSSIMO], OGGI)).toBe(pronto);
  });

  it("spostando il giorno, il volantino di quel giorno della stessa insegna", () => {
    const altra = promo("m1", "2027-01-01", "2027-01-14", { insegna: { id: "i2", nome: "Miniprova" } });
    expect(volantinoDel([altra, ...ELENCO], "2027-01-10", DI_OGGI)).toBe(VECCHIO);
    expect(volantinoDel(ELENCO, "2027-01-16", DI_OGGI)).toBe(DI_OGGI);
    expect(volantinoDel(ELENCO, "2027-06-01", DI_OGGI)).toBeNull();
  });

  it("fra due formati resta quello che si stava guardando", () => {
    const intero = promo("k5", "2027-02-11", "2027-02-20", { formato: "Intero" });
    const mezzo = promo("k6", "2027-02-11", "2027-02-20", { formato: "Mezzo" });
    expect(volantinoDel([intero, mezzo], "2027-02-12", { ...DI_OGGI, formato: "Mezzo" })).toBe(mezzo);
  });

  it("il kit di un'altra area apre la stessa promozione", () => {
    const conAree = { ...DI_OGGI, aree: [...DI_OGGI.aree, { ...DI_OGGI.aree[0], idKit: "k2-umbria" }] };
    expect(promoDelKit([VECCHIO, conAree], "k2-umbria")).toBe(conAree);
    expect(promoDelKit(ELENCO, "sconosciuto")).toBeNull();
  });

  it("passando a un'altra promozione si resta nella stessa area, se c'è anche lì", () => {
    const conUmbria = { ...DI_OGGI, aree: [...DI_OGGI.aree, { ...DI_OGGI.aree[0], idKit: "k2-umbria", area: { id: "a2", nome: "Umbria" } }] };
    expect(kitDellArea(conUmbria, "a2")).toBe("k2-umbria");
    expect(kitDellArea(PROSSIMO, "a2")).toBe("k3");
    expect(kitDellArea(PROSSIMO, undefined)).toBe("k3");
  });

  it("un volantino è lo stesso anche con i kit rifatti, o quando il formato si comincia a scrivere", () => {
    const rifatto = promo("k9", DI_OGGI.dal, DI_OGGI.al, { promo: DI_OGGI.promo });
    expect(isStessoVolantino(DI_OGGI, rifatto)).toBe(true);
    expect(isStessoVolantino(DI_OGGI, { ...DI_OGGI, formato: "Rivista" })).toBe(true);
    expect(isStessoVolantino(DI_OGGI, { ...rifatto, formato: "Mezzo" })).toBe(false);
    expect(isStessoVolantino(DI_OGGI, { ...rifatto, dal: "2028-01-15" })).toBe(false);
  });

  it("quello aperto resta anche se ne arriva uno che si aprirebbe prima, o se non c'è più", () => {
    const appenaUscito = promo("k0", "2027-01-10", "2027-01-30");
    expect(daAprire([appenaUscito, ...ELENCO], OGGI)).toBe(appenaUscito);
    expect(volantinoDaMostrare([appenaUscito, ...ELENCO], null, DI_OGGI, OGGI)).toBe(DI_OGGI);
    expect(volantinoDaMostrare([appenaUscito], "k2", DI_OGGI, OGGI)).toBe(DI_OGGI);
    const conFormato = { ...DI_OGGI, formato: "Rivista" };
    expect(volantinoDaMostrare([conFormato], null, DI_OGGI, OGGI)).toBe(conFormato);
  });

  it("un altro si apre se è nell'indirizzo; senza niente di aperto, quello di oggi", () => {
    expect(volantinoDaMostrare(ELENCO, "k3", DI_OGGI, OGGI)).toBe(PROSSIMO);
    expect(volantinoDaMostrare(ELENCO, "sparito", null, OGGI)).toBe(DI_OGGI);
  });

  it("un volantino si guarda oggi, o dal suo primo giorno", () => {
    expect(giornoDiPartenza(DI_OGGI, OGGI)).toBe(OGGI);
    expect(giornoDiPartenza(PROSSIMO, OGGI)).toBe("2027-01-29");
  });
});
