import { describe, expect, it } from "vitest";
import {
  BLOCCHI_PREDEFINITI,
  CAPITOLO_SENZA_SCELTE,
  REGIA_VUOTA,
  VISIBILE_A_TUTTI,
  type BloccoTesto,
  type ContenutoRegia,
  type Regia,
} from "../../../../lib/sitoWeb/regia/tipi";
import {
  areeConEccezione,
  conAspetto,
  conBlocco,
  conCapitolo,
  conOfferteRimesse,
  daProvare,
  ordineDi,
  riassegna,
  senzaBlocco,
  senzaCapitolo,
  sposta,
  trovaBlocco,
} from "./contenuto";
import { capitoloDelVolantino, offertaDiProva } from "./datiDiProva";

const CANTINA = capitoloDelVolantino("g-1", "Cantina");

const LAZIO = "area-lazio";
const UMBRIA = "area-umbria";

const contenuto = (regia: Partial<Regia> = {}): ContenutoRegia => ({ regia: { ...REGIA_VUOTA, ...regia }, fissi: BLOCCHI_PREDEFINITI });
const testo = (id: string, scritto = "Aperti la domenica"): BloccoTesto => ({ id, tipo: "testo", titolo: "Orari", testo: scritto, visibilita: VISIBILE_A_TUTTI });

describe("aspetto per area", () => {
  it("una scelta per tutte le aree si scrive una volta sola", () => {
    const { regia } = conAspetto(contenuto(), { forma: "festa" }, null, LAZIO);
    expect(regia.forma).toBe("festa");
    expect(regia.aree).toEqual({});
  });

  it("una scelta per un'area lascia le altre come sono", () => {
    const { regia } = conAspetto(contenuto({ forma: "festa" }), { forma: "coppia" }, LAZIO, LAZIO);
    expect(regia.forma).toBe("festa");
    expect(regia.aree).toEqual({ [LAZIO]: { titolo: null, fondo: null, forma: "coppia" } });
  });

  it("scegliendo per tutte, l'area che si guarda perde la sua eccezione e le altre la tengono", () => {
    const prima = contenuto({
      aree: { [LAZIO]: { titolo: null, fondo: "#112233", forma: "coppia" }, [UMBRIA]: { titolo: null, fondo: null, forma: "sottocosto" } },
    });
    const { regia } = conAspetto(prima, { forma: "festa" }, null, LAZIO);
    expect(regia.aree).toEqual({ [LAZIO]: { titolo: null, fondo: "#112233", forma: null }, [UMBRIA]: { titolo: null, fondo: null, forma: "sottocosto" } });
    expect(areeConEccezione(regia, "forma", [LAZIO, UMBRIA])).toEqual([UMBRIA]);
  });

  it("tornando come le altre aree non resta un'eccezione vuota", () => {
    const prima = conAspetto(contenuto(), { fondo: "#112233" }, LAZIO, LAZIO);
    expect(conAspetto(prima, { fondo: null }, LAZIO, LAZIO).regia.aree).toEqual({});
  });
});

describe("capitoli", () => {
  it("una scelta si conserva, e tornata com'era non resta", () => {
    const rinominata = conCapitolo(contenuto(), CANTINA, { nome: "I vini" });
    expect(rinominata.regia.capitoli).toEqual({ "g-1": { ...CAPITOLO_SENZA_SCELTE, nome: "I vini" } });
    expect(conCapitolo(rinominata, CANTINA, { nome: null }).regia.capitoli).toEqual({});
  });

  it("nascosta o riservata ricorda subito le offerte che ha, insieme a quelle delle altre aree", () => {
    const riservata = conCapitolo(contenuto(), CANTINA, { visibilita: { ...VISIBILE_A_TUTTI, aree: [LAZIO] } });
    expect(riservata.regia.capitoli["g-1"].offerte).toEqual([offertaDiProva(11), offertaDiProva(12)]);

    const altrove = contenuto({ capitoli: { "g-1": { ...CAPITOLO_SENZA_SCELTE, nome: "Vini", offerte: [offertaDiProva(90)] } } });
    const nascosta = conCapitolo(altrove, CANTINA, { nascosto: true });
    expect(nascosta.regia.capitoli["g-1"]).toMatchObject({ nascosto: true, offerte: [offertaDiProva(11), offertaDiProva(12), offertaDiProva(90)] });
    // Rimessa e nascosta di nuovo guardando un'area sola: quelle delle altre non si perdono
    expect(conCapitolo(conCapitolo(nascosta, CANTINA, { nascosto: false }), CANTINA, { nascosto: true })).toEqual(nascosta);
  });

  it("le offerte ricordate da sole non tengono in vita la scelta", () => {
    const nascosta = conCapitolo(contenuto(), CANTINA, { nascosto: true });
    expect(conCapitolo(nascosta, CANTINA, { nascosto: false }).regia.capitoli).toEqual({});
  });

  it("le offerte rimesse in una sezione tengono la scelta, finché dopo non si nasconde quella da cui vengono", () => {
    const rimesse = conOfferteRimesse(contenuto(), "g-2", [offertaDiProva(11), offertaDiProva(90)]);
    expect(rimesse.regia.capitoli["g-2"].mostrate).toEqual([offertaDiProva(11), offertaDiProva(90)]);
    const rinominata = conCapitolo(rimesse, capitoloDelVolantino("g-2", "Dispensa"), { nome: "La dispensa" });
    const tornata = conCapitolo(rinominata, capitoloDelVolantino("g-2", "Dispensa"), { nome: null });
    expect(tornata.regia.capitoli["g-2"].mostrate).toEqual([offertaDiProva(11), offertaDiProva(90)]);
    // Vale l'ultima decisione
    expect(conCapitolo(tornata, CANTINA, { nascosto: true }).regia.capitoli["g-2"].mostrate).toEqual([offertaDiProva(90)]);
  });

  it("una sezione da controllare si conferma anche senza cambiare niente", () => {
    expect(conCapitolo(contenuto(), CANTINA, { nascosto: false }, true).regia.capitoli).toEqual({ "g-1": CAPITOLO_SENZA_SCELTE });
  });

  it("le scelte rimaste senza sezione si riassegnano, con il loro posto nella pagina", () => {
    const scelta = { ...CAPITOLO_SENZA_SCELTE, nascosto: true, offerte: [offertaDiProva(90)] };
    const prima = contenuto({ capitoli: { "g-perso": scelta }, ordine: ["g-perso", "g-2", "g-3"] });
    const { regia } = riassegna(prima, "g-perso", capitoloDelVolantino("g-3", "Cantina"));
    expect(regia.capitoli).toEqual({ "g-3": { ...scelta, offerte: [offertaDiProva(31), offertaDiProva(32), offertaDiProva(90)] } });
    expect(regia.ordine).toEqual(["g-3", "g-2"]);
  });

  it("su una sezione già nascosta non la rimettono sul sito", () => {
    const nascosta = conCapitolo(contenuto({ capitoli: { "g-perso": { ...CAPITOLO_SENZA_SCELTE, nome: "I vini" } } }), CANTINA, { nascosto: true });
    expect(riassegna(nascosta, "g-perso", CANTINA).regia.capitoli).toEqual({ "g-1": { ...nascosta.regia.capitoli["g-1"], nome: "I vini" } });
  });

  it("oppure si tolgono", () => {
    const prima = contenuto({ capitoli: { "g-perso": { ...CAPITOLO_SENZA_SCELTE, nascosto: true }, "g-2": { ...CAPITOLO_SENZA_SCELTE, nome: "Cantina" } } });
    expect(Object.keys(senzaCapitolo(prima, "g-perso").regia.capitoli)).toEqual(["g-2"]);
  });
});

describe("blocchi", () => {
  it("un blocco passa da questa promozione a tutte, e torna indietro", () => {
    const uno = conBlocco(contenuto(), { blocco: testo("b-1"), posizione: null });
    expect(uno.regia.blocchi).toEqual([testo("b-1")]);

    const perTutte = conBlocco(uno, { blocco: testo("b-1"), posizione: "inizio" });
    expect(perTutte.regia.blocchi).toEqual([]);
    expect(trovaBlocco(perTutte, "b-1")).toEqual({ blocco: testo("b-1"), posizione: "inizio" });

    const tornato = conBlocco(perTutte, { blocco: testo("b-1"), posizione: null });
    expect(tornato).toEqual(uno);
  });

  it("cambiandolo resta al suo posto, e non se ne crea un altro", () => {
    const due = [testo("b-1"), testo("b-2")].reduce((prima, blocco) => conBlocco(prima, { blocco, posizione: null }), contenuto());
    expect(conBlocco(due, { blocco: testo("b-1", "Chiusi"), posizione: null }).regia.blocchi).toEqual([testo("b-1", "Chiusi"), testo("b-2")]);
  });

  it("eliminandolo sparisce anche dall'ordine", () => {
    const prima = { ...conBlocco(contenuto({ ordine: ["g-1", "b-1"] }), { blocco: testo("b-1"), posizione: null }) };
    const dopo = senzaBlocco(prima, "b-1");
    expect(dopo.regia.blocchi).toEqual([]);
    expect(dopo.regia.ordine).toEqual(["g-1"]);
  });
});

describe("ordine", () => {
  const capitoli = ["g-1", "g-2", "g-3"];

  it("senza scelte e senza risposta del server: i capitoli del volantino e i blocchi al loro posto", () => {
    expect(ordineDi(contenuto(), capitoli, [])).toEqual(["g-1", "g-2", "g-3", "b-sfogliabile"]);
  });

  it("segue il server, e un blocco appena aggiunto va dove starebbe da solo", () => {
    const conNuovo = conBlocco(contenuto(), { blocco: testo("b-nuovo"), posizione: null });
    expect(ordineDi(conNuovo, capitoli, ["g-2", "g-1", "g-3", "b-sfogliabile"])).toEqual(["g-2", "g-1", "g-3", "b-nuovo", "b-sfogliabile"]);
  });

  it("una sezione che il server elenca ancora ma è stata tolta non c'è", () => {
    expect(ordineDi(contenuto(), capitoli, ["b-tolto", "g-1", "g-2", "g-3", "b-sfogliabile"])).not.toContain("b-tolto");
  });

  it("sposta in su, in giù e oltre i bordi", () => {
    const ordine = [...capitoli, "b-sfogliabile"];
    expect(sposta(contenuto(), ordine, "g-3", 0).regia.ordine).toEqual(["g-3", "g-1", "g-2", "b-sfogliabile"]);
    expect(sposta(contenuto(), ordine, "g-1", 1).regia.ordine).toEqual(["g-2", "g-1", "g-3", "b-sfogliabile"]);
    expect(sposta(contenuto(), ordine, "g-1", 99).regia.ordine).toEqual(["g-2", "g-3", "b-sfogliabile", "g-1"]);
  });

  it("lo spostamento si vede subito, prima della risposta del server", () => {
    const ordine = [...capitoli, "b-sfogliabile"];
    expect(ordineDi(sposta(contenuto(), ordine, "g-3", 0), capitoli, ordine)).toEqual(["g-3", "g-1", "g-2", "b-sfogliabile"]);
  });

  it("le sezioni che ha solo un'altra area restano dopo quella che avevano prima", () => {
    const prima = contenuto({ ordine: ["g-1", "g-altra-area", "g-2", "g-3"] });
    expect(sposta(prima, ["g-1", "g-2", "g-3"], "g-1", 1).regia.ordine).toEqual(["g-2", "g-1", "g-altra-area", "g-3"]);
  });
});

it("alla prova non arriva quello che è ancora da completare", () => {
  const incompleto = conBlocco(contenuto(), { blocco: testo("b-1", ""), posizione: null });
  const conDateSbagliate = conCapitolo(incompleto, CANTINA, { nome: "Cantina", visibilita: { ...VISIBILE_A_TUTTI, dal: "2027-02-10", al: "2027-02-01" } });
  const { regia, fissi } = daProvare(conDateSbagliate);
  expect(regia.blocchi).toEqual([]);
  expect(regia.capitoli["g-1"]).toMatchObject({ nome: "Cantina", visibilita: VISIBILE_A_TUTTI });
  expect(fissi).toEqual(BLOCCHI_PREDEFINITI);
});
