import { describe, expect, it } from "vitest";
import {
  CAPITOLO_SENZA_SCELTE,
  VISIBILE_A_TUTTI,
  type BloccoTesto,
  type ContenutoRegia,
  type SceltaCapitolo,
} from "../../../../lib/sitoWeb/regia/tipi";
import { conAspetto, conBlocco, conCapitolo, conOfferteRimesse, senzaBlocco, senzaCapitolo } from "./contenuto";
import { CAPITOLI, contenutoDiProva, LAZIO, offertaDiProva, UMBRIA } from "./datiDiProva";
import { unisciContenuto } from "./unisciContenuto";

const [CANTINA, DISPENSA] = CAPITOLI;
const VUOTO = contenutoDiProva();
const NASCOSTA = { nascosto: true };
const SOLO_LAZIO = { visibilita: { ...VISIBILE_A_TUTTI, aree: [LAZIO.id] } };
const scelta = (modifica: Partial<SceltaCapitolo>): SceltaCapitolo => ({ ...CAPITOLO_SENZA_SCELTE, ...modifica });
const DELLA_CANTINA = [offertaDiProva(11), offertaDiProva(12)];

const testo = (scritto = "Aperti la domenica"): BloccoTesto => ({ id: "b-1", tipo: "testo", titolo: "Orari", testo: scritto, visibilita: VISIBILE_A_TUTTI });
const conTesto = (contenuto: ContenutoRegia, posizione: "fine" | null, scritto?: string) => conBlocco(contenuto, { blocco: testo(scritto), posizione });

describe("quello che un altro ha nascosto resta nascosto", () => {
  it.each([
    ["nascosta", NASCOSTA],
    ["riservata", SOLO_LAZIO],
  ])("una sezione %s mentre qui le si dava un nome, senza scelte di prima", (_caso, sua) => {
    const mie = conCapitolo(VUOTO, CANTINA, { nome: "I vini" });
    const unito = unisciContenuto(VUOTO, mie, conCapitolo(VUOTO, CANTINA, sua));
    expect(unito.regia.capitoli[CANTINA.id]).toEqual(scelta({ nome: "I vini", ...sua, offerte: DELLA_CANTINA }));
  });

  it("anche se qui si è tolto il nome scelto, e della scelta non restava niente", () => {
    const base = conCapitolo(VUOTO, CANTINA, { nome: "I vini" });
    const mie = conCapitolo(base, CANTINA, { nome: null });
    expect(mie.regia.capitoli).toEqual({});
    const unito = unisciContenuto(base, mie, conCapitolo(base, CANTINA, NASCOSTA));
    expect(unito.regia.capitoli[CANTINA.id]).toEqual(scelta({ ...NASCOSTA, offerte: DELLA_CANTINA }));
  });

  it("rimessa sul sito qui, resta visibile con il nome dato dall'altro", () => {
    const base = conCapitolo(VUOTO, CANTINA, NASCOSTA);
    const unito = unisciContenuto(base, conCapitolo(base, CANTINA, { nascosto: false }), conCapitolo(base, CANTINA, { nome: "I vini" }));
    expect(unito.regia.capitoli[CANTINA.id]).toEqual(scelta({ nome: "I vini" }));
  });

  it("tolta da uno e senza altro da tenere, la scelta non resta", () => {
    const base = conCapitolo(VUOTO, CANTINA, NASCOSTA);
    const altra = { ...CANTINA, offerte: [offertaDiProva(13)] };
    expect(unisciContenuto(base, senzaCapitolo(base, CANTINA.id), conCapitolo(base, altra, NASCOSTA)).regia.capitoli).toEqual({});
  });

  it("ricorda le offerte di tutti e due", () => {
    const altroVolantino = { ...CANTINA, offerte: [offertaDiProva(13)] };
    const unito = unisciContenuto(VUOTO, conCapitolo(VUOTO, CANTINA, SOLO_LAZIO), conCapitolo(VUOTO, altroVolantino, NASCOSTA));
    expect(unito.regia.capitoli[CANTINA.id].offerte).toEqual([offertaDiProva(11), offertaDiProva(12), offertaDiProva(13)]);
  });

  it("un'offerta rimessa qui mentre l'altro ne nascondeva la sezione resta fuori", () => {
    const mie = conOfferteRimesse(VUOTO, DISPENSA.id, [offertaDiProva(11), offertaDiProva(99)]);
    const unito = unisciContenuto(VUOTO, mie, conCapitolo(VUOTO, CANTINA, NASCOSTA));
    expect(unito.regia.capitoli[DISPENSA.id].mostrate).toEqual([offertaDiProva(99)]);
  });

  it("una sezione guardata e lasciata com'è resta segnata", () => {
    const mie = conCapitolo(VUOTO, DISPENSA, {}, true);
    const unito = unisciContenuto(VUOTO, mie, conCapitolo(VUOTO, CANTINA, NASCOSTA));
    expect(Object.keys(unito.regia.capitoli).sort()).toEqual([CANTINA.id, DISPENSA.id]);
  });
});

it("l'aspetto di un'area: la forma scelta qui e il colore scelto dall'altro", () => {
  const mie = conAspetto(VUOTO, { forma: "festa" }, UMBRIA.id, UMBRIA.id);
  const sue = conAspetto(VUOTO, { fondo: "#112233" }, UMBRIA.id, UMBRIA.id);
  expect(unisciContenuto(VUOTO, mie, sue).regia.aree).toEqual({ [UMBRIA.id]: { titolo: null, fondo: "#112233", forma: "festa" } });
});

describe("un blocco sta in un posto solo", () => {
  const base = conTesto(VUOTO, null);

  it.each([
    ["spostato qui e cambiato dall'altro", conTesto(base, "fine"), conTesto(base, null, "Chiusi il lunedì")],
    ["spostato dall'altro e cambiato qui", conTesto(base, null, "Chiusi il lunedì"), conTesto(base, "fine")],
  ])("%s", (_caso, mie, sue) => {
    const { regia, fissi } = unisciContenuto(base, mie, sue);
    expect(regia.blocchi).toEqual([]);
    expect(fissi.blocchi).toHaveLength(VUOTO.fissi.blocchi.length + 1);
    expect(fissi.blocchi).toContainEqual({ blocco: testo("Chiusi il lunedì"), posizione: "fine" });
  });

  it("spostato qui ed eliminato dall'altro non torna", () => {
    const unito = unisciContenuto(base, conTesto(base, "fine"), senzaBlocco(base, "b-1"));
    expect(unito).toEqual(VUOTO);
  });
});
