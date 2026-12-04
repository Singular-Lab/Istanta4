import { describe, expect, it } from "vitest";
import type { RigaPuntoVenditaDaCorreggere } from "../../../lib/correzioneVolantino/tipi";
import { conteggiRighe, filtraRighe, riepilogoRighe } from "./righePuntiVendita";

const riga = (posizione: number, testo: string, modifiche: Partial<RigaPuntoVenditaDaCorreggere> = {}): RigaPuntoVenditaDaCorreggere => ({
  id: `pv${posizione}`,
  posizione,
  riga: testo,
  regione: null,
  provincia: null,
  gruppo: null,
  localita: null,
  indirizzo: null,
  telefono: null,
  idPuntoVendita: null,
  nomePuntoVendita: null,
  abbinamento: null,
  ...modifiche,
});

const collegata = (posizione: number, testo: string, nome: string, modifiche: Partial<RigaPuntoVenditaDaCorreggere> = {}) =>
  riga(posizione, testo, { idPuntoVendita: `id-${posizione}`, nomePuntoVendita: nome, abbinamento: "indirizzo", ...modifiche });

const RIGHE = [
  riga(1, "Firenze - Via Roma 1", { localita: "Firenze", indirizzo: "Via Roma 1", provincia: "FI", regione: "Toscana" }),
  collegata(2, "Forlì - Corso Mazzini 5", "CONAD FORLI MAZZINI", { localita: "Forlì", indirizzo: "Corso Mazzini 5", telefono: "0543 123456", provincia: "FC" }),
  riga(3, "Prato - Viale Europa 10", { localita: "Prato", gruppo: "Gruppo Nord" }),
];

const posizioni = (righe: RigaPuntoVenditaDaCorreggere[]) => righe.map(voce => voce.posizione);

describe("riepilogoRighe", () => {
  it("dice quante righe e quante collegate, al plurale", () => {
    const molte = [collegata(1, "a", "A"), ...Array.from({ length: 101 }, (_, indice) => riga(indice + 2, `riga ${indice}`))];
    expect(riepilogoRighe(molte)).toBe("102 righe, 1 collegata a un punto vendita");
    expect(riepilogoRighe([collegata(1, "a", "A"), collegata(2, "b", "B"), riga(3, "c")])).toBe("3 righe, 2 collegate a un punto vendita");
  });

  it("al singolare con una riga sola", () => {
    expect(riepilogoRighe([riga(1, "a")])).toBe("1 riga, nessuna collegata");
    expect(riepilogoRighe([collegata(1, "a", "A")])).toBe("1 riga, collegata a un punto vendita");
  });

  it("nessuna collegata e tutte collegate", () => {
    expect(riepilogoRighe([riga(1, "a"), riga(2, "b")])).toBe("2 righe, nessuna collegata");
    expect(riepilogoRighe([collegata(1, "a", "A"), collegata(2, "b", "B"), collegata(3, "c", "C")])).toBe("3 righe, tutte collegate");
  });

  it("i numeri hanno il separatore delle migliaia", () => {
    const tante = Array.from({ length: 1200 }, (_, indice) => riga(indice + 1, `riga ${indice}`));
    expect(riepilogoRighe(tante)).toBe("1.200 righe, nessuna collegata");
  });

  it("senza righe", () => {
    expect(riepilogoRighe([])).toBe("Nessuna riga");
  });
});

describe("filtraRighe", () => {
  it("per collegamento, nell'ordine dato", () => {
    expect(posizioni(filtraRighe(RIGHE, "tutte", ""))).toEqual([1, 2, 3]);
    expect(posizioni(filtraRighe(RIGHE, "da-collegare", ""))).toEqual([1, 3]);
    expect(posizioni(filtraRighe(RIGHE, "collegate", ""))).toEqual([2]);
  });

  it("cerca senza badare a maiuscole e accenti", () => {
    expect(posizioni(filtraRighe(RIGHE, "tutte", "forli"))).toEqual([2]);
    expect(posizioni(filtraRighe(RIGHE, "tutte", "FORLÌ"))).toEqual([2]);
    expect(posizioni(filtraRighe(RIGHE, "tutte", "  firenze  "))).toEqual([1]);
  });

  it("cerca nel testo stampato, nei campi letti e nel nome del punto vendita collegato", () => {
    // Testo stampato
    expect(posizioni(filtraRighe(RIGHE, "tutte", "viale europa"))).toEqual([3]);
    // Campi letti: provincia, regione, gruppo, telefono
    expect(posizioni(filtraRighe(RIGHE, "tutte", "fc"))).toEqual([2]);
    expect(posizioni(filtraRighe(RIGHE, "tutte", "toscana"))).toEqual([1]);
    expect(posizioni(filtraRighe(RIGHE, "tutte", "gruppo nord"))).toEqual([3]);
    expect(posizioni(filtraRighe(RIGHE, "tutte", "123456"))).toEqual([2]);
    // Nome del punto vendita collegato
    expect(posizioni(filtraRighe(RIGHE, "tutte", "conad"))).toEqual([2]);
  });

  it("ogni parola cercata deve esserci, anche in campi diversi", () => {
    expect(posizioni(filtraRighe(RIGHE, "tutte", "roma toscana"))).toEqual([1]);
    expect(posizioni(filtraRighe(RIGHE, "tutte", "roma prato"))).toEqual([]);
  });

  it("collegamento e testo insieme", () => {
    expect(posizioni(filtraRighe(RIGHE, "collegate", "firenze"))).toEqual([]);
    expect(posizioni(filtraRighe(RIGHE, "da-collegare", "roma"))).toEqual([1]);
    expect(posizioni(filtraRighe(RIGHE, "da-collegare", "conad"))).toEqual([]);
  });
});

describe("conteggiRighe", () => {
  it("conta le righe di ogni filtro", () => {
    expect(conteggiRighe(RIGHE)).toEqual({ tutte: 3, "da-collegare": 2, collegate: 1 });
    expect(conteggiRighe([])).toEqual({ tutte: 0, "da-collegare": 0, collegate: 0 });
  });
});
